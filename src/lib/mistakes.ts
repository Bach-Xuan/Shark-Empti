import type { QuizAnalysis } from './types';

export const mistakeCategories = ['Concept Error', 'Reasoning Error', 'Careless Mistake', 'Misinterpretation', 'Unclassified'] as const;
export type Mistake = { questionIndex: number; category: typeof mistakeCategories[number] };
type Verdict = { options?: string[]; isCorrect: boolean; userAnswer: string; errorCategory?: string | null; timedOut?: boolean };

export function isTimeout(item: Verdict) {
  return item.timedOut ?? (item.errorCategory === 'Time Expired' || (!item.isCorrect && !item.options?.includes('-') && item.userAnswer === '-' && !item.errorCategory));
}

export function answeredItem(item: Verdict) {
  return !!item.userAnswer.trim() && !isTimeout(item);
}

export function mistakeLabel(item: Verdict, index: number, analysis?: QuizAnalysis) {
  if (item.isCorrect) return null;
  if (isTimeout(item)) return 'Time Expired';
  const label = analysis?.mistakes?.find(m => m.questionIndex === index)?.category ?? item.errorCategory;
  return mistakeCategories.find(category => category === label) ?? 'Unclassified';
}

export function countMistakes(items: Verdict[], mistakes: Mistake[]) {
  const counts: Record<string, number> = {};
  for (const { category } of mistakes) counts[category] = (counts[category] ?? 0) + 1;
  const timeouts = items.filter(item => !item.isCorrect && isTimeout(item)).length;
  if (timeouts) counts['Time Expired'] = timeouts;
  const blanks = items.filter(item => !item.isCorrect && !isTimeout(item) && !item.userAnswer.trim()).length;
  if (blanks) counts.Unclassified = (counts.Unclassified ?? 0) + blanks;
  return counts;
}
