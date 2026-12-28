import { inconsistentArithmetic } from '@/lib/arithmetic-check';
import { z } from 'zod';
import { LEARNING_LIMITS } from '@/lib/data-limits';
import { choiceKey, parseNumericAnswer } from '@/lib/arena-scoring';

export const questionMetadata = {
  difficulty: z.string().trim().min(1).max(100),
  section: z.string().trim().min(1).max(LEARNING_LIMITS.label),
};

export const generationCount = z.number().int().min(1).max(50);
const nonempty = z.string().trim().min(1);

/** Cross-field constraints are checked locally even if the provider accepts the JSON Schema. */
export const questionContentSchema = z.object({
  question: nonempty.max(LEARNING_LIMITS.text),
  type: z.enum(['Multiple Choice', 'True/False', 'Short Answer']),
  options: z.array(nonempty.max(LEARNING_LIMITS.answer)).max(4).optional(),
  correct: z.string().min(1).max(LEARNING_LIMITS.answer).refine(value => !!value.trim()),
  explanation: nonempty.max(LEARNING_LIMITS.text),
}).superRefine((question, context) => {
  const expected = question.type === 'Multiple Choice' ? 4 : question.type === 'True/False' ? 2 : 0;
  const options = question.options?.map(choiceKey) ?? [];
  if (question.type === 'Short Answer' && parseNumericAnswer(question.correct) === null) {
    context.addIssue({ code: 'custom', path: ['correct'], message: 'Use up to four characters, a minus only at the start and digits on both sides of a decimal point or comma. Write zero only as 0.' });
  }
  if (options.length !== expected || new Set(options).size !== options.length) {
    context.addIssue({ code: 'custom', path: ['options'], message: 'Invalid option count or duplicate options.' });
  }
  if (inconsistentArithmetic(question)) {
    context.addIssue({ code: 'custom', path: ['correct'], message: 'Ambiguous or inconsistent exact arithmetic answer.' });
  }
  if (expected && !options.includes(choiceKey(question.correct))) {
    context.addIssue({ code: 'custom', path: ['correct'], message: 'Answer must match an option.' });
  }
});
