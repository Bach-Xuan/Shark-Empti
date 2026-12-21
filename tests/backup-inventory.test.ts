// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { backupInventory } from '@/lib/jobs/backup';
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
