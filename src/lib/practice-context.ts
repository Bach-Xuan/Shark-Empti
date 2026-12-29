import { z } from 'zod';
import { studyTopic, subjectOptions } from './subjects';
import { answeredItem, evidenceItemId, mistakeLabel } from './mistakes';
import type { TranslationSet } from './translations';
import { roadmapTopicId } from './roadmap-identity';
import type { Language, QuizHistoryItem } from './types';
import { jsonBytes } from './learning-payload';
import { LEARNING_LIMITS } from './data-limits';
import { newestFirst } from './stats-utils';
import { inconsistentArithmetic } from './arithmetic-check';
import { choiceKey } from './arena-scoring';

const answer = z.string().trim().min(1).max(LEARNING_LIMITS.answer);
const example = z.object({
  question: z.string().trim().min(1).max(LEARNING_LIMITS.text),
  userAnswer: answer, correct: answer,
  type: z.enum(['Multiple Choice', 'True/False', 'Short Answer']).optional(),
  options: z.array(answer).min(2).max(4).optional(),
});
const maxExamples = 3;
// Reserve space for escaped topic, subject, grade and envelope within 16 KiB.
const contextBytes = 12_000;
export const mistakeContextSchema = z.array(example).max(maxExamples).refine(rows => jsonBytes(rows) <= contextBytes);

type Topic = { topicId: string; topic: string; subject?: string; grade?: string };
const field = (value: string) => value?.trim() && value !== 'none' && value.length <= 100 ? value.trim() : undefined;

export function practiceTopics(groups: (Topic & { errorCount: number })[], history: QuizHistoryItem[], lang: Language, t: TranslationSet) {
  const topics = new Map<string, Topic>();
  for (const group of groups) {
    if (group.errorCount > 0 && group.topic.trim() && group.topic.length <= 200) topics.set(group.topicId, { topicId: group.topicId, topic: group.topic });
  }
  const visited = new Set<string>();
  for (const { config, quizResults } of newestFirst(history)) {
    const topicId = roadmapTopicId(config);
    if (visited.has(topicId) || (!topics.has(topicId) && !quizResults.some(result => !result.isCorrect))) continue;
    const topic = topics.get(topicId)?.topic ?? studyTopic(config, lang, t);
    if (!topic) continue;
    visited.add(topicId);
    topics.set(topicId, { topicId, topic, subject: field(config.subject), grade: field(config.grade) });
  }
  const names = new Map<string, number>();
  for (const { topic } of topics.values()) names.set(topic, (names.get(topic) ?? 0) + 1);
  return [...topics.values()].map(item => {
    const subject = subjectOptions(t).find(option => option.id === item.subject)?.label ?? item.subject;
    const detail = [subject, item.grade && t.gradeLabel + ' ' + item.grade].filter(Boolean).join(' · ');
    return { ...item, detail: names.get(item.topic)! > 1 ? detail : '' };
  });
}

type Example = z.infer<typeof example>;
type Candidate = { data: Example; bytes: number; category: string; pattern: string; date: number; misses: number; corrected: number };

function compareCandidates(a: Candidate, b: Candidate, patterns: Set<string>, categories: Set<string>) {
  return a.corrected - b.corrected
    || Number(patterns.has(a.pattern)) - Number(patterns.has(b.pattern))
    || Number(categories.has(a.category)) - Number(categories.has(b.category))
    || b.misses - a.misses || b.date - a.date || a.data.question.localeCompare(b.data.question);
}

/** Count only later answered attempts. Numeric templates affect diversity, never mastery. */
export function practiceEvidence(history: QuizHistoryItem[], topicId: string) {
  const laterCorrect = new Map<string, number>();
  const candidates = new Map<string, Candidate>();
  let omitted = false;
  for (const session of newestFirst(history)) {
    if (roadmapTopicId(session.config) !== topicId) continue;
    for (let index = session.quizResults.length - 1; index >= 0; index--) {
      const result = session.quizResults[index];
      if (!answeredItem(result) || inconsistentArithmetic(result)) continue;
      const id = evidenceItemId(result);
      const previous = candidates.get(id);
      if (previous) {
        if (!result.isCorrect) previous.misses++;
        continue;
      }
      const corrected = laterCorrect.get(id) ?? 0;
      if (result.isCorrect) {
        laterCorrect.set(id, corrected + 1);
        continue;
      }
      if (corrected >= 2 || choiceKey(result.userAnswer) === choiceKey(result.correct)) continue;
      const parsed = example.safeParse(result);
      if (!parsed.success) {
        omitted = true;
        continue;
      }
      const bytes = jsonBytes(parsed.data);
      if (bytes + 2 > contextBytes) {
        omitted = true;
        continue;
      }
      candidates.set(id, { data: parsed.data, bytes, category: mistakeLabel(result, index, session.analysis) ?? 'Unclassified',
        pattern: choiceKey(result.question).replace(/\d+(?:[.,]\d+)?/g, '#').replace(/\s+/g, ' '),
        date: session.date, misses: 1, corrected });
    }
  }
  const examples: Example[] = [];
  const categories = new Set<string>(), patterns = new Set<string>();
  let remaining = contextBytes - 2;
  for (let round = 0; round < maxExamples && candidates.size; round++) {
    // A strict comparison keeps the first insertion on ties, as in a stable sort.
    const separator = Number(round > 0);
    let next: [string, Candidate] | undefined;
    for (const entry of candidates) {
      const candidate = entry[1];
      if (candidate.bytes + separator > remaining) continue;
      if (!next || compareCandidates(candidate, next[1], patterns, categories) < 0) next = entry;
    }
    if (!next) { omitted = true; break; }
    const [id, item] = next;
    remaining -= item.bytes + separator;
    examples.push(item.data);
    categories.add(item.category);
    patterns.add(item.pattern);
    candidates.delete(id);
  }
  return { examples, omitted };
}

export function practiceMistakes(history: QuizHistoryItem[], topicId: string) {
  return practiceEvidence(history, topicId).examples;
}
