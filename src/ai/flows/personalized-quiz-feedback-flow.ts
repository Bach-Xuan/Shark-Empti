
import 'server-only';

/**
 * @fileOverview This file implements a flow for bilingual quiz performance feedback.
 */

import { LATEX_RULE, SHARK_GURU_ROLE, SHORT_ANSWER_RULE } from '@/ai/config/prompts';
import { z } from 'zod';
import { LEARNING_LIMITS } from '@/lib/data-limits';
import { KEEP_BAND_AT, ONE_BAND_AT, PROVISIONAL_CAP, SCORE_BANDS } from '@/lib/score-bands';

const QuizResultSchema = z.object({
  question: z.string(),
  correct: z.string(),
  userAnswer: z.string(),
  isCorrect: z.boolean(),
  timeTakenSeconds: z.number(),
  explanation: z.string(),
  type: z.string(),
  difficulty: z.string(),
});

import { cognitiveMetricsSchema, consistentEvidence, skillEvidenceSchema, boundedLanguageAnalysisSchema as LanguageAnalysisSchema } from '@/lib/analysis-schema';

export const PersonalizedQuizFeedbackInputSchema = z.object({
  quizResults: z.array(QuizResultSchema).min(1).max(LEARNING_LIMITS.items),
  originalTopic: z.string().describe('The topic entered by the user.'),
});
export type PersonalizedQuizFeedbackInput = z.infer<typeof PersonalizedQuizFeedbackInputSchema>;

export const PersonalizedQuizFeedbackOutputSchema = z.object({
  topicEn: z.string().trim().min(1).max(LEARNING_LIMITS.label).describe('English translation of the topic.'),
  topicVi: z.string().trim().min(1).max(LEARNING_LIMITS.label).describe('Vietnamese translation of the topic.'),
  en: LanguageAnalysisSchema.describe('Feedback in English.'),
  vi: LanguageAnalysisSchema.describe('Feedback in Vietnamese.'),
  errorCategories: z.record(z.string().min(1).max(LEARNING_LIMITS.label), z.number().int().min(0).max(LEARNING_LIMITS.items)).refine(value => Object.keys(value).length <= 100).describe('Count of errors by category.'),
  skillEvidence: skillEvidenceSchema,
  cognitiveMetrics: cognitiveMetricsSchema.describe('Scores from 0-100 for each cognitive dimension.'),
});
export type PersonalizedQuizFeedbackOutput = z.infer<typeof PersonalizedQuizFeedbackOutputSchema>;

const rubric = SCORE_BANDS.map(({ min, description }, index) =>
  `${min}–${(SCORE_BANDS[index + 1]?.min ?? 101) - 1} for ${description}`).join(', ');

const SYSTEM_PROMPT = `${SHARK_GURU_ROLE}\n\nReview this attempt in equivalent English and Vietnamese. Translate the topic. Use the recorded verdicts. Count each miss once as Misinterpretation, Concept Error, Reasoning Error, Careless Mistake or Unclassified. A slip needs evidence of the correct method. Speed alone proves nothing.

For new Short Answer exercises you recommend: ${SHORT_ANSWER_RULE} Preserve recorded verdicts on older exercises.
Use only distinct answered items relevant to each skill. Ignore blanks and timeout placeholders. Assess concept knowledge, application, decomposition of multi-step tasks, logical consistency, observable error detection or correction, and following explicit instructions. Record observations and actual bandsLowered in skillEvidence for each score.
Choose a whole score from these bands: ${rubric}. Require positive evidence for the higher band when performance is borderline.
With ${KEEP_BAND_AT}+ observations keep the band. With ${ONE_BAND_AT}-${KEEP_BAND_AT - 1} move down one band. With 1-${ONE_BAND_AT - 1} move down two bands. Stop at the lowest band. Return the final score within the adjusted band and report only the drop actually made. Never reduce the actual quiz score.
With zero observations, use answered accuracy as a provisional proxy lowered two bands, capped at ${PROVISIONAL_CAP}. If entirely unanswered use ${PROVISIONAL_CAP}. Report observations=0 and bandsLowered=0 for these unmeasured skills. Explain limitations in both languages. A discount alone never establishes a weakness.

Only label strengths or weaknesses for groups with at least ${KEEP_BAND_AT} relevant answers. Highlight ≥${SCORE_BANDS[3].min}% accuracy with mostly correct theory and no recurring main error. Flag improvement for accuracy below ${SCORE_BANDS[2].min}%, ≥3 similar errors, ≤60% theory accuracy or repeated basic success with all 3+ reasoning items missed. Otherwise use empty lists. Recommend a specific next task. ${LATEX_RULE}`;

export function buildPersonalizedQuizFeedbackRequest(input: PersonalizedQuizFeedbackInput) {
  const data = PersonalizedQuizFeedbackInputSchema.parse(input);
  const answered = data.quizResults.filter(item => item.userAnswer.trim() && item.userAnswer.trim() !== '-').length;
  return {
    system: SYSTEM_PROMPT,
    prompt: JSON.stringify(data),
    schema: PersonalizedQuizFeedbackOutputSchema.refine(result =>
      consistentEvidence(result.cognitiveMetrics, result.skillEvidence, answered)),
  };
}
