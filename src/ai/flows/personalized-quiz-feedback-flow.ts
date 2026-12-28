import { defineRequest } from '../request-builder';

import 'server-only';

/**
 * @fileOverview This file implements a flow for bilingual quiz performance feedback.
 */

import { LATEX_RULE, SHARK_GURU_ROLE, SHORT_ANSWER_RULE } from '@/ai/config/prompts';
import { z } from 'zod';
import { LEARNING_LIMITS } from '@/lib/data-limits';
import { MIN_SKILL_EVIDENCE, SCORE_BANDS } from '@/lib/score-bands';

import { countMistakes } from '@/lib/mistakes';
import { cognitiveMetricsSchema, matchesAttempt, mistakesSchema, indexedSkills, measuredSkills, boundedLanguageAnalysisSchema as LanguageAnalysisSchema } from '@/lib/analysis-schema';
import { questionMetadata } from '@/ai/question-schema';

const QuizResultSchema = z.object({
  question: z.string().max(LEARNING_LIMITS.text),
  correct: z.string().max(LEARNING_LIMITS.answer),
  userAnswer: z.string().max(LEARNING_LIMITS.answer),
  isCorrect: z.boolean(),
  timeTakenSeconds: z.number().finite().min(0).max(LEARNING_LIMITS.durationSeconds),
  explanation: z.string().max(LEARNING_LIMITS.text),
  timedOut: z.boolean().optional(),
  abbreviated: z.boolean().optional(),
  type: z.string().refine(value => ['Short Answer', 'True/False', 'Multiple Choice'].includes(value)),
  difficulty: questionMetadata.difficulty,
});

export const PersonalizedQuizFeedbackInputSchema = z.object({
  quizResults: z.array(QuizResultSchema).min(1).max(LEARNING_LIMITS.items),
  originalTopic: z.string().trim().min(1).max(LEARNING_LIMITS.label).describe('The topic entered by the user.'),
});
export type PersonalizedQuizFeedbackInput = z.infer<typeof PersonalizedQuizFeedbackInputSchema>;

export const PersonalizedQuizFeedbackOutputSchema = z.object({
  topicEn: z.string().trim().min(1).max(LEARNING_LIMITS.label).describe('English translation of the topic.'),
  topicVi: z.string().trim().min(1).max(LEARNING_LIMITS.label).describe('Vietnamese translation of the topic.'),
  en: LanguageAnalysisSchema.describe('Feedback in English.'),
  vi: LanguageAnalysisSchema.describe('Feedback in Vietnamese.'),
  mistakes: mistakesSchema,
  skillEvidence: indexedSkills.transform(measuredSkills),
  cognitiveMetrics: cognitiveMetricsSchema.describe('Scores from 0-100 for each cognitive dimension.'),
});
export type PersonalizedQuizFeedbackOutput = z.infer<typeof PersonalizedQuizFeedbackOutputSchema> & { errorCategories: Record<string, number> };

const rubric = SCORE_BANDS.map(({ min, description }, index) =>
  `${min}–${(SCORE_BANDS[index + 1]?.min ?? 101) - 1} for ${description}`).join(', ');

const SYSTEM_PROMPT = `${SHARK_GURU_ROLE}\n\nReview this attempt in equivalent English and Vietnamese. Translate the topic. Use the recorded verdicts. In mistakes, give the zero-based questionIndex and category for each incorrect answered item exactly once. Exclude blanks and timeouts. For abbreviated items rely on the recorded verdict and avoid guessing missing reasoning. Classify errors as Misinterpretation, Concept Error, Reasoning Error, Careless Mistake or Unclassified. A slip needs evidence of the correct method. Speed alone proves nothing.

For new Short Answer exercises you recommend: ${SHORT_ANSWER_RULE} Preserve recorded verdicts on older exercises.
Use only distinct answered items relevant to each skill. Ignore blanks and timeout placeholders. Assess concept knowledge, application, decomposition of multi-step tasks, logical consistency, observable error detection or correction, and following explicit instructions. For each skill return evidenceQuestionIndices, a list of distinct zero-based indices of directly relevant answered questions. Use [] when unobserved.
Choose a whole score from these bands: ${rubric}. Estimate performance on that evidence alone. Never lower a score for a small sample. For an empty list use 0 only as a missing-value placeholder. Explain limited evidence in both languages. Never reduce the actual quiz score.

Only label strengths or weaknesses for groups with at least ${MIN_SKILL_EVIDENCE} relevant answers. Highlight ≥${SCORE_BANDS[3].min}% accuracy with mostly correct theory and no recurring main error. Flag improvement for accuracy below ${SCORE_BANDS[2].min}%, ≥3 similar errors, ≤60% theory accuracy or repeated basic success with all 3+ reasoning items missed. Otherwise use empty lists. Recommend a specific next task. ${LATEX_RULE}`;

export const buildPersonalizedQuizFeedbackRequest = defineRequest('personalized-quiz-feedback', PersonalizedQuizFeedbackInputSchema, PersonalizedQuizFeedbackOutputSchema, data => {
  return {
    system: SYSTEM_PROMPT,
    prompt: JSON.stringify(data),
    schema: PersonalizedQuizFeedbackOutputSchema
      .transform(result => ({ ...result, errorCategories: countMistakes(data.quizResults, result.mistakes) }))
      .refine(result => matchesAttempt(data.quizResults, result)),
  };
});
