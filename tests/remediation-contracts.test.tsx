import { act, cleanup, render, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import katex from 'katex';
import { LatexText } from '@/components/latex-text';
import { useMutation } from '@/hooks/use-mutation';
import { numericQuizConfigSchema, QUIZ_LIMITS } from '@/lib/quiz-config';
import { arenaConfigSchema } from '@/lib/public-firestore-schema';
import { readHistoryItem } from '@/lib/history-schema';
import { answersMatch } from '@/lib/arena-scoring';
import { receiptExpiry, RECEIPT_RETENTION_MS } from '@/lib/receipt-retention';
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('does not render unchanged math on timer ticks and invalidates changed text', async () => {
 const renderMath = vi.spyOn(katex, 'renderToString');
 const view = render(<LatexText text="Value $x^2$" />);
 for (let tick = 0; tick < 10; tick++) view.rerender(<LatexText text="Value $x^2$" />);
 await waitFor(() => expect(renderMath).toHaveBeenCalledTimes(1), { timeout: 5000 });
 view.rerender(<LatexText text="Giá trị $$x^3$$" />);
 await waitFor(() => expect(renderMath).toHaveBeenCalledTimes(2));
 expect(renderMath.mock.calls[1][1]).toMatchObject({ displayMode: true, throwOnError: false });
});
it('awaits durable completion, excludes duplicate requests and recovers rejection', async () => {
 const operation = vi.fn(), report = vi.fn();
 let reject!: (cause: unknown) => void;
 operation.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
 const { result } = renderHook(useMutation);
 let pending!: ReturnType<typeof result.current.run>;
 act(() => { pending = result.current.run(operation, report); });
 expect(result.current.pending).toBe(true);
 expect(await result.current.run(operation, report)).toEqual({ ok: false });
 expect(operation).toHaveBeenCalledTimes(1);
 await act(async () => { reject({ code: 'unavailable' }); await pending; });
 expect(report).toHaveBeenCalledWith({ code: 'unavailable' });
 operation.mockResolvedValueOnce(undefined);
 await act(async () => expect(await result.current.run(operation, report)).toEqual({ ok: true }));
 expect(result.current.pending).toBe(false);
});
it('accepts bounded numeric drafts and rejects partial or out-of-range numbers', () => {
 expect(numericQuizConfigSchema.parse({ numQuestions: '50', timeLimit: '' })).toEqual({ numQuestions: 50, timeLimit: undefined });
 for (const count of ['0','51','2x','1.5', -1, Infinity]) expect(numericQuizConfigSchema.safeParse({ numQuestions: count }).success).toBe(false);
});

it('shares the established duration range across Quiz runtime and persisted Arena configuration', () => {
 const config = { topic: 'Addition', subject: 'math', grade: 'none', numQuestions: '1', type: 'Mixed', difficulty: 'Mixed' };
 for (const timeLimit of ['', '1', '180', '181', String(QUIZ_LIMITS.minutes)]) {
  expect(numericQuizConfigSchema.safeParse({ ...config, timeLimit }).success).toBe(true);
  expect(arenaConfigSchema.safeParse({ ...config, timeLimit }).success).toBe(true);
 }
 for (const timeLimit of ['0', '1.5', '1000', 'abc']) {
  expect(numericQuizConfigSchema.safeParse({ ...config, timeLimit }).success).toBe(false);
  expect(arenaConfigSchema.safeParse({ ...config, timeLimit }).success).toBe(false);
 }
});
it('identifies legacy history while retaining absent and invalid optional analysis', () => {
 const base = { date: '2026-09-13T00:00:00.000Z', config: { topic: 'x' }, quizResults: [] };
 for (const analysis of [undefined, { broken: true }]) expect(readHistoryItem('id', { ...base, analysis })).toMatchObject({ schemaVersion: 1, analysis: undefined });
 expect(readHistoryItem('id', { ...base, schemaVersion: 2 })?.schemaVersion).toBe(2);
 expect(readHistoryItem('id', { ...base, schemaVersion: 99 })).toBeNull();
});
it('enforces the four-character boundary without truncation or decimal tolerance', () => {
 const q = (correct: string) => ({ question: '', type: 'Short Answer', correct });
 expect(answersMatch(q('0'), '0.000001')).toBe(false);
 expect(answersMatch(q('0'), '0')).toBe(true);
 for (const value of ['-0', '00', '0.0', '0,00']) expect(answersMatch(q('0'), value)).toBe(false);
 expect(answersMatch(q('9999'), '99999')).toBe(false);
 expect(answersMatch(q('-999'), '-999')).toBe(true);
 expect(answersMatch(q('-1000'), '-1000')).toBe(false);
});
it('retains receipts beyond the supported retry window with explicit timestamp expiry', () => {
 const created = new Date('2026-09-13T00:00:00Z');
 expect(receiptExpiry(created).getTime() - created.getTime()).toBe(RECEIPT_RETENTION_MS);
 expect(created.toISOString()).toBe('2026-09-13T00:00:00.000Z');
});

it('reuses repeated math only within this render and distinguishes block math', async () => {
  const renderMath = vi.spyOn(katex, 'renderToString');
  const view = render(<LatexText text="Plain content" />);
  expect(renderMath).not.toHaveBeenCalled();
  view.rerender(<LatexText text="$x$ and $x$ and $$x$$" />);
  await waitFor(() => expect(renderMath).toHaveBeenCalledTimes(2), { timeout: 5000 });
  expect(view.container.querySelectorAll('.katex')).toHaveLength(3);
  expect(view.container.querySelectorAll('.katex-display')).toHaveLength(1);
  expect(renderMath.mock.calls.every(([, options]) => options?.trust === false)).toBe(true);
  view.unmount();
  render(<LatexText text="$x$" />);
  await waitFor(() => expect(renderMath).toHaveBeenCalledTimes(3));
});
