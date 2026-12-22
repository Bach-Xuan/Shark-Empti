import { webcrypto } from 'node:crypto';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { Firestore } from 'firebase/firestore';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useForumReactions } from '@/hooks/use-forum-reactions';
import { forumReactionId, type ForumReactionTarget } from '@/lib/community-privacy';

type Snapshot = { metadata: { fromCache: boolean }; docs: Array<{ id: string; data: () => unknown }> };
type Source = { owner: string; ids: string[] };
type Listener = { source: Source; next: (snapshot: Snapshot) => void; fail: () => void; stop: ReturnType<typeof vi.fn> };
const mocks = vi.hoisted(() => ({ listeners: [] as Listener[] }));
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, root: string, uid: string, collection: string) => `${root}/${uid}/${collection}`,
  documentId: () => '__name__', where: (_field: unknown, _operator: unknown, ids: string[]) => ids,
  query: (owner: string, ids: string[]) => ({ owner, ids }),
  onSnapshot: (source: Source, options: unknown, next: Listener['next'], fail: Listener['fail']) => {
    expect(options).toEqual({ includeMetadataChanges: true });
    const stop = vi.fn(); mocks.listeners.push({ source, next, fail, stop }); return stop;
  },
}));
const db = {} as Firestore;
const target = { postId: 'post' };
const empty = (fromCache = false): Snapshot => ({ metadata: { fromCache }, docs: [] });
async function snapshot(value: ForumReactionTarget = target, extra: Record<string, unknown> = {}): Promise<Snapshot> {
  return { metadata: { fromCache: false }, docs: [{ id: await forumReactionId(value), data: () => ({ ...value, liked: true, privacyVersion: 1, ...extra }) }] };
}
beforeEach(() => { mocks.listeners = []; vi.stubGlobal('crypto', webcrypto); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('bounds 61 explicit targets to three subscriptions and waits for every server result', async () => {
  const targets = Array.from({ length: 61 }, (_, index) => ({ postId: 'post' + index }));
  const hook = renderHook(() => useForumReactions(db, 'owner', targets));
  await waitFor(() => expect(mocks.listeners).toHaveLength(3));
  expect(mocks.listeners.map(item => item.source.ids.length)).toEqual([30, 30, 1]);
  expect(mocks.listeners.every(item => item.source.owner === 'users/owner/forumReactions')).toBe(true);
  await act(async () => { mocks.listeners[0].next(await snapshot(targets[0])); mocks.listeners[1].next(empty()); });
  expect(hook.result.current.loading).toBe(true);
  act(() => mocks.listeners[2].next(empty()));
  expect(hook.result.current.loading).toBe(false); expect(hook.result.current.isLiked(targets[0])).toBe(true);
  act(() => mocks.listeners[0].next(empty()));
  expect(hook.result.current.isLiked(targets[0])).toBe(false);
  hook.unmount();
  expect(mocks.listeners).toHaveLength(3);
  expect(mocks.listeners.every(item => item.stop.mock.calls.length === 1)).toBe(true);
});

it('does not treat an empty cache as authoritative and handles metadata-only recovery', async () => {
  const hook = renderHook(() => useForumReactions(db, 'owner', [target]));
  await waitFor(() => expect(mocks.listeners).toHaveLength(1));
  act(() => mocks.listeners[0].next(empty(true)));
  expect(hook.result.current.loading).toBe(true);
  await act(async () => mocks.listeners[0].next(await snapshot()));
  expect(hook.result.current.loading).toBe(false); expect(hook.result.current.isLiked(target)).toBe(true);
  act(() => mocks.listeners[0].next(empty(true)));
  expect(hook.result.current.loading).toBe(true);
  act(() => mocks.listeners[0].next(empty()));
  expect(hook.result.current.loading).toBe(false); expect(hook.result.current.isLiked(target)).toBe(false);
});

it.each(['owner', 'target'] as const)('invalidates state and ignores late callbacks after a %s change', async change => {
  const hook = renderHook(({ uid, targets }) => useForumReactions(db, uid, targets), { initialProps: { uid: 'owner', targets: [target] } });
  await waitFor(() => expect(mocks.listeners).toHaveLength(1));
  const old = mocks.listeners[0], liked = await snapshot(); act(() => old.next(liked));
  expect(hook.result.current.isLiked(target)).toBe(true);
  hook.rerender({ uid: change === 'owner' ? 'other' : 'owner', targets: change === 'target' ? [{ postId: 'new' }] : [target] });
  expect(hook.result.current.isLiked(target)).toBe(false); expect(hook.result.current.loading).toBe(true);
  act(() => old.next(liked)); expect(hook.result.current.isLiked(target)).toBe(false);
  await waitFor(() => expect(mocks.listeners).toHaveLength(2));
  act(() => mocks.listeners[1].next(empty())); expect(hook.result.current.loading).toBe(false);
  expect(old.stop).toHaveBeenCalledOnce();
});

it('rejects a mismatched record, unsubscribes once, and supports an explicit fresh retry', async () => {
  const hook = renderHook(() => useForumReactions(db, 'owner', [target]));
  await waitFor(() => expect(mocks.listeners).toHaveLength(1));
  const old = mocks.listeners[0]; await act(async () => old.next(await snapshot(target, { postId: 'foreign' })));
  expect(hook.result.current.error).toBe(true); expect(old.stop).toHaveBeenCalledOnce();
  act(() => hook.result.current.retry()); expect(hook.result.current.loading).toBe(true);
  await waitFor(() => expect(mocks.listeners).toHaveLength(2));
  await act(async () => mocks.listeners[1].next(await snapshot()));
  expect(hook.result.current.error).toBe(false); expect(hook.result.current.isLiked(target)).toBe(true);
  act(() => old.fail()); expect(hook.result.current.error).toBe(false); expect(old.stop).toHaveBeenCalledOnce();
});

it('requires fresh confirmation after losing or replacing the database for the same owner and targets', async () => {
  const hook = renderHook(({ store }: { store: Firestore | null }) => useForumReactions(store, 'owner', [target]), {
    initialProps: { store: db as Firestore | null },
  });
  await waitFor(() => expect(mocks.listeners).toHaveLength(1));
  const old = mocks.listeners[0], liked = await snapshot();
  act(() => old.next(liked));
  expect(hook.result.current.isLiked(target)).toBe(true);
  hook.rerender({ store: null });
  expect(hook.result.current.error).toBe(true);
  expect(hook.result.current.isLiked(target)).toBe(false);
  hook.rerender({ store: db });
  expect(hook.result.current.loading).toBe(true);
  expect(hook.result.current.isLiked(target)).toBe(false);
  await waitFor(() => expect(mocks.listeners).toHaveLength(2));
  act(() => mocks.listeners[1].next(liked));
  hook.rerender({ store: {} as Firestore });
  act(() => old.next(liked));
  expect(hook.result.current.loading).toBe(true);
  expect(hook.result.current.isLiked(target)).toBe(false);
});

it('times out a hash that never finishes without leaking a later subscription', async () => {
  vi.useFakeTimers();
  let finish!: (value: ArrayBuffer) => void;
  vi.spyOn(webcrypto.subtle, 'digest').mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const hook = renderHook(() => useForumReactions(db, 'owner', [target]));
  await act(async () => vi.advanceTimersByTimeAsync(15_001)); expect(hook.result.current.error).toBe(true);
  await act(async () => finish(new ArrayBuffer(32))); expect(mocks.listeners).toHaveLength(0);
});

it('times out lost server confirmation after an established listener becomes cached', async () => {
  const hook = renderHook(() => useForumReactions(db, 'owner', [target]));
  await waitFor(() => expect(mocks.listeners).toHaveLength(1));
  act(() => mocks.listeners[0].next(empty())); vi.useFakeTimers();
  act(() => mocks.listeners[0].next(empty(true)));
  await act(async () => vi.advanceTimersByTimeAsync(15_001)); expect(hook.result.current.error).toBe(true);
  expect(mocks.listeners[0].stop).toHaveBeenCalledOnce();
});

it('does not subscribe for a guest or empty target list and reports missing configuration', () => {
  const hook = renderHook(({ uid, targets, store }) => useForumReactions(store, uid, targets), {
    initialProps: { uid: undefined as string | undefined, targets: [target], store: db as Firestore | null },
  });
  expect(hook.result.current.loading).toBe(false); expect(hook.result.current.error).toBe(false);
  hook.rerender({ uid: 'owner', targets: [], store: db }); expect(hook.result.current.loading).toBe(false);
  hook.rerender({ uid: 'owner', targets: [target], store: null }); expect(hook.result.current.error).toBe(true);
  expect(mocks.listeners).toHaveLength(0);
});

it('retains all three live listeners, hashes and liked state when 61 targets reorder or repeat', async () => {
  const targets: ForumReactionTarget[] = Array.from({ length: 60 }, (_, n) => ({ postId: 'p' + n }));
  const comment = { postId: 'p0', commentId: 'c1' };
  targets.push(comment);
  const liked = await snapshot(comment);
  const digest = vi.spyOn(webcrypto.subtle, 'digest');
  const hook = renderHook(({ targets }) => useForumReactions(db, 'owner', targets), { initialProps: { targets: [...targets, comment] } });
  await waitFor(() => expect(mocks.listeners).toHaveLength(3));
  const live = mocks.listeners.find(listener => listener.source.ids.includes(liked.docs[0].id))!;
  act(() => mocks.listeners.forEach(listener => listener.next(listener === live ? liked : empty())));
  for (let offset = 1; offset <= 10; offset++) {
    hook.rerender({ targets: [...targets.slice(offset), ...targets.slice(0, offset), comment] });
    expect(hook.result.current.loading).toBe(false);
    expect(hook.result.current.isLiked(comment)).toBe(true);
  }
  expect(digest).toHaveBeenCalledTimes(61);
  expect(mocks.listeners).toHaveLength(3);
  expect(mocks.listeners.every(listener => !listener.stop.mock.calls.length)).toBe(true);
  act(() => live.next(empty()));
  expect(hook.result.current.isLiked(comment)).toBe(false);
});

it('reuses complete groups as ten pages arrive and discards stale listeners when shrinking', async () => {
  const targets = Array.from({ length: 500 }, (_, n) => ({ postId: 'post' + n }));
  const digest = vi.spyOn(webcrypto.subtle, 'digest');
  const hook = renderHook(({ count }) => useForumReactions(db, 'owner', targets.slice(0, count)), { initialProps: { count: 0 } });
  for (let count = 50; count <= 500; count += 50) {
    const previous = mocks.listeners.length;
    hook.rerender({ count });
    const needed = Math.ceil(count / 30);
    await waitFor(() => expect(mocks.listeners).toHaveLength(previous + needed - Math.floor((count - 50) / 30)));
    act(() => mocks.listeners.slice(previous).forEach(listener => listener.next(empty())));
    const active = mocks.listeners.filter(listener => !listener.stop.mock.calls.length);
    expect(active).toHaveLength(needed);
    expect(new Set(active.flatMap(listener => listener.source.ids)).size).toBe(count);
    expect(hook.result.current.loading).toBe(false);
  }
  expect(mocks.listeners).toHaveLength(23);
  expect(digest).toHaveBeenCalledTimes(500);
  const stale = mocks.listeners.at(-1)!;
  hook.rerender({ count: 0 });
  act(() => stale.fail());
  expect(mocks.listeners.every(listener => listener.stop.mock.calls.length === 1)).toBe(true);
  expect(hook.result.current.error).toBe(false);
});
