import { z } from 'zod';
import { LEARNING_LIMITS } from './data-limits';
import { answeredItem, countMistakes, mistakeCategories } from './mistakes';
import { KEEP_BAND_AT, evidenceDiscount, PROVISIONAL_CAP, scoreBand, SCORE_BANDS } from './score-bands';
export const cognitiveMetricsSchema = z.object({
 conceptMastery: z.number().min(0).max(100), applicationSkill: z.number().min(0).max(100),
 problemDecomposition: z.number().min(0).max(100), logicalReasoning: z.number().min(0).max(100),
 errorAwareness: z.number().min(0).max(100), instructionFollowing: z.number().min(0).max(100),
});
export const skillKeys = cognitiveMetricsSchema.keyof().options;
export const skillEvidenceSchema = z.record(cognitiveMetricsSchema.keyof(), z.object({
  observations: z.number().int().min(0).max(LEARNING_LIMITS.items),
  bandsLowered: z.number().int().min(0).max(2),
}).strict());
export type SkillEvidence = z.infer<typeof skillEvidenceSchema>;

/** Validate the model's reported adjustment without computing a second grade. */
export function consistentEvidence(metrics: z.infer<typeof cognitiveMetricsSchema>, evidence: SkillEvidence, answered: number) {
  return skillKeys.every(key => {
    const { observations, bandsLowered } = evidence[key];
    const score = metrics[key];
    if (observations > answered || !Number.isInteger(score)) return false;
    if (!observations) return !bandsLowered && (answered ? score <= PROVISIONAL_CAP : score === PROVISIONAL_CAP);
    const reduction = evidenceDiscount(observations);
    const band = scoreBand(score);
    // A smaller drop is possible only at the floor. The implied starting band must exist.
    return bandsLowered <= reduction && (band === 0 || bandsLowered === reduction)
      && band + bandsLowered < SCORE_BANDS.length;
  });
}
export const mistakesSchema = z.array(z.object({
  questionIndex: z.number().int().min(0).max(LEARNING_LIMITS.items - 1),
  category: z.enum(mistakeCategories),
}).strict()).max(LEARNING_LIMITS.items);

type EvidenceItem = Parameters<typeof answeredItem>[0];
type Analysis = {
  mistakes?: z.infer<typeof mistakesSchema>;
  skillEvidence?: SkillEvidence;
  cognitiveMetrics: z.infer<typeof cognitiveMetricsSchema>;
  errorCategories: Record<string, number>;
  en: { strengths: string[]; weaknesses: string[] };
  vi: { strengths: string[]; weaknesses: string[] };
};

export function matchesAttempt(items: EvidenceItem[], result: Analysis) {
  if (result.mistakes && !result.skillEvidence) return false;
  const answered = items.filter(answeredItem).length;
  if (result.skillEvidence && !consistentEvidence(result.cognitiveMetrics, result.skillEvidence, answered)) return false;
  if (result.skillEvidence && answered < KEEP_BAND_AT &&
    [result.en, result.vi].some(language => language.strengths.length || language.weaknesses.length)) return false;
  if (!result.mistakes) {
    // Older clients supplied only aggregate counts. Never invent item assignments.
    return Object.entries(result.errorCategories).every(([key]) =>
      key === 'Time Expired' || mistakeCategories.some(name => name === key))
      && Object.values(result.errorCategories).reduce((n, count) => n + count, 0) <= items.filter(i => !i.isCorrect).length;
  }
  const pending = new Set(items.flatMap((item, i) => answeredItem(item) && !item.isCorrect ? [i] : []));
  for (const mistake of result.mistakes) if (!pending.delete(mistake.questionIndex)) return false;
  const counts = countMistakes(items, result.mistakes);
  return !pending.size && Object.keys(counts).length === Object.keys(result.errorCategories).length &&
    Object.entries(counts).every(([key, count]) => result.errorCategories[key] === count);
}

const statements = z.array(z.string().max(LEARNING_LIMITS.text)).max(LEARNING_LIMITS.analysisItems);
// Legacy history remains readable; producers and new writes use the bounded contract.
export const languageAnalysisSchema = z.object({ strengths: z.array(z.string()), weaknesses: z.array(z.string()), recommendations: z.array(z.string()) });
export const boundedLanguageAnalysisSchema = languageAnalysisSchema.extend({ strengths: statements, weaknesses: statements, recommendations: statements }).strict();
