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

export function parseNumericAnswer(value: string): number | null {
  // A draft may end in a sign or separator. A submitted answer must end in a digit.
  if (!isShortAnswerDraft(value) || !/[0-9]$/.test(value)) return null;
  return Number(value.replace(',', '.'));
}

export function answersMatch(question: ArenaQuestion, answer: string): boolean {
  if (question.type !== 'Short Answer') {
    return answer.trim().toLocaleLowerCase() === question.correct.trim().toLocaleLowerCase();
  }

  const expected = parseNumericAnswer(question.correct);
  return expected !== null && expected === parseNumericAnswer(answer);
}

export function validSubmittedAnswer(type: string, answer: string, timedOut = false) {
  return type !== 'Short Answer' || (timedOut && answer === '-') || parseNumericAnswer(answer) !== null;
}

export function isTrustedArenaExam(questions: ArenaQuestion[]): boolean {
  return questions.every(question =>
    question.type !== 'Short Answer' || parseNumericAnswer(question.correct) !== null
  );
}

export function calculateArenaScore(questions: ArenaQuestion[], answers: string[]): number {
  if (!questions.length || questions.length !== answers.length) return 0;
  const correctCount = questions.filter((question, index) => answersMatch(question, answers[index])).length;
  return Math.round((correctCount / questions.length) * 100);
}
