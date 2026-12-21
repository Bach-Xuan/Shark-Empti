import { LEARNING_LIMITS } from '@/lib/data-limits';
import { z } from 'zod';
import { questionContentSchema, questionMetadata } from '@/ai/question-schema';
import { arenaConfigSchema } from './public-firestore-schema';
import { consistentAnswer, flashcardWriteSchema, historyWriteSchema, practiceAnswer, practiceQuestion } from './learning-records';
import type { QuizResultItem } from './types';
import { isShortAnswerDraft, validSubmittedAnswer } from './arena-scoring';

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
const activeSessionDraft = z.object({ id: z.string().uuid(), config: arenaConfigSchema, questions: z.array(fullQuestion).min(1).max(50) }).refine(value => value.questions.length === Number(value.config.numQuestions));
// Older generators could return feedback too long to archive. Keep the learner's
// answers and retry identity when recovering a local draft with such feedback.
const draftFeedback = z.string().transform(value => value.length > LEARNING_LIMITS.text ? null : value).nullable().optional();
const draftHistory = z.looseObject({
  quizResults: z.array(z.looseObject({ aiFeedback: draftFeedback })).max(LEARNING_LIMITS.items),
});
// Store a finished payload once, rather than duplicating its potentially large questions.
const pendingSessionDraft = z.object({ id: z.string().uuid(), completion: draftHistory.pipe(historyWriteSchema) }).transform(({ id, completion }) => ({
  id, completion, config: completion.config, questions: completion.quizResults,
}));
export const sessionDraftSchema = z.union([pendingSessionDraft, activeSessionDraft]);
const result = z.object({
  question: z.string().max(LEARNING_LIMITS.text), correct: z.string().max(LEARNING_LIMITS.answer),
  explanation: z.string().max(LEARNING_LIMITS.text), type: z.enum(['Multiple Choice', 'Short Answer', 'True/False']), difficulty: questionMetadata.difficulty,
  options: z.array(z.string().max(LEARNING_LIMITS.answer)).max(4).optional(), section: questionMetadata.section.optional(),
  userAnswer: z.string().max(LEARNING_LIMITS.answer), isCorrect: z.boolean(), timeTakenSeconds: z.number().finite().nonnegative().max(LEARNING_LIMITS.durationSeconds),
  errorCategory: z.string().max(LEARNING_LIMITS.label).nullable().optional(), aiFeedback: draftFeedback,
}).refine(item => validSubmittedAnswer(item.type, item.userAnswer, item.errorCategory === 'Time Expired'));
export const quizDraftSchema = z.object({
  id: z.string().uuid(), index: z.number().int().min(0).max(LEARNING_LIMITS.items - 1),
  answers: z.array(result).max(LEARNING_LIMITS.items), feedback: result.nullable(), input: draftInput,
  startedAtMs: z.number().int().positive(), questionStartedAtMs: z.number().int().positive(),
  completion: z.object({ results: draftHistory, analysis: z.unknown().optional() }).optional().catch(undefined),
});
export type QuizDraft = Omit<z.infer<typeof quizDraftSchema>, 'answers' | 'feedback' | 'completion'> & {
  answers: QuizResultItem[]; feedback: QuizResultItem | null; completion?: unknown;
};
// Legacy drafts embedded full questions in each answer. Restore only the verdict
// fields and reconstruct from the canonical question at that index.
export const practiceDraftSchema = z.object({
  id: z.string().uuid(), concept: z.string().trim().min(1).max(LEARNING_LIMITS.label),
  questions: z.array(practiceQuestion).min(1).max(LEARNING_LIMITS.items),
  index: z.number().int().min(0).max(LEARNING_LIMITS.items - 1),
  answers: z.array(practiceAnswer).max(LEARNING_LIMITS.items),
  feedback: practiceAnswer.nullable(), input: draftInput,
}).refine(({ index, questions, answers, feedback }) =>
  index < questions.length && answers.length === index &&
  answers.every((answer, i) => consistentAnswer({ ...questions[i], ...answer })) &&
  (!feedback || consistentAnswer({ ...questions[index], ...feedback }))
).transform(value => ({
  ...value,
  answers: value.answers.map((answer, i) => ({ ...value.questions[i], ...answer })),
  feedback: value.feedback && { ...value.questions[value.index], ...value.feedback },
}));
export const flashcardDraftSchema = z.object({
  archive: z.object({ id: z.string().uuid(), sourceType: z.enum(['manual', 'weak_point']) }).optional(),
  topic: flashcardWriteSchema.shape.sourceValue, cards: flashcardWriteSchema.shape.cards,
  index: z.number().int().min(0).max(LEARNING_LIMITS.items - 1), flipped: z.boolean(),
}).refine(value => value.index < value.cards.length);
