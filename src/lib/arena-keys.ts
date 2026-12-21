import 'server-only';
import { z } from 'zod';
import { arenaQuestionSchema } from './public-firestore-schema';
import { ApiError } from './server-api';
import { arenaFingerprint } from './arena-session';
import { isTrustedArenaExam, normalizeStoredKey } from './arena-scoring';

// Preserve the original spelling for sessions opened before the zero rule changed.
const storedQuestion = z.looseObject({ type: z.string(), correct: z.string() })
  .transform((row, ctx) => {
    const parsed = arenaQuestionSchema.safeParse(normalizeStoredKey(row));
    if (!parsed.success) {
      ctx.addIssue({ code: 'custom', message: 'Invalid stored question.' });
      return z.NEVER;
    }
    return { question: parsed.data, original: { ...parsed.data, correct: row.correct } };
  });
const keySchema = z.object({ schemaVersion: z.literal(2), authorId: z.string(), questions: z.array(storedQuestion).min(1).max(50) });
export function readArenaKey(value: unknown, authorId: string, count: number) {
  const parsed = keySchema.safeParse(value);
  if (!parsed.success || parsed.data.authorId !== authorId || parsed.data.questions.length !== count) throw new ApiError('ARENA-LEGACY-EXAM', 409, 'This exam needs a secure migration before it can be attempted.');
  const questions = parsed.data.questions.map(row => row.question);
  if (!isTrustedArenaExam(questions)) throw new ApiError('ARENA-LEGACY-EXAM', 409, 'Invalid stored key.');
  return { questions, examFingerprint: arenaFingerprint(parsed.data.questions.map(row => row.original)) };
}
export const publicPrompts = (questions: ReturnType<typeof readArenaKey>['questions']) => questions.map(({ correct: _correct, explanation: _explanation, ...prompt }) => prompt);
