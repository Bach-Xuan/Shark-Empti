import { defineRequest } from '../request-builder';
import 'server-only';

/**
 * @fileOverview This file implements a flow to validate if a topic is academic and consistent with the subject.
 */

import { QUIZ_SCOPE_RULE, SHARK_GURU_ROLE } from '@/ai/config/prompts';
import { LEARNING_LIMITS } from '@/lib/data-limits';
import { z } from 'zod';

export const AcademicValidationInputSchema = z.object({
  topic: z.string().trim().min(1).max(LEARNING_LIMITS.label).describe('The topic to validate.'),
  subject: z.string().trim().min(1).max(100).optional().describe('The selected subject.'),
  grade: z.string().trim().min(1).max(100).optional().describe('The selected grade.'),
  language: z.enum(['en', 'vi']).describe('The language for the reason.'),
});
export type AcademicValidationInput = z.infer<typeof AcademicValidationInputSchema>;

export const AcademicValidationOutputSchema = z.object({
  isValid: z.boolean().describe('Whether the configuration (subject, grade, topic) is valid for quiz generation.'),
  reason: z.string().optional().describe('Brief reason if invalid, in the requested language.'),
});
export type AcademicValidationOutput = z.infer<typeof AcademicValidationOutputSchema>;

const SYSTEM_PROMPT = `${SHARK_GURU_ROLE}\n\nDecide whether the topic supports a specific, self-contained academic task.
${QUIZ_SCOPE_RULE}

Accept clear interdisciplinary or advanced objectives. The generator may supply example values and formulas. Missing optional fields alone are fine.
For a non-academic topic or clear subject conflict, return isValid=false and a brief reason with a useful correction. Only ask one focused question in reason when unresolved ambiguity changes the task, including a required missing source. Do not generate questions here.`;

export const buildAcademicValidationRequest = defineRequest('academic-validation', AcademicValidationInputSchema, AcademicValidationOutputSchema, data => {
  return { system: SYSTEM_PROMPT, prompt: JSON.stringify(data) };
});
