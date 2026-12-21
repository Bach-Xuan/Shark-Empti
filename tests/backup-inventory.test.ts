// @vitest-environment node
import { expect, it, vi } from 'vitest';
import type { JobRecord } from '@/lib/jobs/types';
import { backupStep, backupInventory } from '@/lib/jobs/backup';
import { inventoryPage } from '@/lib/jobs/inventory';
vi.mock('server-only', () => ({}));
vi.mock('@/lib/jobs/inventory', () => ({ inventoryPage: vi.fn() }));

it('packs small pages while resuming the parent only after its children', async () => {
  const page = vi.mocked(inventoryPage);
  page.mockResolvedValueOnce({ paths: ['users/a'], after: 'next' });
  const first = await backupInventory({ phase: 1, collections: ['old', 'users'], collectionIndex: 1, after: 'previous' });
  expect(page).toHaveBeenCalledWith('users', 'previous', 100);
  expect(first.resumes).toEqual([{ path: 'users', token: 'next' }]);
  const remaining = { phase: 1, resumes: first.resumes, collections: ['users/a/notes', ...first.collections] };
  const pending = await backupInventory({ ...remaining, pending: ['users/a'] });
  expect(pending.paths).toEqual(['users/a']);
  expect(page).toHaveBeenCalledTimes(1);
  page.mockResolvedValueOnce({ paths: ['users/a/notes/main'], after: undefined })
    .mockResolvedValueOnce({ paths: ['users/b'], after: undefined });
  const next = await backupInventory(remaining);
  expect(page).toHaveBeenNthCalledWith(2, 'users/a/notes', undefined, 100);
  expect(page).toHaveBeenNthCalledWith(3, 'users', 'next', 99);
  expect(next).toEqual({ paths: ['users/a/notes/main', 'users/b'], collections: [], resumes: [] });
});

it('limits a checkpoint to twelve page reads even for empty collections', async () => {
  vi.mocked(inventoryPage).mockResolvedValue({ paths: [], after: undefined });
  const collections = Array.from({ length: 15 }, (_, i) => 'users/' + i + '/notes');
  expect((await backupInventory({ phase: 1, collections })).collections).toEqual(collections.slice(12));
});

const fixtures = vi.hoisted(() => ({ getAll: vi.fn(), put: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => ({
  collection: () => ({ doc: () => ({ get: async () => ({
    get: (key: 'active' | 'jobId' | 'expiresAtMs') => ({ active: true, jobId: 'test', expiresAtMs: Date.now() + 300000 })[key],
  }) }) }),
  doc: (path: string) => path, getAll: fixtures.getAll,
}) }));
vi.mock('@/lib/jobs/storage', () => ({ PrivateJobStorage: class { put = fixtures.put; } }));

it('bounds read amplification without losing or duplicating records on large pending pages', async () => {
  const paths = Array.from({ length: 100 }, (_, i) => 'records/' + i);
  const blob = 'x'.repeat(700000);
  const saved: string[] = [];
  let reads = 0;
  fixtures.getAll.mockImplementation(async (...batch: string[]) => {
    reads += batch.length;
    return batch.map(path => ({ exists: true, ref: { path, listCollections: async () => [] }, data: () => ({ blob }) }));
  });
  fixtures.put.mockImplementation(async (_name: string, bytes: Buffer) => {
    for (const item of JSON.parse(bytes.toString()).documents) saved.push(item.path);
  });
  const job = { cursor: { phase: 1, collections: [], pending: paths } } as unknown as JobRecord;
  for (let i = 0; i < 100 && job.cursor.phase === 1; i++) job.cursor = (await backupStep('test', job)).cursor;
  expect(job.cursor.phase).toBe(2);
  expect(saved).toEqual(paths);
  expect(reads).toBe(108);
}, 20000);
