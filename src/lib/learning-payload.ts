import type { PersonalizedQuizFeedbackInput } from '@/ai/flows/personalized-quiz-feedback-flow';
import { AI_IO_LIMITS } from '@/ai/config/limits';
import { LEARNING_LIMITS } from './data-limits';
import { isTimeout } from './mistakes';

const encoder = new TextEncoder();
export const jsonBytes = (value: unknown) => encoder.encode(JSON.stringify(value)).byteLength;

// Keep every verdict and its position. Drop explanations before abbreviating evidence.
export function feedbackInput({ originalTopic, quizResults }: PersonalizedQuizFeedbackInput) {
  const compact = quizResults.map(item => {
    const { question, correct, userAnswer, isCorrect, timeTakenSeconds, explanation, type, difficulty } = item;
    return { question, correct, userAnswer, isCorrect, timeTakenSeconds, explanation, type, difficulty, timedOut: isTimeout(item) };
  });
  const fits = (rows: typeof compact) => jsonBytes({ originalTopic, quizResults: rows }) <= AI_IO_LIMITS.feedbackInputBytes;
  // UTF-8 JSON cannot be shorter than its unescaped string fields.
  const minimum = compact.reduce((n, row) => n + row.question.length + row.correct.length + row.userAnswer.length, 0);
  const fullMinimum = compact.reduce((n, row) => n + row.explanation.length, minimum);
  if (fullMinimum <= AI_IO_LIMITS.feedbackInputBytes && fits(compact)) return { originalTopic, quizResults: compact };
  const stripped = compact.map(item => ({ ...item, explanation: '' }));
  if (minimum <= AI_IO_LIMITS.feedbackInputBytes && fits(stripped)) return { originalTopic, quizResults: stripped };
  for (let length = 512; length >= 16; length /= 2) {
    const clip = (text: string) => {
      if (text.length <= length) return text;
      let end = 0;
      for (let i = 0; i < length && end < text.length; i++) end += text.codePointAt(end)! > 0xffff ? 2 : 1;
      return text.slice(0, end);
    };
    const rows = stripped.map(item => {
      const question = clip(item.question), correct = clip(item.correct), userAnswer = clip(item.userAnswer);
      return { ...item, question, correct, userAnswer,
        abbreviated: question !== item.question || correct !== item.correct || userAnswer !== item.userAnswer };
    });
    if (fits(rows)) return { originalTopic, quizResults: rows };
  }
  throw new RangeError('Feedback metadata exceeds the input limit.');
}

type Question = { type: string; correct: string; options?: string[] };
// Reserve the longest possible submitted option, per-answer metadata and the enclosing record.
export function fitsLearningRecord(questions: Question[], metadataBytes = 0) {
  const answers = questions.reduce((size, question) => size + 256 +
    Math.max(6, ...(question.options ?? []).map(jsonBytes)), 0);
  return jsonBytes(questions) + answers + metadataBytes + 4096 <= LEARNING_LIMITS.recordBytes;
}
