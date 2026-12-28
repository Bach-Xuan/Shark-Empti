import { defineRequest } from '../request-builder';
import 'server-only';
import { fitsLearningRecord } from '@/lib/learning-payload';

/**
 * @fileOverview AI flow to generate practice questions based on past mistakes.
 */

import { QUESTION_RULES, SHARK_GURU_ROLE, SOLVABILITY_RULE } from '@/ai/config/prompts';
import { generationCount, questionContentSchema } from '@/ai/question-schema';
import { mistakeContextSchema } from '@/lib/practice-context';
import { z } from 'zod';

export const GeneratePracticeInputSchema = z.object({
  concept: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(100).optional(),
  grade: z.string().trim().min(1).max(100).optional(),
  numQuestions: generationCount,
  language: z.enum(['en', 'vi']),
  mistakeContext: mistakeContextSchema.optional(),
});
export type GeneratePracticeInput = z.infer<typeof GeneratePracticeInputSchema>;

const PracticeQuestionSchema = questionContentSchema.safeExtend({
  type: z.enum(['Multiple Choice', 'Short Answer']),
});

export const GeneratePracticeOutputSchema = z.object({
  questions: z.array(PracticeQuestionSchema).min(1).max(50),
});
export type GeneratePracticeOutput = z.infer<typeof GeneratePracticeOutputSchema>;

const SYSTEM_PROMPT = `${SHARK_GURU_ROLE}\n\nCreate exactly numQuestions new tasks on the selected concept. Respect the supplied subject and grade. Use relevant mistakeContext to target the missed distinction or step. Vary the situation and show how to check the result. Never quote past answers or infer a lasting weakness from one miss.
For missing, ambiguous or unrelated evidence use a concept-based progression from prerequisites through a common misconception to application. Adapt to the available count.
Aim for equal Multiple Choice and numeric Short Answer counts with an extra choice item for odd sets. Prefer choice items when a meaningful numeric task is unavailable.
${SOLVABILITY_RULE}
${QUESTION_RULES}`;

export const buildGeneratePracticeRequest = defineRequest('generate-practice', GeneratePracticeInputSchema, GeneratePracticeOutputSchema, data => {
  return {
    system: SYSTEM_PROMPT,
    prompt: JSON.stringify(data),
    schema: GeneratePracticeOutputSchema.extend({ questions: z.array(PracticeQuestionSchema).length(data.numQuestions).refine(items => fitsLearningRecord(items)) }),
  };
});
