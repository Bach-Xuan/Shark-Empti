import { defineRequest } from '../request-builder';
import { LEARNING_LIMITS } from '@/lib/data-limits';
import 'server-only';

/**
 * @fileOverview Numeric explanations for callers of the compatibility operation. Interactive grading is local.
 */

import { SHARK_GURU_ROLE, SHORT_ANSWER_RULE } from '@/ai/config/prompts';
import { z } from 'zod';
import { answersMatch, SHORT_ANSWER_LENGTH, parseNumericAnswer } from '@/lib/arena-scoring';

const numberText = z.string().max(SHORT_ANSWER_LENGTH).refine(value => parseNumericAnswer(value) !== null);

export const ShortAnswerAnalysisInputSchema = z.object({
  userAnswer: numberText,
  questionText: z.string().trim().min(1).max(LEARNING_LIMITS.text),
  correctAnswer: numberText,
  language: z.enum(['en', 'vi']),
});
export type ShortAnswerAnalysisInput = z.infer<typeof ShortAnswerAnalysisInputSchema>;

export const ShortAnswerAnalysisOutputSchema = z.object({
  isCorrect: z.boolean(),
  feedback: z.string().max(LEARNING_LIMITS.text),
  confidence: z.number().min(0).max(1),
});
export type ShortAnswerAnalysisOutput = z.infer<typeof ShortAnswerAnalysisOutputSchema>;

const SYSTEM_PROMPT = `${SHARK_GURU_ROLE}\n\nExplain the supplied numeric verdict briefly in the requested language. Respect signs, the stated unit and rounding rule. ${SHORT_ANSWER_RULE} Compare numeric values exactly after treating commas and points as equivalent decimal separators.
Use the supplied isCorrect. Confidence measures certainty in the explanation. If the question and key conflict, explain the ambiguity with confidence below 0.8.`;

export const buildShortAnswerAnalysisRequest = defineRequest('short-answer-analysis', ShortAnswerAnalysisInputSchema, ShortAnswerAnalysisOutputSchema, data => {
  const isCorrect = answersMatch({ type: 'Short Answer', question: data.questionText, correct: data.correctAnswer }, data.userAnswer);
  return {
    system: SYSTEM_PROMPT, prompt: JSON.stringify({ ...data, isCorrect }),
    schema: ShortAnswerAnalysisOutputSchema.refine(result => result.isCorrect === isCorrect),
  };
});
