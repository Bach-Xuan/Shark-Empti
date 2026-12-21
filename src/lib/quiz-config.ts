import { z } from 'zod';
import type { QuizConfig } from './types';
/** Mixed is a selection mode. A fixed choice must match every generated item. */
export function matchesQuizConfig(config: { type: string; difficulty: string }, item: { type: string; difficulty: string }) {
  return (config.type === 'Mixed' || item.type === config.type)
    && (config.difficulty === 'Mixed' || item.difficulty === config.difficulty);
}

// Keep the range already offered by Setup and supported by stored Arena exams.
export const QUIZ_LIMITS = { questions: 50, minutes: 999 } as const;

export const quizTypeSchema = z.enum(['Multiple Choice', 'True/False', 'Short Answer', 'Mixed']);

const positiveInteger = z.union([
  z.string().regex(/^\d+$/).transform(Number),
  z.number(),
]).pipe(z.number().int().positive());

export const numericQuizConfigSchema = z.object({
  numQuestions: positiveInteger.pipe(z.number().max(QUIZ_LIMITS.questions)),
  timeLimit: z.preprocess(
    value => value === '' || value == null ? undefined : value,
    positiveInteger.pipe(z.number().max(QUIZ_LIMITS.minutes)).optional(),
  ),
});

export type ValidatedQuizConfig = Omit<QuizConfig, 'numQuestions' | 'timeLimit'> & z.infer<typeof numericQuizConfigSchema>;

export function validateQuizConfig(config: QuizConfig): ValidatedQuizConfig {
  const numeric = numericQuizConfigSchema.parse(config);
  return { ...config, ...numeric, timeLimit: numeric.timeLimit };
}
