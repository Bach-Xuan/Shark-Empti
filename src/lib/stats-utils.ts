import { studyTopic } from './subjects';
import { mistakeLabel } from '@/lib/mistakes';
import { skillScores, type SkillScores } from './skill-scores';
import {
Language,
QuizHistoryItem,
} from "./types";

import { uiMessage } from './i18n';
import { TranslationSet } from "./translations";
import { roadmapTopicId, roadmapRecommendations, type RoadmapRecommendation } from './roadmap-identity';

export interface DashboardStats {
  totalAttempts: number;
  totalErrors: number;
  mostFrequentError: string;
  radarData: SkillScores;
  barData: Array<{ name: string; count: number }>;
  processedGroupedInsights: Array<{
    topicId: string;
    topic: string;
    strengths: string[];
    weaknesses: string[];
    recommendations: RoadmapRecommendation[];
    errorCount: number;
    totalQuestions: number;
    errorRate: number;
  }>;
}

const ERROR_TYPES = [
  "Concept Error",
  "Reasoning Error",
  "Careless Mistake",
  "Misinterpretation",
  "Time Expired",
  "Unclassified",
] as const;

type ErrorType = (typeof ERROR_TYPES)[number];

interface TopicInsight {
  topic: string;
  strengths: string[];
  weaknesses: string[];
  recommendations: RoadmapRecommendation[];
  errorCount: number;
  totalQuestions: number;
}

interface LocalizedAnalysis {
  strengths?: string[];
  weaknesses?: string[];
  recommendations?: string[];
}

type SessionAnalysis = Partial<Record<Language, LocalizedAnalysis>>;

const createEmptyTopicInsight = (): TopicInsight => ({
  topic: '',
  strengths: [],
  weaknesses: [],
  recommendations: [],
  errorCount: 0,
  totalQuestions: 0,
});

function byRecency(a: QuizHistoryItem, b: QuizHistoryItem) {
  return b.date - a.date || (b.id ?? JSON.stringify(b.config)).localeCompare(a.id ?? JSON.stringify(a.config));
}
export function newestFirst(history: QuizHistoryItem[]) {
  return history.some((item, i) => i > 0 && byRecency(history[i - 1], item) > 0)
    ? [...history].sort(byRecency) : history;
}

export function calculateDashboardStats(
  history: QuizHistoryItem[],
  t: TranslationSet,
  currentLang: Language
): DashboardStats | null {
  if (!history?.length) {
    return null;
  }

  const totalAttempts = history.length;
  let totalErrors = 0;

  const errorFrequency: Record<ErrorType, number> =
    ERROR_TYPES.reduce(
      (acc, type) => {
        acc[type] = 0;
        return acc;
      },
      Object.create(null) as Record<ErrorType, number>
    );

  const topicInsights = new Map<string, TopicInsight>();

  // Deterministic recency ordering also makes capped lists independent of fetch order.
  newestFirst(history).forEach(session => {
    const topic = studyTopic(session.config, currentLang, t);

    const topicId = roadmapTopicId(session.config);
    const currentTopic = topicInsights.get(topicId) ?? createEmptyTopicInsight();
    currentTopic.topic ||= topic;
    topicInsights.set(topicId, currentTopic);

    currentTopic.totalQuestions += session.quizResults.length;

    session.quizResults.forEach((result, index) => {
      if (result.isCorrect) return;

      totalErrors++;
      currentTopic.errorCount++;

      const candidate = mistakeLabel(result, index, session.analysis) as ErrorType;
      const errorType = ERROR_TYPES.includes(candidate) ? candidate : 'Unclassified';

      errorFrequency[errorType] = (errorFrequency[errorType] || 0) + 1;
    });

    if (!session.analysis) return;

    const analysis = (session.analysis as SessionAnalysis)[currentLang];

    currentTopic.recommendations.push(...roadmapRecommendations(session, currentLang));
    if (!analysis) return;

    currentTopic.strengths.push(...(analysis.strengths || []));
    currentTopic.weaknesses.push(...(analysis.weaknesses || []));
  });

  const processedGroupedInsights = Array.from(topicInsights.entries())
    .map(([topicId, data]) => ({
      topicId,
      topic: data.topic,
      strengths: [...new Set(data.strengths)].slice(0, 3),
      weaknesses: [...new Set(data.weaknesses)].slice(0, 3),
      recommendations: [...new Map(data.recommendations.map(rec => [rec.id, rec])).values()].slice(0, 5),
      errorCount: data.errorCount,
      totalQuestions: data.totalQuestions,
      errorRate:
        data.totalQuestions > 0 ? data.errorCount / data.totalQuestions : 0,
    }))
    .filter(
      group =>
        group.strengths.length ||
        group.weaknesses.length ||
        group.recommendations.length
    );

  const errorLabels = {
    "Concept Error": t.conceptError,
    "Reasoning Error": t.reasoningError,
    "Careless Mistake": t.carelessMistake,
    Misinterpretation: t.misinterpretation,
    'Time Expired': uiMessage(currentLang, 'quiz.time_expired'),
    Unclassified: currentLang === 'vi' ? 'Chưa phân loại' : 'Unclassified',
  };

  const dominantError = Object.entries(errorFrequency).reduce((prev, current) =>
    current[1] >= prev[1] ? current : prev
  );

  const mostFrequentError =
    dominantError[1] > 0
      ? errorLabels[dominantError[0] as keyof typeof errorLabels] ||
        dominantError[0]
      : t.none;

  return {
    totalAttempts,
    totalErrors,
    mostFrequentError,
    radarData: skillScores(history.map(item => item.analysis), t),
    barData: Object.entries(errorFrequency).map(([key, count]) => ({
      name: errorLabels[key as keyof typeof errorLabels] || key,
      count,
    })),
    processedGroupedInsights,
  };
}
