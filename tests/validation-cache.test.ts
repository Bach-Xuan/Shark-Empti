// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { createValidationCache } from '@/ai/validation-cache';
import { buildAiRequest } from '@/ai/operation-registry';
import { recordAiEvent } from '@/ai/telemetry';

vi.mock('server-only', () => ({}));
const built = buildAiRequest('academic-validation', { topic: 'Algebra', language: 'vi', grade: '9' });
const valid = { ok: true as const, data: { isValid: true, reason: '' } };
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('keys validated positives by owner, policy prompt and complete input and expires without sliding', async () => {
  vi.useFakeTimers();
  const validate = createValidationCache(2);
  const reuse = vi.fn(), dispatch = vi.fn(async () => valid);
  const ask = (uid: string, request = built) => validate(uid, request, new AbortController().signal, dispatch, reuse);
  await ask('a');
  await ask('b');
  vi.advanceTimersByTime(20 * 60_000);
  expect(await ask('a')).toEqual(valid);
  expect(dispatch).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(10 * 60_000);
  await ask('a');
  expect(dispatch).toHaveBeenCalledTimes(3);
  await ask('a', { ...built, system: 'revised' });
  await ask('b');
  expect(dispatch).toHaveBeenCalledTimes(5);
  await ask('a', { ...built, prompt: 'revised' });
  expect(dispatch).toHaveBeenCalledTimes(6);
});

it('joins only simultaneous equivalent validations and detaches each caller independently', async () => {
  const validate = createValidationCache();
  const reuse = vi.fn();
  let finish!: (result: typeof valid) => void;
  const dispatch = vi.fn((_signal: AbortSignal) => new Promise<typeof valid>(resolve => { finish = resolve; }));
  const first = new AbortController(), second = new AbortController();
  const leader = validate('owner', built, first.signal, dispatch, reuse);
  const follower = validate('owner', built, second.signal, dispatch, reuse);
  first.abort();
  expect(await leader).toMatchObject({ ok: false });
  expect(dispatch.mock.calls[0][0].aborted).toBe(false);
  finish(valid);
  expect(await follower).toEqual(valid);
  expect(reuse).toHaveBeenCalledWith('validation_join');
  expect(dispatch).toHaveBeenCalledOnce();
  const last = validate('other', built, second.signal, dispatch, reuse);
  second.abort();
  expect(await last).toMatchObject({ ok: false });
  expect(dispatch.mock.calls[1][0].aborted).toBe(true);
  finish(valid);
});

it('does not retain rejected topics, provider failures or free text', async () => {
  const validate = createValidationCache();
  const dispatch = vi.fn().mockResolvedValueOnce({ ok: false, failure: { kind: 'timeout' } })
    .mockResolvedValueOnce({ ok: true, data: { isValid: false } })
    .mockResolvedValueOnce({ ok: true, data: { isValid: true, reason: 'private' } })
    .mockResolvedValue(valid);
  for (let i = 0; i < 5; i++) await validate('owner', built, new AbortController().signal, dispatch, vi.fn());
  expect(dispatch).toHaveBeenCalledTimes(4);
});

it('allows only numeric usage fields and no private response data into operational events', () => {
  const log = vi.spyOn(console, 'info').mockImplementation(() => {});
  recordAiEvent({ generationId: 'private', operation: 'generate-practice', stage: 'provider_usage',
    usage: { prompt_tokens: 1200, completion_tokens: -1, cost: 0.08, secret: 'private',
      prompt_tokens_details: { cached_tokens: 1024, cache_write_tokens: 0, text: 'private' } } });
  expect(JSON.parse(log.mock.calls[0][0]).usage).toEqual({ promptTokens: 1200, cost: 0.08, cachedTokens: 1024, cacheWriteTokens: 0 });
  expect(log.mock.calls[0][0]).not.toContain('private');
});
