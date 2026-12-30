import type { QuizAnalysis, QuizHistoryItem } from './types';
import type { TranslationSet } from './translations';
import { skillKeys } from './analysis-schema';
import { inconsistentArithmetic } from './arithmetic-check';
import { answeredItem, evidenceItemId } from './mistakes';
import { MIN_SKILL_EVIDENCE } from './score-bands';
import { roadmapTopicId } from './roadmap-identity';

// With newest-first attempts, repeated evidence contributes only its latest estimate.
// Count-only legacy scores are a separate fallback, never mixed with indexed estimates.
export function skillScores(analyses: (QuizAnalysis | undefined)[], t: TranslationSet, attempts?: Pick<QuizHistoryItem, 'config' | 'quizResults'>[]) {
  const totals = skillKeys.map(() => ({ sum: 0, observations: 0, legacySum: 0, legacyCount: 0 }));
  // One bit per skill records which of the six estimates already used an item.
  const seen = new Map<string, number>();
  analyses.forEach((analysis, i) => {
    if (!analysis?.skillEvidence) return;
    const attempt = attempts?.[i];
    const identities = new Map<number, string | null>();
    let topicId: string | undefined;
    skillKeys.forEach((key, slot) => {
      const score = analysis.cognitiveMetrics?.[key];
      const evidence = analysis.skillEvidence?.[key];
      if (score === undefined || !Number.isFinite(score) || score < 0 || score > 100 || !evidence?.observations) return;
      const total = totals[slot];
      const refs = evidence.evidenceQuestionIndices;
      if (!refs) {
        total.legacySum += score;
        total.legacyCount++;
        return;
      }
      if (refs.length !== evidence.observations || new Set(refs).size !== refs.length) return;
      for (const index of refs) {
        if (attempt) {
          let identity = identities.get(index);
          if (identity === undefined) {
            const q = attempt.quizResults[index];
            topicId ??= roadmapTopicId(attempt.config);
            identity = q && answeredItem(q) && !inconsistentArithmetic(q)
              ? JSON.stringify([topicId, evidenceItemId(q)]) : null;
            identities.set(index, identity);
          }
          if (identity === null) continue;
          const used = seen.get(identity) ?? 0;
          const bit = 1 << slot;
          if (used & bit) continue;
          seen.set(identity, used | bit);
        }
        total.sum += score;
        total.observations++;
      }
    });
  });
  return skillKeys.map((key, slot) => {
    const { sum, observations, legacyCount, legacySum } = totals[slot];
    const A = observations ? sum / observations : legacyCount ? legacySum / legacyCount : null;
    const status = !observations ? legacyCount ? 'legacy' : 'unobserved'
      : observations < MIN_SKILL_EVIDENCE ? 'provisional' : 'evaluated';
    return { subject: t[key], A, observations, status };
  });
}

export type SkillScores = ReturnType<typeof skillScores>;
