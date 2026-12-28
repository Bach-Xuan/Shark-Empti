import type { User } from 'firebase/auth';
import { afterEach, expect, it, vi } from 'vitest';
import { watchLearnerSession } from '@/firebase/profile-bootstrap';
import { SESSION_RENEW_MS, SESSION_ACCESS_MS } from '@/lib/session-access';
import { communityRequest } from '@/lib/forum-client';

vi.mock('@/lib/forum-client', () => ({ communityRequest: vi.fn() }));
const request = vi.mocked(communityRequest);
const user = { uid: 'learner' } as User;
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });

it('retries a transient renewal and stops after a rejected session', async () => {
  vi.useFakeTimers();
  const ready = vi.fn(), failed = vi.fn();
  request.mockResolvedValueOnce({ ok: true }).mockRejectedValueOnce({ status: 503 })
    .mockResolvedValueOnce({ ok: true }).mockRejectedValueOnce({ status: 401 });
  const stop = watchLearnerSession(user, ready, failed);
  try {
    await vi.advanceTimersByTimeAsync(SESSION_RENEW_MS);
    expect(ready).toHaveBeenCalledOnce();
    expect(failed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(ready).toHaveBeenCalledTimes(2);
    expect(request.mock.calls.map(call => call[2])).toEqual([{ action: 'bootstrap' }, { action: 'renew' }, { action: 'renew' }]);
    await vi.advanceTimersByTimeAsync(SESSION_ACCESS_MS * 2);
    expect(failed).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledTimes(4);
  } finally { stop(); }
});

it('aborts a pending grant and ignores late completion after sign-out', async () => {
  vi.useFakeTimers();
  request.mockResolvedValue({ ok: true });
  const ready = vi.fn(), failed = vi.fn();
  const stop = watchLearnerSession(user, ready, failed);
  stop();
  expect(request.mock.calls[0][4]?.aborted).toBe(true);
  await vi.advanceTimersByTimeAsync(SESSION_ACCESS_MS);
  expect(ready).not.toHaveBeenCalled();
  expect(failed).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledOnce();
});

it('requests listener recovery when a sleeping tab wakes after grant expiry', async () => {
  vi.useFakeTimers();
  request.mockResolvedValue({ ok: true });
  const ready = vi.fn(), failed = vi.fn();
  const stop = watchLearnerSession(user, ready, failed);
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(ready).toHaveBeenLastCalledWith(false);
    vi.setSystemTime(Date.now() + SESSION_ACCESS_MS + 1);
    window.dispatchEvent(new Event('online'));
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(ready).toHaveBeenLastCalledWith(true);
    expect(request).toHaveBeenCalledTimes(2);
    expect(failed).not.toHaveBeenCalled();
  } finally { stop(); }
});
