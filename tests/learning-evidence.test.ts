import { expect, it } from 'vitest';
import { questionContentSchema } from '@/ai/question-schema';
import { answersMatch } from '@/lib/arena-scoring';
import { skillScores } from '@/lib/skill-scores';
import { practiceEvidence, practiceTopics, mistakeContextSchema } from '@/lib/practice-context';
import { roadmapTopicId } from '@/lib/roadmap-identity';
import { calculateDashboardStats } from '@/lib/stats-utils';
import { translations } from '@/lib/translations';
import { assessed, history, question } from './fixtures/quiz';

const t = translations.en;
const id = roadmapTopicId(history.config);
const wrong = { ...history.quizResults[0], userAnswer: '3', isCorrect: false };
const attempt = (date: number, correct = false) => ({ ...history, date, quizResults: [correct ? history.quizResults[0] : wrong] });

it('uses case-sensitive NFC option identity in the schema and grading', () => {
  const item = { ...question, question: 'Symbol?', options: ['CO', 'Co', 'm', 'M'], correct: 'CO' };
  expect(questionContentSchema.safeParse(item).success).toBe(true);
  expect(answersMatch(item, 'Co')).toBe(false);
  expect(answersMatch({ ...item, correct: 'é' }, ' e\u0301 ')).toBe(true);
  expect(questionContentSchema.safeParse({ ...item, correct: 'co' }).success).toBe(false);
  expect(questionContentSchema.safeParse({ ...item, options: ['CO', 'Co', 'é', 'e\u0301'] }).success).toBe(false);
});

it('rejects demonstrable ambiguities and wrong arithmetic keys without guessing units or format', () => {
  const accepts = (stem: string, options: string[], correct = options[0]) =>
    questionContentSchema.safeParse({ ...question, question: stem, options, correct }).success;
  const halves = ['0.5', '50%', '0.25', '0.75'];
  expect(accepts('Giá trị của 1/2 là bao nhiêu?', halves)).toBe(false);
  expect(accepts('Write 1/2 as a decimal.', halves)).toBe(true);
  expect(accepts('2 + 2 bằng bao nhiêu?', ['3', '4', '2', '5'])).toBe(false);
  expect(accepts('What is 2*(3+1)?', ['6', '7', '8', '9'])).toBe(false);
  expect(accepts('0.1 + 0.2?', ['0.3', '0.4', '0.5', '0.6'])).toBe(true);
  expect(accepts('2 kg + 3 kg?', ['4 kg', '5 kg', '6 kg', '7 kg'])).toBe(false);
  expect(accepts('Express 1 m in cm.', ['100 cm', '1 m', '10 cm', '2 m'])).toBe(true);
  expect(accepts('1/0?', ['Undefined', '1', '0', '2'])).toBe(true);
});

it('separates skill confidence from performance and excludes unsupported scores', () => {
  const score = (value: number, count: number) => ({ ...assessed, cognitiveMetrics: { ...assessed.cognitiveMetrics, conceptMastery: value },
    skillEvidence: { ...assessed.skillEvidence, conceptMastery: { observations: count, bandsLowered: 0,
      evidenceQuestionIndices: Array.from({ length: count }, (_, i) => i) } } });
  const missing = score(39, 0);
  expect(skillScores([missing], t)[0]).toMatchObject({ A: null, status: 'unobserved' });
  expect(skillScores([score(95, 1), score(90, 1), missing], t)[0].A).toBe(92.5);
  expect(skillScores([score(95, 3)], t)[0]).toMatchObject({ A: 95, status: 'provisional' });
  expect(skillScores([score(95, 4), score(95, 4)], t)[0]).toMatchObject({ A: 95, status: 'evaluated' });
  const rows = [1, 2].map(date => ({ ...attempt(date), analysis: score(date * 40, 1) }));
  expect(calculateDashboardStats(rows, t, 'en')?.radarData[0]).toMatchObject({ observations: 1, A: 80 });
  expect(skillScores([score(90, 1)], t, [{ ...history, quizResults: [{ ...wrong, correct: '3' }] }])[0].A).toBeNull();
  const shuffled = { ...history, quizResults: [{ ...wrong, options: [...question.options].reverse() }] };
  expect(skillScores([score(90, 1), score(80, 1)], t, [history, shuffled])[0].observations).toBe(1);
});

it('tracks later correct answers, ignores timeouts, and restores priority after relapse', () => {
  const rows = [attempt(1), attempt(3, true), attempt(2, true)];
  expect(practiceEvidence(rows, id).examples).toEqual([]);
  expect(practiceEvidence([...rows, attempt(4)], id).examples).toHaveLength(1);
  const timeout = { ...attempt(3), quizResults: [{ ...wrong, errorCategory: 'Time Expired', userAnswer: '-' }] };
  expect(practiceEvidence([attempt(1), timeout], id).examples).toHaveLength(1);
});

it('selects recurring and diverse complete examples across the entire attempt', () => {
  const questions = ['Compute 1', 'Compute 2', 'Compute 3', 'Geometry', 'Inference'].map((text, i) =>
    ({ ...wrong, question: text, errorCategory: ['Concept Error', 'Concept Error', 'Concept Error', 'Reasoning Error', 'Misinterpretation'][i] }));
  const chosen = practiceEvidence([{ ...history, quizResults: questions }, { ...history, quizResults: [questions[2]] }], id);
  expect(chosen.examples.map(row => row.question)).toEqual(['Compute 3', 'Geometry', 'Inference']);
  expect(chosen.examples[0].options).toEqual(wrong.options);
  const long = (length: number) => ({ ...history, quizResults: [{ ...wrong, question: 'ả'.repeat(length) }] });
  expect(practiceEvidence([long(2500)], id).examples[0].question).toHaveLength(2500);
  expect(practiceEvidence([long(5000)], id)).toEqual({ examples: [], omitted: true });
  expect(mistakeContextSchema.safeParse(long(5000).quizResults).success).toBe(false);
  expect(practiceEvidence([attempt(3, true)], id)).toEqual({ examples: [], omitted: false });
});

it('disambiguates matching topic names and uses observed totals without AI feedback', () => {
  const rows = [[1, 1], [2, 2], [3, 4], [35, 50], [60, 100]].map(([errors, total], i) => ({
    ...history, analysis: undefined, config: { ...history.config, grade: String(i + 7) },
    quizResults: Array.from({ length: total }, (_, n) => n < errors ? wrong : history.quizResults[0]),
  }));
  const topics = practiceTopics([], rows, 'en', t);
  expect(new Set(topics.map(item => item.detail)).size).toBe(5);
  expect(calculateDashboardStats(rows, t, 'en')?.focusTopics.map(topic => topic.errorCount)).toEqual([35, 60, 3]);
});

it('keeps feedback from one assessment and reports every tied classified error', () => {
  const older = { ...history, date: 1, analysis: { ...history.analysis!, en: { strengths: [], weaknesses: ['Old gap'], recommendations: [] } } };
  const latest = { ...history, date: 2, quizResults: ['Concept Error', 'Reasoning Error', 'Unclassified', 'Time Expired']
    .map(errorCategory => ({ ...wrong, errorCategory })) };
  const stats = calculateDashboardStats([older, latest], t, 'en')!;
  expect(stats.processedGroupedInsights[0]).toMatchObject({ strengths: ['Addition'], weaknesses: [] });
  expect(stats.mostFrequentError).toBe([t.conceptError, t.reasoningError].join(' · '));
  expect(stats.totalErrors).toBe(4);
  const conflict = { ...latest, analysis: { ...history.analysis!, en: {
    strengths: ['Addition', 'Other'], weaknesses: [' Addition '], recommendations: [],
  } } };
  expect(calculateDashboardStats([conflict, older], t, 'en')?.processedGroupedInsights[0])
    .toMatchObject({ strengths: ['Other'], weaknesses: [] });
});
