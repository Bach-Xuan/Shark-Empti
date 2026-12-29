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
  return skillKeys.map(key => {
    const seen = new Set<string>();
    let sum = 0, observations = 0, legacySum = 0, legacyCount = 0;
    analyses.forEach((analysis, i) => {
      const score = analysis?.cognitiveMetrics?.[key];
      const evidence = analysis?.skillEvidence?.[key];
      if (score === undefined || !Number.isFinite(score) || score < 0 || score > 100 || !evidence?.observations) return;
      const refs = evidence.evidenceQuestionIndices;
      if (!refs) {
        legacySum += score;
        legacyCount++;
        return;
      }
      if (refs.length !== evidence.observations || new Set(refs).size !== refs.length) return;
      const attempt = attempts?.[i];
      let topicId: string | undefined;
      for (const index of refs) {
        if (attempt) {
          const q = attempt.quizResults[index];
          if (!q || !answeredItem(q) || inconsistentArithmetic(q)) continue;
          topicId ??= roadmapTopicId(attempt.config);
          const identity = JSON.stringify([topicId, evidenceItemId(q)]);
          if (seen.has(identity)) continue;
          seen.add(identity);
        }
        sum += score;
        observations++;
      }
    });
    const A = observations ? sum / observations : legacyCount ? legacySum / legacyCount : null;
    const status = !observations ? legacyCount ? 'legacy' : 'unobserved'
      : observations < MIN_SKILL_EVIDENCE ? 'provisional' : 'evaluated';
    return { subject: t[key], A, observations, status };
  });
}

export type SkillScores = ReturnType<typeof skillScores>;
