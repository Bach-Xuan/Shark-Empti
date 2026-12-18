import { z } from 'zod';
import { LEARNING_LIMITS } from './data-limits';
import { evidenceDiscount, PROVISIONAL_CAP, scoreBand, SCORE_BANDS } from './score-bands';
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
const statements = z.array(z.string().max(LEARNING_LIMITS.text)).max(LEARNING_LIMITS.analysisItems);
// Legacy history remains readable; producers and new writes use the bounded contract.
export const languageAnalysisSchema = z.object({ strengths: z.array(z.string()), weaknesses: z.array(z.string()), recommendations: z.array(z.string()) });
export const boundedLanguageAnalysisSchema = languageAnalysisSchema.extend({ strengths: statements, weaknesses: statements, recommendations: statements }).strict();
