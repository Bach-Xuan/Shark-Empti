/** Both the optional minus and the decimal separator occupy a slot. */
export const SHORT_ANSWER_LENGTH = 4;

export function isShortAnswerDraft(value: string) {
  if (!value || value === '-') return true;
  // Keep the integer part mandatory even while editing. Only a prefix may end in a separator.
  return value.length <= SHORT_ANSWER_LENGTH && /^-?[0-9]+(?:[.,][0-9]*)?$/.test(value)
    && (value.length < SHORT_ANSWER_LENGTH || /[0-9]$/.test(value));
}

export interface ArenaQuestion {
  question: string;
  type: string;
  correct: string;
}

// Keep "-0" editable as a decimal prefix, but never submit a second spelling of zero.
export function isNonCanonicalZero(value: string) {
  return value !== '0' && /^-?0+(?:[.,]0+)?$/.test(value);
}

/** Only persisted keys from the former four-slot grammar may be upgraded. */
export function legacyZero(value: unknown): boolean {
  return typeof value === 'string' && isShortAnswerDraft(value) && isNonCanonicalZero(value);
}

export function normalizeStoredKey<T extends { type?: unknown; correct?: unknown }>(item: T): T {
  return item.type === 'Short Answer' && legacyZero(item.correct) ? { ...item, correct: '0' } : item;
}

export function parseNumericAnswer(value: string): number | null {
  // A draft may end in a sign or separator. A submitted answer must end in a digit.
  if (!isShortAnswerDraft(value) || !/[0-9]$/.test(value) || isNonCanonicalZero(value)) return null;
  return Number(value.replace(',', '.'));
}

/** Keep validation, display and server grading independent of the device locale. */
export const choiceKey = (answer: string) => answer.trim().normalize('NFC');

export function answersMatch(question: ArenaQuestion, answer: string): boolean {
  if (question.type !== 'Short Answer') {
    return choiceKey(answer) === choiceKey(question.correct);
  }

  const expected = parseNumericAnswer(question.correct);
  return expected !== null && expected === parseNumericAnswer(answer);
}

export function validSubmittedAnswer(type: string, answer: string, timedOut = false) {
  return type !== 'Short Answer' || (timedOut && answer === '-') || parseNumericAnswer(answer) !== null;
}

// Empty strings cannot be options. Older submissions used '-' even for choice items.
export function isArenaTimeout(question: { options?: string[] }, answer: string) {
  return answer === '' || (answer === '-' && !question.options?.includes('-'));
}

export function validQuestionAnswer(question: { type: string; options?: string[] }, answer: string, expired = false) {
  if (isArenaTimeout(question, answer)) return expired;
  if (question.type === 'Short Answer') return parseNumericAnswer(answer) !== null;
  return question.options?.includes(answer) === true;
}

export function isTrustedArenaExam(questions: ArenaQuestion[]): boolean {
  return questions.every(question =>
    question.type !== 'Short Answer' || parseNumericAnswer(question.correct) !== null
  );
}

/** Scale integer counts first so 23/40 reaches exactly 57.5 before rounding. */
export function roundedPercent(count: number, total: number) {
  return total > 0 ? Math.round(100 * count / total) : 0;
}

export function calculateArenaScore(questions: ArenaQuestion[], answers: string[]): number {
  if (!questions.length || questions.length !== answers.length) return 0;
  const correctCount = questions.filter((question, index) => answersMatch(question, answers[index])).length;
  return roundedPercent(correctCount, questions.length);
}
