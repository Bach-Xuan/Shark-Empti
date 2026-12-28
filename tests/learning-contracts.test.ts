import { afterEach, expect, it, vi } from 'vitest';
import { history, assessed, question } from './fixtures/quiz';
import { matchesAttempt } from '@/lib/analysis-schema';
import { historyWriteSchema, practiceWriteSchema } from '@/lib/learning-records';
import { feedbackInput, fitsLearningRecord, jsonBytes } from '@/lib/learning-payload';
import { AI_IO_LIMITS } from '@/ai/config/limits';
import { countMistakes, mistakeLabel } from '@/lib/mistakes';
import { calculateDashboardStats, newestFirst } from '@/lib/stats-utils';
import { translations } from '@/lib/translations';
import { arenaRequest } from '@/lib/arena-request';
import { studyTopic } from '@/lib/subjects';
import { practiceDraftSchema } from '@/lib/learning-drafts';
import { filterForumPosts, forumSearchKey, prepareForumSearch } from '@/lib/forum-search';
import { practiceMistakes } from '@/lib/practice-context';
import { roadmapTopicId } from '@/lib/roadmap-identity';
import { validQuestionAnswer } from '@/lib/arena-scoring';

const missed = { ...history.quizResults[0], userAnswer: '3', isCorrect: false };
const timeout = { ...missed, userAnswer: '-', errorCategory: 'Time Expired' };
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('maps each wrong answer exactly once, preserving timeout counts and unknowns', () => {
  const items = [missed, timeout, history.quizResults[0]];
  const mistakes = [{ questionIndex: 0, category: 'Reasoning Error' as const }];
  const analysis = { ...assessed, mistakes, errorCategories: countMistakes(items, mistakes) };
  expect(analysis.errorCategories).toEqual({ 'Reasoning Error': 1, 'Time Expired': 1 });
  expect(matchesAttempt(items, analysis)).toBe(true);
  expect(mistakeLabel(missed, 0, analysis)).toBe('Reasoning Error');
  expect(mistakeLabel(missed, 0)).toBe('Unclassified');
  for (const invalid of [{ mistakes: [] }, { mistakes: [...mistakes, ...mistakes] },
    { mistakes: [{ ...mistakes[0], questionIndex: 1 }] }, { errorCategories: {} },
    { skillEvidence: undefined }, { en: { ...analysis.en, strengths: ['Too soon'] } }]) {
    expect(matchesAttempt(items, { ...analysis, ...invalid })).toBe(false);
  }
});

it('keeps a selected minus as evidence and accepts old timeout markers only after expiry', () => {
  const choice = { ...missed, options: ['+', '-', '*', '/'], userAnswer: '-', correct: '+' };
  const timedOut = { ...choice, question: 'Other item', errorCategory: 'Time Expired' };
  const quizResults = [choice, timedOut];
  const payload = feedbackInput({ originalTopic: 'Math', quizResults });
  expect(payload.quizResults.map(row => row.timedOut)).toEqual([false, true]);
  expect(practiceMistakes([{ ...history, quizResults }], roadmapTopicId(history.config)))
    .toEqual([{ question: choice.question, userAnswer: '-', correct: '+', type: choice.type, options: choice.options }]);
  expect(validQuestionAnswer(choice, '-')).toBe(true);
  for (const marker of ['', '-']) {
    expect(validQuestionAnswer(missed, marker)).toBe(false);
    expect(validQuestionAnswer(missed, marker, true)).toBe(true);
  }
});

it('preserves every index in large multilingual feedback without sending private notes or invalid UTF-16', () => {
  const large = { ...missed, question: '数\u{1D465}'.repeat(10000), explanation: 'a'.repeat(20000), aiFeedback: 'private' };
  const quizResults = [...Array(49).fill(large), timeout];
  const payload = feedbackInput({ originalTopic: 'Math', quizResults });
  expect(jsonBytes(payload)).toBeLessThanOrEqual(AI_IO_LIMITS.feedbackInputBytes);
  expect(payload.quizResults).toHaveLength(50);
  expect(payload.quizResults[0]).toMatchObject({ abbreviated: true, explanation: '', isCorrect: false });
  expect(payload.quizResults[0].question).toMatch(/^(?:数\u{1D465})+$/u);
  expect(payload.quizResults[49].timedOut).toBe(true);
  expect(JSON.stringify(payload)).not.toContain('private');
  expect(fitsLearningRecord(quizResults)).toBe(false);
});

it('rejects inconsistent verdicts and oversized section labels before storing history', () => {
  const record = { ...history, schemaVersion: 2, analysis: assessed };
  expect(historyWriteSchema.safeParse(record).success).toBe(true);
  for (const patch of [{ section: 'a'.repeat(201) }, { isCorrect: false }, { userAnswer: 'none', isCorrect: false }]) {
    expect(historyWriteSchema.safeParse({ ...record, quizResults: [{ ...history.quizResults[0], ...patch }] }).success).toBe(false);
  }
});

it('validates compact and legacy practice without repeating question data in new answers', () => {
  const { question: prompt, options, correct, explanation, type } = question;
  const q = { question: prompt, options, correct, explanation, type };
  const answer = { userAnswer: '4', isCorrect: true };
  const base = { questions: [q], score: 100, concept: 'Math' };
  const compact = { ...base, schemaVersion: 2, userAnswers: [answer] };
  expect(practiceWriteSchema.safeParse(compact).success).toBe(true);
  expect(practiceWriteSchema.safeParse({ ...base, userAnswers: [{ ...q, ...answer }] }).success).toBe(true);
  expect(practiceWriteSchema.safeParse({ ...compact, userAnswers: [{ ...answer, userAnswer: '3' }] }).success).toBe(false);
  expect(practiceWriteSchema.safeParse({ ...compact, score: 0 }).success).toBe(false);
});

it('reuses ordered history and resolves equal timestamps without mutating the caller', () => {
  const rows = ['a', 'c', 'b'].map(id => ({ ...history, id }));
  const sorted = newestFirst(rows);
  expect(sorted.map(item => item.id)).toEqual(['c', 'b', 'a']);
  expect(rows.map(item => item.id)).toEqual(['a', 'c', 'b']);
  expect(newestFirst(sorted)).toBe(sorted);
});

it('keeps the newest distinct insights even if an older session used the same wording', () => {
  const rows = ['A','B','C','D','A'].map((label, date) => ({ ...history, date, analysis: { ...assessed,
    en: { strengths: [label], weaknesses: ['Gap ' + label], recommendations: [label] } } }));
  for (const input of [rows, [...rows].reverse()]) {
    const group = calculateDashboardStats(input, translations.en, 'en')!.processedGroupedInsights[0];
    expect(group.strengths).toEqual(['A']);
    expect(group.weaknesses).toEqual(['Gap A']);
  }
});

it('prefers the translated topic, original label, then a known localized subject', () => {
  const config = { ...history.config, topicVi: 'Phép cộng' };
  expect(studyTopic(config, 'vi', translations.vi)).toBe('Phép cộng');
  expect(studyTopic({ ...config, topicVi: ' ' }, 'vi', translations.vi)).toBe('Addition');
  expect(studyTopic({ ...history.config, topic: '' }, 'vi', translations.vi)).toBe(translations.vi.math);
  expect(studyTopic({ ...history.config, topic: '', subject: 'none' }, 'vi', translations.vi)).toBe('');
});

it('restores compact practice feedback and rejects a stale verdict', () => {
  const q = { question: '2+2?', type: 'Short Answer', correct: '4', explanation: 'Add' };
  const draft = { id: crypto.randomUUID(), questions: [q], concept: 'Math', index: 0,
    answers: [], input: '', feedback: { userAnswer: '4', isCorrect: true } };
  expect(practiceDraftSchema.parse(draft).feedback).toEqual({ ...q, ...draft.feedback });
  expect(practiceDraftSchema.safeParse({ ...draft, feedback: { userAnswer: '3', isCorrect: true } }).success).toBe(false);
});

it('defers Forum text work until needed and reuses unchanged rows across pages', () => {
  const title = vi.fn(() => 'Đồ thị');
  const content = vi.fn(() => 'Hàm số');
  const row = { subject: 'math', get title() { return title(); }, get content() { return content(); } };
  const rows = [row];
  expect(filterForumPosts(rows, ' ', 'all')).toBe(rows);
  expect(filterForumPosts(rows, '', 'math')).toHaveLength(1);
  expect(filterForumPosts(rows, 'ham', 'arts')).toHaveLength(0);
  expect(title).not.toHaveBeenCalled();
  expect(filterForumPosts(rows, 'do thi', 'all')).toHaveLength(1);
  expect(content).not.toHaveBeenCalled();
  const edited = { subject: 'math', title: 'Đại số', content: 'Phương trình' };
  expect(filterForumPosts(rows, 'ham', 'math')).toHaveLength(1);
  expect(filterForumPosts([...rows, edited], 'ham so', 'math')).toHaveLength(1);
  expect(title).toHaveBeenCalledTimes(1);
  expect(content).toHaveBeenCalledTimes(1);
  expect(filterForumPosts([edited], 'ham', 'all')).toHaveLength(0);
});

it('cancels scheduled Forum work and only prepares the active subject', () => {
  vi.useFakeTimers();
  const title = vi.fn(() => 'Số học');
  const content = vi.fn(() => 'Hàm số');
  const post = { subject: 'math', get title() { return title(); }, get content() { return content(); } };
  const posts = [post, { title: 'Other', subject: 'other', get content(): string { throw new Error('Filtered'); } }];
  const cancel = prepareForumSearch(posts, 'math');
  cancel();
  vi.runAllTimers();
  expect(title).not.toHaveBeenCalled();
  prepareForumSearch(posts, 'math');
  vi.runAllTimers();
  expect(filterForumPosts(posts, 'ham', 'math')).toHaveLength(1);
  expect(content).toHaveBeenCalledTimes(1);
  expect(title).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it('normalizes Vietnamese input and whitespace across loaded posts', () => {
  expect(forumSearchKey('  ĐỒ    Thị  '.normalize('NFD'))).toBe('do thi');
});

it.each(['token', 'body'])('bounds stalled Arena %s even if the dependency ignores abort', async stage => {
  vi.useFakeTimers();
  const stall = () => new Promise<string>(() => {});
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: stall }));
  const controller = new AbortController();
  const result = arenaRequest(controller, stage === 'token' ? stall : async () => 'token', '/local', {});
  const stopped = expect(result).rejects.toThrow('stopped');
  await vi.advanceTimersByTimeAsync(30_000);
  await stopped;
  expect(controller.signal.aborted).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});
