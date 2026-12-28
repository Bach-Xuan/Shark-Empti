// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { runJob } from '@/lib/jobs/worker';

vi.mock('server-only', () => ({}));
const job = vi.hoisted(() => ({ claim: vi.fn(), finish: vi.fn(), step: vi.fn(), enqueue: vi.fn() }));
vi.mock('@/lib/jobs/store', () => ({ claimJob: job.claim, finishStep: job.finish }));
vi.mock('@/lib/jobs/account-worker', () => ({ deletionStep: job.step }));
vi.mock('@/lib/jobs/queue', () => ({ enqueueJob: job.enqueue }));
beforeEach(() => {
  vi.useFakeTimers();
  let phase = 0;
  job.claim.mockImplementation(() => ({ kind: 'deletion', cursor: { phase } }));
  job.step.mockImplementation(() => ({ cursor: { phase: ++phase }, processed: 0, complete: phase === 26 }));
});
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });

it('reclaims and checkpoints each empty phase, schedules once and stops on completion', async () => {
  await runJob('id');
  expect(job.finish).toHaveBeenCalledTimes(20);
  await runJob('id');
  expect(job.claim).toHaveBeenCalledTimes(26);
  expect(job.finish).toHaveBeenCalledTimes(26);
  expect(job.enqueue).toHaveBeenCalledOnce();
  expect(job.finish.mock.invocationCallOrder[0]).toBeLessThan(job.claim.mock.invocationCallOrder[1]);
});

it('keeps the small batch after a populated page and yields early for slow steps', async () => {
  job.step.mockReturnValueOnce({ cursor: { phase: 0 }, processed: 10 });
  await runJob('id');
  expect(job.finish).toHaveBeenCalledTimes(2);
  job.step.mockImplementationOnce(() => {
    vi.advanceTimersByTime(11_000);
    return { cursor: { phase: 3 }, processed: 0 };
  });
  await runJob('id');
  expect(job.finish).toHaveBeenCalledTimes(3);
  expect(job.enqueue).toHaveBeenCalledTimes(2);
});

it('stops immediately when another worker wins the next lease', async () => {
  job.claim.mockReturnValueOnce({ kind: 'deletion', cursor: { phase: 0 } }).mockReturnValueOnce(null);
  await runJob('id');
  expect(job.finish).toHaveBeenCalledOnce();
  expect(job.enqueue).not.toHaveBeenCalled();
});

it('continues after scanning only the active job, never after a mixed inventory page', async () => {
  const scan = { scannedRecords: 1, mutatedRecords: 0, selfOnly: true };
  job.step.mockReturnValueOnce({ cursor: { phase: 1 }, processed: 1, inventory: scan });
  await runJob('id');
  expect(job.finish).toHaveBeenCalledTimes(20);
  job.step.mockReturnValueOnce({ cursor: { phase: 21 }, processed: 2, inventory: { ...scan, scannedRecords: 2, selfOnly: false } });
  await runJob('id');
  expect(job.finish).toHaveBeenCalledTimes(22);
});
