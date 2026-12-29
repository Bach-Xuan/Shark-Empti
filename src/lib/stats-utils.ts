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
  focusTopics: { topicId: string; topic: string; errorCount: number; totalQuestions: number }[];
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

const recommendationLimit = 5;

interface TopicInsight {
  evaluated?: boolean;
  missedSessions: number;
  lastMiss?: number;
  topic: string;
  strengths: string[];
  weaknesses: string[];
  recommendations: Map<string, RoadmapRecommendation>;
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
  missedSessions: 0,
  topic: '',
  strengths: [],
  weaknesses: [],
  recommendations: new Map(),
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
  const ordered = newestFirst(history);
  ordered.forEach(session => {
    const topic = studyTopic(session.config, currentLang, t);

    const topicId = roadmapTopicId(session.config);
    const currentTopic = topicInsights.get(topicId) ?? createEmptyTopicInsight();
    currentTopic.topic ||= topic;
    topicInsights.set(topicId, currentTopic);

    currentTopic.totalQuestions += session.quizResults.length;
    const previousErrors = currentTopic.errorCount;
    session.quizResults.forEach((result, index) => {
      if (result.isCorrect) return;

      totalErrors++;
      currentTopic.errorCount++;

      const candidate = mistakeLabel(result, index, session.analysis) as ErrorType;
      const errorType = ERROR_TYPES.includes(candidate) ? candidate : 'Unclassified';

      errorFrequency[errorType] = (errorFrequency[errorType] || 0) + 1;
    });

    if (currentTopic.errorCount > previousErrors) {
      currentTopic.missedSessions++;
      currentTopic.lastMiss ??= session.date;
    }

    if (!session.analysis) return;

    const analysis = (session.analysis as SessionAnalysis)[currentLang];

    // The bilingual ID determines the text in either locale. Older duplicates
    // cannot change the first five tasks, but still contribute to other metrics.
    const { recommendations } = currentTopic;
    if (recommendations.size < recommendationLimit) {
      for (const rec of roadmapRecommendations(session, currentLang)) {
        recommendations.set(rec.id, rec);
        if (recommendations.size === recommendationLimit) break;
      }
    }
    if (!analysis) return;

    // Free-text feedback has no stable knowledge ID. Keep both sides from
    // the same latest assessment so an old weakness cannot shadow progress.
    if (currentTopic.evaluated || !(analysis.strengths?.length || analysis.weaknesses?.length)) return;
    currentTopic.evaluated = true;
    const distinct = (values: string[] = []) => {
      const entries = new Map<string, string>();
      for (const value of values) {
        const text = value.trim();
        if (text) entries.set(text.normalize('NFC'), text);
      }
      return entries;
    };
    const strengths = distinct(analysis.strengths), weaknesses = distinct(analysis.weaknesses);
    currentTopic.strengths = [...strengths].filter(([key]) => !weaknesses.has(key)).map(([, text]) => text);
    currentTopic.weaknesses = [...weaknesses].filter(([key]) => !strengths.has(key)).map(([, text]) => text);
  });

  // A one-in-four prior moderates small samples. Ties favor recurring and recent errors.
  const focusTopics = [...topicInsights].filter(([, item]) => item.errorCount && item.topic)
    .sort(([, a], [, b]) => (b.errorCount + 1) / (b.totalQuestions + 4) - (a.errorCount + 1) / (a.totalQuestions + 4)
      || b.missedSessions - a.missedSessions || (b.lastMiss ?? 0) - (a.lastMiss ?? 0))
    .slice(0, 3).map(([topicId, { topic, errorCount, totalQuestions }]) => ({ topicId, topic, errorCount, totalQuestions }));

  const processedGroupedInsights = Array.from(topicInsights.entries())
    .map(([topicId, data]) => ({
      topicId,
      topic: data.topic,
      strengths: data.strengths.slice(0, 3),
      weaknesses: data.weaknesses.slice(0, 3),
      recommendations: [...data.recommendations.values()],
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

  // Timeouts and unclassified responses remain separate counts in barData.
  const classified = ERROR_TYPES.filter(key => key !== 'Time Expired' && key !== 'Unclassified');
  const peak = Math.max(...classified.map(key => errorFrequency[key]));
  const mostFrequentError = peak ? classified.filter(key => errorFrequency[key] === peak)
    .map(key => errorLabels[key]).join(' · ') : t.none;

  return {
    totalAttempts,
    totalErrors,
    mostFrequentError,
    focusTopics,
    radarData: skillScores(ordered.map(item => item.analysis), t, ordered),
    barData: Object.entries(errorFrequency).map(([key, count]) => ({
      name: errorLabels[key as keyof typeof errorLabels] || key,
      count,
    })),
    processedGroupedInsights,
  };
}
