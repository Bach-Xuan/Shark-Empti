import type { QuizAnalysis } from './types';
import type { TranslationSet } from './translations';
import { skillKeys } from './analysis-schema';

export function skillScores(analyses: (QuizAnalysis | undefined)[], t: TranslationSet) {
  return skillKeys.map(key => {
    let sum = 0, count = 0, oneBand = 0, twoBands = 0, provisional = 0;
    for (const analysis of analyses) {
      const score = analysis?.cognitiveMetrics?.[key];
      if (score === undefined || !Number.isFinite(score) || score < 0 || score > 100) continue;
      sum += score;
      count++;
      const evidence = analysis?.skillEvidence?.[key];
      if (evidence?.observations === 0) provisional++;
      else if (evidence?.bandsLowered === 1) oneBand++;
      else if (evidence?.bandsLowered === 2) twoBands++;
    }
    return { subject: t[key], A: count ? sum / count : null, count, oneBand, twoBands, provisional };
  });
}

export type SkillScores = ReturnType<typeof skillScores>;
