import { z } from 'zod';
import { LEARNING_LIMITS } from './data-limits';
import { answeredItem, countMistakes, mistakeCategories } from './mistakes';
import { MIN_SKILL_EVIDENCE } from './score-bands';
export const cognitiveMetricsSchema = z.object({
 conceptMastery: z.number().min(0).max(100), applicationSkill: z.number().min(0).max(100),
 problemDecomposition: z.number().min(0).max(100), logicalReasoning: z.number().min(0).max(100),
 errorAwareness: z.number().min(0).max(100), instructionFollowing: z.number().min(0).max(100),
});
export const skillKeys = cognitiveMetricsSchema.keyof().options;
const indices = z.array(z.number().int().min(0).max(LEARNING_LIMITS.items - 1)).max(LEARNING_LIMITS.items);
export const indexedSkills = z.record(cognitiveMetricsSchema.keyof(), z.object({
  evidenceQuestionIndices: indices,
}).strict());
export const skillEvidenceSchema = z.record(cognitiveMetricsSchema.keyof(), z.object({
  observations: z.number().int().min(0).max(LEARNING_LIMITS.items),
  evidenceQuestionIndices: indices.optional(),
  bandsLowered: z.number().int().min(0).max(2),
}).strict());
export type SkillEvidence = z.infer<typeof skillEvidenceSchema>;

// The provider identifies evidence. Only the server counts it.
export function measuredSkills(input: z.infer<typeof indexedSkills>): SkillEvidence {
  return Object.fromEntries(skillKeys.map(key => {
    const evidenceQuestionIndices = input[key].evidenceQuestionIndices;
    return [key, { evidenceQuestionIndices, observations: evidenceQuestionIndices.length, bandsLowered: 0 }];
  })) as SkillEvidence;
}

export function validEvidence(items: EvidenceItem[], evidence: SkillEvidence) {
  return skillKeys.every(key => {
    const { observations, bandsLowered, evidenceQuestionIndices: refs } = evidence[key];
    return refs !== undefined && bandsLowered === 0 && observations === refs.length &&
      new Set(refs).size === refs.length && refs.every(index => items[index] && answeredItem(items[index]));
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
  const evidence = result.skillEvidence;
  if (!result.mistakes || !evidence) return false;
  const answered = items.filter(answeredItem).length;
  if (!validEvidence(items, evidence)) return false;
  if (skillKeys.some(key => !Number.isInteger(result.cognitiveMetrics[key]) ||
    (!evidence[key].observations && result.cognitiveMetrics[key] !== 0))) return false;
  if (answered < MIN_SKILL_EVIDENCE &&
    [result.en, result.vi].some(language => language.strengths.length || language.weaknesses.length)) return false;
  const pending = new Set(items.flatMap((item, i) => answeredItem(item) && !item.isCorrect ? [i] : []));
  for (const mistake of result.mistakes) {
    const label = items[mistake.questionIndex]?.errorCategory;
    if (!pending.delete(mistake.questionIndex) || (label && label !== mistake.category)) return false;
  }
  const counts = countMistakes(items, result.mistakes);
  return !pending.size && Object.keys(counts).length === Object.keys(result.errorCategories).length &&
    Object.entries(counts).every(([key, count]) => result.errorCategories[key] === count);
}

const statements = z.array(z.string().max(LEARNING_LIMITS.text)).max(LEARNING_LIMITS.analysisItems);
// Legacy history remains readable; producers and new writes use the bounded contract.
export const languageAnalysisSchema = z.object({ strengths: z.array(z.string()), weaknesses: z.array(z.string()), recommendations: z.array(z.string()) });
export const boundedLanguageAnalysisSchema = languageAnalysisSchema.extend({ strengths: statements, weaknesses: statements, recommendations: statements }).strict();
