import { afterEach, expect, it, vi } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import { runAdmissionTransaction } from '@/lib/admission-transaction';

vi.mock('server-only', () => ({}));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

it('preserves terminal SDK errors and measures retries only when enabled', async () => {
  const log = vi.spyOn(console, 'info').mockImplementation(() => {});
  const error = Object.assign(new Error('private payload'), { code: 10 });
  const db = { runTransaction: async (run: () => Promise<void>) => {
    await run();
    await run();
    throw error;
  } } as unknown as Firestore;
  for (const enabled of ['false', 'true']) {
    vi.stubEnv('ADMISSION_METRICS_ENABLED', enabled);
    await expect(runAdmissionTransaction(db, 'ai-claim', async () => {})).rejects.toBe(error);
    expect(log).toHaveBeenCalledTimes(enabled === 'true' ? 1 : 0);
  }
  expect(JSON.parse(log.mock.calls[0][0])).toEqual({ event: 'admission-transaction', scope: 'ai-claim',
    attempts: 2, retries: 1, outcome: 'aborted', durationMs: expect.any(Number) });
});
