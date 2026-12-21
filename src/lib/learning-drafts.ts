import { LEARNING_LIMITS } from '@/lib/data-limits';
import { z } from 'zod';
import { questionContentSchema, questionMetadata } from '@/ai/question-schema';
import { arenaConfigSchema } from './public-firestore-schema';
import { consistentAnswer, flashcardWriteSchema, checkpointHistorySchema, practiceAnswer, practiceQuestion } from './learning-records';
import type { QuizResultItem } from './types';
import { isShortAnswerDraft, validSubmittedAnswer, legacyZero, normalizeStoredKey } from './arena-scoring';

// Discard an incompatible unfinished value without truncating it into a different answer.
const draftInput = z.string().max(LEARNING_LIMITS.answer).transform(value => isShortAnswerDraft(value) ? value : '');

export { DRAFT_TTL_MS, readDraft, writeDraft, removeDraft, pruneDraftsForOwner } from './draft-storage';
export const parseWith = <T>(schema: z.ZodType<T>) => (value: unknown): T | null => { const result = schema.safeParse(value); return result.success ? result.data : null; };
export const arenaSessionDraftSchema = z.object({
  examId: z.string().min(1).max(1500),
  requestId: z.string().uuid(),
  submission: z.object({
    answers: z.array(z.string().max(LEARNING_LIMITS.answer)).min(1).max(LEARNING_LIMITS.items),
    date: z.number().int().positive(),
    lang: z.enum(['en', 'vi']),
  }).optional(),
});
export type ArenaSessionDraft = z.infer<typeof arenaSessionDraftSchema>;
const fullQuestion = questionContentSchema.safeExtend({ difficulty: questionMetadata.difficulty.default('Mixed'), section: questionMetadata.section.optional() });
const storedKey = (row: unknown) => row && typeof row === 'object' && 'correct' in row ? normalizeStoredKey(row) : row;
const activeSessionDraft = z.object({ id: z.string().uuid(), config: arenaConfigSchema, questions: z.array(z.preprocess(storedKey, fullQuestion)).min(1).max(50) }).refine(value => value.questions.length === Number(value.config.numQuestions));
// Older generators could return feedback too long to archive. Keep the learner's
// answers and retry identity when recovering a local draft with such feedback.
const draftFeedback = z.string().transform(value => value.length > LEARNING_LIMITS.text ? null : value).nullable().optional();
const draftHistory = z.looseObject({
  quizResults: z.array(z.preprocess(storedKey, z.looseObject({ aiFeedback: draftFeedback }))).max(LEARNING_LIMITS.items),
});
// Store a finished payload once, rather than duplicating its potentially large questions.
const pendingSessionDraft = z.object({ id: z.string().uuid(), completion: draftHistory.pipe(checkpointHistorySchema) }).transform(({ id, completion }) => ({
  id, completion, config: completion.config, questions: completion.quizResults,
}));
export const sessionDraftSchema = z.union([pendingSessionDraft, activeSessionDraft]);

// A pending checkpoint may be the only surviving copy after an interrupted
// write. Reopen obsolete zero answers for explicit entry, never as a retry.
const legacyCompletion = z.object({
  id: z.string().uuid(),
  completion: z.object({
    config: arenaConfigSchema, quizResults: z.array(z.looseObject({ type: z.string(), userAnswer: z.string() })).min(1).max(LEARNING_LIMITS.items),
    date: z.number().int().positive(), totalTime: z.number().finite().nonnegative().max(LEARNING_LIMITS.durationSeconds),
  }),
});
type RestoredSession = z.infer<typeof activeSessionDraft> & {
  completion?: z.infer<typeof checkpointHistorySchema>;
  progress?: QuizDraft;
};

export function restoreQuizSession(raw: unknown): RestoredSession | null {
  const current = parseWith(sessionDraftSchema)(raw);
  if (current) return current;
  const pending = legacyCompletion.safeParse(raw);
  if (!pending.success) return null;
  const { id, completion: { quizResults, config, date, totalTime } } = pending.data;
  if (!quizResults.some(row => row.type === 'Short Answer' && legacyZero(row.userAnswer))) return null;
  const session = parseWith(activeSessionDraft)({ id, config, questions: quizResults });
  if (!session) return null;
  const progress = parseWith(quizDraftSchema)(recoverZeroProgress({
    id, index: quizResults.length - 1, answers: quizResults, feedback: null, input: '',
    startedAtMs: Math.max(1, Math.floor(date - totalTime * 1000)), questionStartedAtMs: Date.now(),
  }, session.questions));
  return progress ? { ...session, progress } : null;
}
const result = z.object({
  question: z.string().max(LEARNING_LIMITS.text), correct: z.string().max(LEARNING_LIMITS.answer),
  explanation: z.string().max(LEARNING_LIMITS.text), type: z.enum(['Multiple Choice', 'Short Answer', 'True/False']), difficulty: questionMetadata.difficulty,
  options: z.array(z.string().max(LEARNING_LIMITS.answer)).max(4).optional(), section: questionMetadata.section.optional(),
  userAnswer: z.string().max(LEARNING_LIMITS.answer), isCorrect: z.boolean(), timeTakenSeconds: z.number().finite().nonnegative().max(LEARNING_LIMITS.durationSeconds),
  errorCategory: z.string().max(LEARNING_LIMITS.label).nullable().optional(), aiFeedback: draftFeedback,
}).refine(item => validSubmittedAnswer(item.type, item.userAnswer, item.errorCategory === 'Time Expired'));
// Repair only the previously supported zero spellings. Never turn a learner's
// answer into a different submission. Retain later answers at their own indices.
const recoverable = z.looseObject({
  answers: z.array(z.unknown()).max(LEARNING_LIMITS.items), feedback: z.unknown(),
  index: z.number().int().nonnegative().max(LEARNING_LIMITS.items - 1),
});
export function recoverZeroProgress(raw: unknown, questions: readonly { type: string }[]): unknown {
  const parsed = recoverable.safeParse(raw);
  if (!parsed.success) return raw;
  const row = parsed.data;
  const completed = [...row.answers];
  if (row.feedback && row.index === completed.length) completed.push(row.feedback);
  const invalid = completed.map((answer, index) => questions[index]?.type === 'Short Answer'
    && !!answer && typeof answer === 'object' && 'userAnswer' in answer && legacyZero(answer.userAnswer));
  const first = invalid.indexOf(true);
  if (first < 0) return raw;
  return { ...row, index: first, answers: completed.slice(0, first), feedback: null, input: '',
    completion: undefined, retained: completed.map((item, i) => i <= first || invalid[i] ? null : item) };
}

export function advanceAnswers<T>(answers: T[], feedback: T, retained?: (T | null)[]) {
  const updated = [...answers, feedback];
  while (retained?.[updated.length]) updated.push(retained[updated.length]!);
  return updated;
}

export const quizDraftSchema = z.object({
  id: z.string().uuid(), index: z.number().int().min(0).max(LEARNING_LIMITS.items - 1),
  retained: z.array(z.preprocess(storedKey, result).nullable()).max(LEARNING_LIMITS.items).optional(),
  answers: z.array(z.preprocess(storedKey, result)).max(LEARNING_LIMITS.items), feedback: z.preprocess(storedKey, result).nullable(), input: draftInput,
  startedAtMs: z.number().int().positive(), questionStartedAtMs: z.number().int().positive(),
  completion: z.object({ results: draftHistory, analysis: z.unknown().optional() }).optional().catch(undefined),
});
export type QuizDraft = Omit<z.infer<typeof quizDraftSchema>, 'answers' | 'feedback' | 'completion' | 'retained'> & {
  retained?: (QuizResultItem | null)[]; answers: QuizResultItem[]; feedback: QuizResultItem | null; completion?: unknown;
};
// Legacy drafts embedded full questions in each answer. Restore only the verdict
// fields and reconstruct from the canonical question at that index.
export const practiceDraftSchema = z.object({
  id: z.string().uuid(), concept: z.string().trim().min(1).max(LEARNING_LIMITS.label),
  questions: z.array(z.preprocess(storedKey, practiceQuestion)).min(1).max(LEARNING_LIMITS.items),
  index: z.number().int().min(0).max(LEARNING_LIMITS.items - 1),
  retained: z.array(practiceAnswer.nullable()).max(LEARNING_LIMITS.items).optional(),
  answers: z.array(practiceAnswer).max(LEARNING_LIMITS.items),
  feedback: practiceAnswer.nullable(), input: draftInput,
}).refine(({ index, questions, answers, feedback, retained }) =>
  index < questions.length && answers.length === index &&
  (!retained || (retained.length <= questions.length && retained.every((item, i) =>
    !item || consistentAnswer({ ...questions[i], ...item })))) &&
  answers.every((answer, i) => consistentAnswer({ ...questions[i], ...answer })) &&
  (!feedback || consistentAnswer({ ...questions[index], ...feedback }))
).transform(value => ({
  ...value,
  retained: value.retained?.map((item, i) => item && { ...value.questions[i], ...item }),
  answers: value.answers.map((answer, i) => ({ ...value.questions[i], ...answer })),
  feedback: value.feedback && { ...value.questions[value.index], ...value.feedback },
}));
export function restorePractice(raw: unknown) {
  const items = z.looseObject({ questions: z.array(z.looseObject({ type: z.string() })).max(LEARNING_LIMITS.items) }).safeParse(raw);
  return items.success ? parseWith(practiceDraftSchema)(recoverZeroProgress(raw, items.data.questions)) : null;
}
export const flashcardDraftSchema = z.object({
  archive: z.object({ id: z.string().uuid(), sourceType: z.enum(['manual', 'weak_point']) }).optional(),
  topic: flashcardWriteSchema.shape.sourceValue, cards: flashcardWriteSchema.shape.cards,
  index: z.number().int().min(0).max(LEARNING_LIMITS.items - 1), flipped: z.boolean(),
}).refine(value => value.index < value.cards.length);
