import { z } from 'zod';
import { studyTopic } from './subjects';
import { answeredItem } from './mistakes';
import type { TranslationSet } from './translations';
import { roadmapTopicId } from './roadmap-identity';
import type { Language, QuizHistoryItem } from './types';

const example = z.object({
  question: z.string().trim().min(1).max(500),
  userAnswer: z.string().trim().min(1).max(120),
  correct: z.string().trim().min(1).max(120),
});
const maxExamples = 3;
export const mistakeContextSchema = z.array(example).max(maxExamples);

type Topic = { topicId: string; topic: string };

// A failed feedback request can leave usable mistakes without a Dashboard insight.
export function practiceTopics(groups: (Topic & { errorCount: number })[], history: QuizHistoryItem[], lang: Language, t: TranslationSet) {
  const topics = new Map<string, Topic>();
  for (const group of groups) {
    if (group.errorCount > 0 && group.topic.trim() && group.topic.length <= 200) topics.set(group.topicId, group);
  }
  for (const { config, quizResults } of history) {
    const topicId = roadmapTopicId(config);
    if (topics.has(topicId) || !quizResults.some(result => !result.isCorrect)) continue;
    const topic = studyTopic(config, lang, t);
    if (!topic) continue;
    topics.set(topicId, { topicId, topic });
  }
  return [...topics.values()];
}

/** The owner-scoped history feed is newest first. Skip incomplete examples instead of clipping meaning. */
export function practiceMistakes(history: QuizHistoryItem[], topicId: string) {
  const examples: z.infer<typeof example>[] = [];
  for (const session of history) {
    if (roadmapTopicId(session.config) !== topicId) continue;
    for (const result of session.quizResults) {
      if (result.isCorrect || !answeredItem(result)) continue;
      const parsed = example.safeParse(result);
      if (!parsed.success) continue;
      const { question, userAnswer, correct } = parsed.data;
      if (userAnswer === correct || examples.some(item => item.question === question)) continue;
      examples.push(parsed.data);
      if (examples.length === maxExamples) return examples;
    }
  }
  return examples;
}
