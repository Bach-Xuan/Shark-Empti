import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import QuizView from '@/components/quiz-view';
import { useLearningSession } from '@/hooks/use-learning-session';
import { createProgressWriter, removeDraft, DRAFT_TTL_MS, readDraft, writeDraft, pruneDraftsForOwner } from '@/lib/draft-storage';
import { advanceAnswers, recoverZeroProgress, restoreQuizSession, restorePractice, parseWith, practiceDraftSchema, quizDraftSchema, sessionDraftSchema } from '@/lib/learning-drafts';
import { translations } from '@/lib/translations';
import { history, question, analysis } from './fixtures/quiz';
const mocks = vi.hoisted(() => ({ feedback: vi.fn(), write: vi.fn() }));
vi.mock('@/ai/client-flows', () => ({ personalizedQuizPerformanceFeedback: mocks.feedback, generateQuestions: vi.fn(), shortAnswerAnalysis: vi.fn() }));
vi.mock('@/lib/error-toast', () => ({ showErrorToast: vi.fn() }));
vi.mock('@/firebase/error-emitter', () => ({ errorEmitter: { emit: vi.fn() } }));
vi.mock('@/lib/learning-client', () => ({ writeLearningRecord: mocks.write, saveHistoryFeedback: vi.fn() }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); });

it('keeps incomplete signs and clears incompatible input without changing it into a different answer', () => {
  for (const [input, expected] of [['-', '-'], ['-123', '-123'], ['0000', '0000'], ['12345', ''], ['-1.5', '-1.5'], ['-1,', '-1,'], ['.5', ''], ['-.25', ''], ['0,', '0,'], ['-0.', '-0.'], ['-,', ''], ['1-2', ''], ['--1', ''], ['0.5-', ''], ['123.', ''], ['1,.', ''], ['-1.25', ''], ['+2', '']]) {
    const base = { id: crypto.randomUUID(), index: 0, answers: [], feedback: null, input };
    const quiz = quizDraftSchema.parse({ ...base, startedAtMs: Date.now(), questionStartedAtMs: Date.now() });
    const practice = practiceDraftSchema.parse({ ...base, concept: 'Math', questions: [{ question: '2+2?', type: 'Short Answer', correct: '4', explanation: 'Addition' }] });
    expect(quiz.input).toBe(expected);
    expect(practice.input).toBe(expected);
  }
});

it('retains an editable -0 but rejects a stale completed -0 before retrying the write', () => {
  const id = crypto.randomUUID();
  const short = { ...question, type: 'Short Answer', correct: '0', options: undefined };
  const result = { ...short, userAnswer: '-0', isCorrect: true, timeTakenSeconds: 1 };
  const config = { ...history.config, type: 'Short Answer' };
  const completion = { config, quizResults: [result], totalTime: 1 };
  const base = { id, index: 0, answers: [], feedback: null, input: '-0' };
  const progress = { ...base, startedAtMs: Date.now(), questionStartedAtMs: Date.now() };
  const practice = { ...base, concept: 'Math', questions: [{ question: '1-1?', type: 'Short Answer', correct: '0', explanation: 'Subtract.' }] };
  expect(practiceDraftSchema.parse(practice).input).toBe('-0');
  expect(practiceDraftSchema.safeParse({ ...practice, feedback: result }).success).toBe(false);
  expect(quizDraftSchema.safeParse({ ...progress, feedback: result }).success).toBe(false);
  expect(sessionDraftSchema.safeParse({ id, completion: { ...completion, date: Date.now(), lang: 'en', schemaVersion: 2 } }).success).toBe(false);
  writeDraft('learner', 'quiz-progress', { ...progress, completion: { results: completion } });
  render(<QuizView t={translations.en} lang="en" config={config} initialQuestions={[short]} draftOwner="learner" draftId={id} onFinish={vi.fn()} onAskGuru={vi.fn()} />);
  expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('-0');
  expect((screen.getByRole('button', { name: translations.en.submitAnswer }) as HTMLButtonElement).disabled).toBe(true);
});

it('archives the attempt once and keeps oversized feedback available for the current review', async () => {
  const { result } = renderHook(() => useLearningSession({ uid: 'learner', getIdToken: vi.fn() }, 'en'));
  const oversized = { ...analysis, en: { ...analysis.en, recommendations: Array(40).fill('x'.repeat(20000)) } };
  mocks.write.mockResolvedValueOnce(undefined);
  act(() => result.current.start(history.config, [question]));
  await act(async () => { expect(await result.current.finish(history, oversized)).toBe(true); });
  expect(mocks.write).toHaveBeenCalledTimes(1);
  expect(mocks.write.mock.calls[0][3]).not.toHaveProperty('analysis');
  expect(result.current.session.results?.analysis).toEqual(oversized);
  expect(result.current.sessionOnlyFeedback).toBe(true);
  act(() => result.current.start(history.config, [question]));
  expect(result.current.sessionOnlyFeedback).toBe(false);
});

it('isolates accounts, removes previous-owner drafts at Auth boundaries, and never touches unrelated browser preferences', () => {
  const parse = (value: unknown) => typeof value === 'string' ? value : null;
  sessionStorage.setItem('unrelated', 'retained');
  expect(writeDraft('first', 'quiz', 'private')).toBe(true);
  expect(readDraft('second', 'quiz', parse)).toBeNull();
  writeDraft('second', 'quiz', 'other');
  pruneDraftsForOwner('second');
  expect(readDraft('first', 'quiz', parse)).toBeNull();
  expect(readDraft('second', 'quiz', parse)).toBe('other');
  pruneDraftsForOwner(null);
  expect(readDraft('second', 'quiz', parse)).toBeNull();
  expect(sessionStorage.getItem('unrelated')).toBe('retained');
});
it('rejects expired, malformed, oversized and unavailable storage without crashing learning', () => {
  const parse = (value: unknown) => typeof value === 'string' ? value : null;
  const now = Date.now();
  writeDraft('owner', 'quiz', 'content');
  vi.spyOn(Date, 'now').mockReturnValue(now + DRAFT_TTL_MS + 1);
  expect(readDraft('owner', 'quiz', parse)).toBeNull();
  vi.restoreAllMocks();
  sessionStorage.setItem('shark:draft:v1:owner:quiz', '{');
  expect(readDraft('owner', 'quiz', parse)).toBeNull();
  expect(writeDraft('owner', 'quiz', 'x'.repeat(1_000_001))).toBe(false);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Quota', 'QuotaExceededError'); });
  expect(writeDraft('owner', 'quiz', 'text')).toBe(false);
});
it('restores generated questions and the original stable history identity without generation or duplicate archives', async () => {
  const id = crypto.randomUUID();
  const draft = { id, config: history.config, questions: [question] };
  expect(sessionDraftSchema.safeParse(draft).success).toBe(true);
  writeDraft('learner', 'quiz-session', draft);
  mocks.write.mockResolvedValue(undefined);
  const { result } = renderHook(() => useLearningSession({ uid: 'learner', getIdToken: vi.fn() }, 'en'));
  expect(result.current.session.status).toBe('quiz');
  expect(result.current.draftId).toBe(id);
  await act(async () => { expect(await result.current.finish(history)).toBe(true); });
  expect(mocks.write.mock.calls[0].slice(1, 3)).toEqual(['history', id]);
  expect(readDraft('learner', 'quiz-session', parseWith(sessionDraftSchema))).toBeNull();
});
it.each([20000, 20001])('recovers legacy quiz progress and both completion checkpoints with %i feedback characters', length => {
  const id = crypto.randomUUID();
  const aiFeedback = 'x'.repeat(length);
  const expected = length === 20000 ? aiFeedback : null;
  const answer = { ...history.quizResults[0], aiFeedback };
  const payload = { ...history, schemaVersion: 2, quizResults: [answer] };
  const session = sessionDraftSchema.parse({ id, completion: payload });
  expect(session).toMatchObject({ id, completion: { ...payload, quizResults: [{ ...answer, aiFeedback: expected }] } });
  const progress = quizDraftSchema.parse({ id, index: 0, answers: [answer], feedback: answer, input: '',
    startedAtMs: 1, questionStartedAtMs: 1, completion: { results: payload } });
  expect(progress.answers[0]).toEqual({ ...answer, aiFeedback: expected });
  expect(progress.feedback).toEqual(progress.answers[0]);
  expect(progress.completion?.results.quizResults[0]).toEqual(progress.answers[0]);
});
it('resumes the current question and failed completion, preserving feedback without another paid analysis', async () => {
  const id = crypto.randomUUID();
  const second = { ...question, question: '3+3?', correct: '6', options: ['6', '5', '4', '3'] };
  const config = { ...history.config, numQuestions: '2' };
  writeDraft('learner', 'quiz-progress', { id, index: 1, answers: history.quizResults, feedback: null, input: '', startedAtMs: Date.now() - 2000, questionStartedAtMs: Date.now() - 1000 });
  mocks.feedback.mockResolvedValue({ ok: true, data: { ...analysis, topicEn: 'Addition', topicVi: 'Phép cộng' } });
  const finish = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  const props = { t: translations.en, lang: 'en', config, initialQuestions: [question, second], draftOwner: 'learner', draftId: id, onFinish: finish, onAskGuru: vi.fn() };
  const first = render(<QuizView {...props} />);
  expect(screen.getByText('3+3?')).toBeTruthy();
  const unload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unload); expect(unload.defaultPrevented).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '6' }));
  fireEvent.click(screen.getByRole('button', { name: /finish|results/i }));
  await waitFor(() => expect(finish).toHaveBeenCalledTimes(1));
  await screen.findByRole('button', { name: 'Retry' });
  expect(readDraft('learner', 'quiz-progress', parseWith(quizDraftSchema))?.completion).toBeTruthy();
  first.unmount();
  render(<QuizView {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(finish).toHaveBeenCalledTimes(2));
  expect(mocks.feedback).toHaveBeenCalledTimes(1);
  expect(finish.mock.calls[1][0].quizResults.map((item: { userAnswer: string }) => item.userAnswer)).toEqual(['4', '6']);
  expect(finish.mock.calls[1][1]).toMatchObject(analysis);
});
it('prefers a frozen completion over older progress without generating another analysis', async () => {
 const id = crypto.randomUUID();
 writeDraft('learner', 'quiz-progress', { id, index: 0, answers: [], feedback: null, input: '', startedAtMs: Date.now(), questionStartedAtMs: Date.now() });
 const finish = vi.fn().mockResolvedValue(true);
 render(<QuizView t={translations.vi} lang="vi" config={history.config} initialQuestions={history.quizResults} restoredCompletion={history} draftOwner="learner" draftId={id} onFinish={finish} onAskGuru={vi.fn()} />);
 fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }));
 await waitFor(() => expect(finish).toHaveBeenCalledOnce());
 expect(finish.mock.calls[0][0]).toEqual(history);
 expect(mocks.feedback).not.toHaveBeenCalled();
});

it('retains the answers around legacy zeroes through a second reload', () => {
  const id = crypto.randomUUID();
  const questions = ['1', '0.0', '2', '3', '4'].map((correct, i) =>
    ({ type: 'Short Answer', question: 'Q' + i, correct, explanation: 'Calculate.' }));
  const answers = questions.map((item, i) => ({ ...item, userAnswer: ['1', '-0', '2', '00', '4'][i],
    difficulty: 'Recognition', isCorrect: i !== 3, timeTakenSeconds: 2 }));
  const raw = { id, index: 4, answers: answers.slice(0, 4), feedback: answers[4],
    input: '4', startedAtMs: 1, questionStartedAtMs: 1 };
  const quiz = quizDraftSchema.parse(recoverZeroProgress(raw, questions));
  const practice = restorePractice({ ...raw, questions, concept: 'Math' })!;
  expect(quiz.index).toBe(1);
  expect(practice.index).toBe(1);
  expect(practice.questions[1].correct).toBe('0');
  const fixed = { ...answers[1], userAnswer: '0', correct: '0', type: 'Short Answer' as const };
  const prefix = advanceAnswers(quiz.answers, fixed, quiz.retained);
  expect(prefix.map(row => row.userAnswer)).toEqual(['1', '0', '2']);
  const again = quizDraftSchema.parse({ ...quiz, answers: prefix, index: 3 });
  expect(advanceAnswers(again.answers, { ...fixed, userAnswer: '3', correct: '3' }, again.retained)
    .map(row => row.userAnswer)).toEqual(['1', '0', '2', '3', '4']);
  expect(advanceAnswers(practice.answers, fixed, practice.retained)).toHaveLength(3);
});

it('writes unchanged content once, survives a failed pointer switch, and removes both slots', () => {
  const save = createProgressWriter();
  const cards = [{ front: 'F', back: 'B' }];
  const original = Storage.prototype.setItem;
  const spy = vi.spyOn(Storage.prototype, 'setItem');
  for (const flipped of [true, false]) expect(save('owner', 'flashcards', { cards, flipped }, 'cards')).toBe(true);
  expect(spy.mock.calls.filter(([key]) => key.includes(':content:'))).toHaveLength(1);
  spy.mockImplementation(function(this: Storage, key, value) {
    if (key === 'shark:draft:v1:owner:flashcards') throw new Error('quota');
    original.call(this, key, value);
  });
  expect(save('owner', 'flashcards', { cards: [], flipped: true }, 'cards')).toBe(false);
  expect(readDraft('owner', 'flashcards', data => data)).toEqual({ cards, flipped: false });
  removeDraft('owner', 'flashcards');
  expect(Object.keys(sessionStorage).filter(key => key.includes(':owner:') && key.endsWith(':flashcards'))).toEqual([]);
});

it('reopens a frozen obsolete zero as progress without silently changing the learner answer', () => {
  const id = crypto.randomUUID();
  const item = { ...history.quizResults[0], question: '1-1?', type: 'Short Answer', correct: '00', userAnswer: '-0', options: undefined };
  const completion = { ...history, schemaVersion: 2, date: Date.now(), config: { ...history.config, type: 'Short Answer' }, quizResults: [item] };
  const restored = restoreQuizSession({ id, completion });
  expect(restored).toMatchObject({ id, questions: [{ correct: '0' }], progress: { index: 0, answers: [], input: '' } });
  expect(restored).not.toHaveProperty('completion');
  expect(item.userAnswer).toBe('-0');
});
