import { afterEach, expect, it, vi } from 'vitest';
import { communityRequest, deleteForumPost } from '@/lib/forum-client';
afterEach(() => vi.unstubAllGlobals());
it('retains safe HTTP status for retry classification without forwarding response details', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429, json: async () => ({ code: 'APP-RATE-LIMITED', error: 'Private response', values: { secret: 'Never forwarded' } }) }));
  await expect(communityRequest({ getIdToken: async () => 'token' }, '/api/account/jobs', undefined, 'GET')).rejects.toEqual({
    code: 'APP-RATE-LIMITED', status: 429, message: 'The community request could not be completed.', values: {},
  });
});
it('retains a safe server error code but never forwards its message or values', async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ code: 'AUTH-FORBIDDEN', error: 'secret', values: { token: 'private' } }) });
  vi.stubGlobal('fetch', fetchMock);
  await expect(deleteForumPost({ getIdToken: async () => 'token' }, 'post/id')).rejects.toEqual({ code: 'AUTH-FORBIDDEN', message: 'Could not delete post. Retry to resume deletion.', values: {} });
  expect(fetchMock).toHaveBeenCalledWith('/api/forum/post%2Fid', expect.objectContaining({ method: 'DELETE', signal: expect.any(AbortSignal), headers: expect.objectContaining({ Authorization: 'Bearer token' }) }));
});
it('falls back safely for non-JSON and untrusted codes', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ code: 'raw/private' }) }));
  await expect(deleteForumPost({ getIdToken: async () => 'token' }, 'post')).rejects.toMatchObject({ code: 'APP-REQUEST-FAILED' });
});

it.each(['token', 'headers', 'body'])('ends stalled %s without depending on fetch cancellation', async stage => {
  vi.useFakeTimers();
  try {
    const stall = () => new Promise<never>(() => {});
    vi.stubGlobal('fetch', stage === 'headers' ? stall : vi.fn().mockResolvedValue({ ok: true, json: stall }));
    const result = communityRequest({ getIdToken: stage === 'token' ? stall : async () => 'token' }, '/api/forum', {});
    const failed = expect(result).rejects.toMatchObject({ code: 'APP-UNAVAILABLE' });
    await vi.advanceTimersByTimeAsync(30_000);
    await failed;
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});
