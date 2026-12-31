import { PageControls } from '@/components/page-controls';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Query } from 'firebase/firestore';
import { usePagedCollection, PAGE_SIZE } from '@/hooks/use-paged-collection';
import { readForumPost } from '@/lib/public-firestore-schema';
const mocks = vi.hoisted(() => ({ callbacks: [] as Array<(snapshot: unknown) => void>, errors: [] as Array<(error: unknown) => void>, get: vi.fn(), unsubscribe: vi.fn(), limit: vi.fn(), report: vi.fn() }));
vi.mock('@/firebase/error-emitter', () => ({ errorEmitter: { emit: mocks.report } }));
vi.mock('firebase/firestore', () => ({ query: (...args: unknown[]) => args, limit: mocks.limit, startAfter: (cursor: unknown) => cursor, getDocs: mocks.get,
 onSnapshot: (_: unknown, options: unknown, callback: (snapshot: unknown) => void, error: (cause: unknown) => void) => { expect(options).toEqual({ includeMetadataChanges: true }); mocks.callbacks.push(callback); mocks.errors.push(error); return mocks.unsubscribe; } }));
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); mocks.callbacks = []; mocks.errors = []; });
const page = (start: number, count: number) => ({ size: count, docs: Array.from({ length: count }, (_, i) => ({ id: String(start + i), data: () => ({ value: start + i }) })) });
const source = {} as Query;
it('bounds reads to one page and appends a cursor page only on demand', async () => {
 const { result } = renderHook(() => usePagedCollection(source, (id) => id));
 act(() => mocks.callbacks[0](page(0, PAGE_SIZE)));
 expect(result.current.items).toHaveLength(50);
 expect(mocks.limit).toHaveBeenCalledWith(50);
 expect(mocks.get).not.toHaveBeenCalled();
 mocks.get.mockResolvedValue(page(50, 12));
 await act(async () => result.current.loadMore());
 expect(result.current.items).toHaveLength(62);
 expect(new Set(result.current.items).size).toBe(62);
 expect(result.current.hasMore).toBe(false);
 act(() => mocks.callbacks[0](page(100, 50)));
 expect(result.current.items[0]).toBe('100');
 expect(result.current.items).toHaveLength(50);
});
it('discards late pages and subscriptions after account/query changes', async () => {
 let resolve!: (snapshot: unknown) => void;
 const second = {} as Query;
 const { result, rerender } = renderHook(({ source }) => usePagedCollection(source, id => id), { initialProps: { source } });
 const firstCallback = mocks.callbacks[0];
 act(() => firstCallback(page(0, 50)));
 mocks.get.mockReturnValue(new Promise(done => { resolve = done; }));
 let request!: Promise<void>;
 act(() => { request = result.current.loadMore(); });
 rerender({ source: second });
 await act(async () => { resolve(page(50, 50)); await request; firstCallback(page(0, 50)); });
 expect(result.current.items).toEqual([]);
 expect(mocks.unsubscribe).toHaveBeenCalled();
});

it('deduplicates records that move across an older cursor boundary', async () => {
 const { result } = renderHook(() => usePagedCollection(source, id => id));
 act(() => mocks.callbacks[0](page(0, 50)));
 mocks.get.mockResolvedValue(page(45, 10));
 await act(async () => result.current.loadMore());
 expect(result.current.items).toHaveLength(55);
 expect(new Set(result.current.items).size).toBe(55);
});

it('keeps valid items in a mixed feed and reports corrupt records without rendering them', () => {
 const { result } = renderHook(() => usePagedCollection(source, readForumPost));
 act(() => mocks.callbacks[0]({ size: 3, docs: [
  { id: 'good', data: () => ({ authorId: 'owner', title: 'Title', content: 'Content', subject: 'math' }) },
  { id: 'bad', data: () => ({ title: [] }) },
  { id: 'throws', data: () => { throw Error('broken document'); } },
 ] }));
 expect(result.current.items.map(item => item.id)).toEqual(['good']);
 expect(result.current.loading).toBe(false);
 expect(mocks.report).toHaveBeenCalledTimes(2);
 expect(result.current.invalidRecords).toBe(2);
});

it('distinguishes listener failure from empty data and resubscribes with an explicit retry', () => {
 const { result } = renderHook(() => usePagedCollection(source, id => id));
 act(() => mocks.callbacks[0](page(0, 1)));
 act(() => mocks.errors[0]({ code: 'unavailable' }));
 expect(result.current.items).toEqual([]);
 expect(result.current.error?.code).toBe('FIRESTORE-UNAVAILABLE');
 act(() => mocks.callbacks[0](page(5, 1)));
 expect(result.current.items).toEqual([]);
 expect(result.current.error?.code).toBe('FIRESTORE-UNAVAILABLE');
 act(() => result.current.retry());
 expect(mocks.unsubscribe).toHaveBeenCalled();
 act(() => mocks.callbacks[1](page(1, 1)));
 expect(result.current.error).toBeNull();
 expect(result.current.items).toEqual(['1']);
});

it('offers retry when the first subscription never settles and rejects its late callback after retry', () => {
 vi.useFakeTimers();
 const { result } = renderHook(() => usePagedCollection(source, id => id));
 act(() => vi.advanceTimersByTime(20_000));
 expect(result.current.loading).toBe(false);
 expect(result.current.error?.code).toBe('FIRESTORE-TIMEOUT');
 const previous = mocks.callbacks[0];
 act(() => result.current.retry());
 expect(result.current.loading).toBe(true);
 act(() => previous(page(90, 1)));
 expect(result.current.items).toEqual([]);
 act(() => mocks.callbacks[1](page(0, 1)));
 expect(result.current.error).toBeNull();
 expect(result.current.items).toEqual(['0']);
});

it('ends an unresponsive continuation with a recoverable error rather than an empty success', async () => {
 vi.useFakeTimers();
 const { result } = renderHook(() => usePagedCollection(source, id => id));
 act(() => mocks.callbacks[0](page(0, PAGE_SIZE)));
 mocks.get.mockReturnValue(new Promise(() => undefined));
 let pending!: Promise<void>;
 act(() => { pending = result.current.loadMore(); });
 await act(async () => { vi.advanceTimersByTime(20_000); await pending; });
 expect(result.current.loading).toBe(false);
 expect(result.current.pageError?.code).toBe('FIRESTORE-TIMEOUT');
 expect(result.current.error).toBeNull();
 expect(result.current.items).toHaveLength(50);
 expect(result.current.hasMore).toBe(true);
 mocks.get.mockResolvedValueOnce(page(50, 1));
 await act(() => result.current.loadMore());
 expect(result.current.items).toHaveLength(51);
 expect(result.current.pageError).toBeNull();
 expect(mocks.callbacks).toHaveLength(1);
});

function ordered(value: number, likesCount = 1, nanos = 0) {
 const head = page(0, PAGE_SIZE);
 return { ...head, docs: head.docs.map((doc, index) => ({
  ...doc, data: index === 0 ? () => ({ value }) : doc.data,
  get: (field: string) => field === 'likesCount' ? likesCount : { seconds: index, nanoseconds: nanos },
 })) };
}

it('refreshes head content and validation counts without losing a loaded tail or its end state', async () => {
 const { result } = renderHook(() => usePagedCollection(source, (_, data) => data.value < 0 ? null : data.value, 'createdAt'));
 act(() => mocks.callbacks[0](ordered(0)));
 mocks.get.mockResolvedValueOnce(page(50, 2));
 await act(() => result.current.loadMore());
 act(() => mocks.callbacks[0](ordered(-1, 2)));
 expect(result.current.invalidRecords).toBe(1);
 expect(result.current.items).toHaveLength(51);
 act(() => mocks.callbacks[0](ordered(222, 3)));
 expect(result.current.items[0]).toBe(222);
 expect(result.current.items.slice(-2)).toEqual([50, 51]);
 expect(result.current.invalidRecords).toBe(0);
 expect(result.current.hasMore).toBe(false);
 act(() => mocks.callbacks[0](ordered(222, 3, 1)));
 expect(result.current.items).toHaveLength(50);
 expect(result.current.hasMore).toBe(true);
});

it('preserves an in-flight page for edits but invalidates it on popularity changes even with identical IDs', async () => {
 const { result } = renderHook(() => usePagedCollection(source, (_, data) => data.value, 'mostLiked'));
 act(() => mocks.callbacks[0](ordered(0)));
 let resolve!: (value: unknown) => void;
 mocks.get.mockReturnValueOnce(new Promise(done => { resolve = done; }));
 let pending!: Promise<void>;
 act(() => { pending = result.current.loadMore(); });
 act(() => mocks.callbacks[0](ordered(70)));
 await act(async () => { resolve(page(50, 50)); await pending; });
 expect(result.current.items).toHaveLength(100);
 mocks.get.mockReturnValueOnce(new Promise(done => { resolve = done; }));
 act(() => { pending = result.current.loadMore(); });
 act(() => mocks.callbacks[0](ordered(70, 2)));
 await act(async () => { resolve(page(100, 2)); await pending; });
 expect(result.current.items).toHaveLength(50);
 expect(result.current.loading).toBe(false);
});

it('invalidates the tail for changed membership or unsafe ordering values', async () => {
 const { result } = renderHook(() => usePagedCollection(source, id => id, 'createdAt'));
 const head = ordered(0);
 act(() => mocks.callbacks[0](head));
 mocks.get.mockResolvedValueOnce(page(50, 1));
 await act(() => result.current.loadMore());
 head.docs[0].id = 'replacement';
 act(() => mocks.callbacks[0](head));
 expect(result.current.items).toHaveLength(50);
 expect(result.current.items[0]).toBe('replacement');
 mocks.get.mockResolvedValueOnce(page(50, 1));
 await act(() => result.current.loadMore());
 act(() => mocks.callbacks[0]({ ...head, docs: head.docs.map(doc => ({ ...doc, get: () => BigInt(1) })) }));
 expect(result.current.items).toHaveLength(50);
});

it('retains a retriable tail across head edits and drops everything on denial', async () => {
 const { result } = renderHook(() => usePagedCollection(source, (_, data) => data.value, 'createdAt'));
 act(() => mocks.callbacks[0](ordered(0)));
 mocks.get.mockResolvedValueOnce(page(50, 50)).mockRejectedValueOnce({ code: 'unavailable' }).mockRejectedValueOnce({ code: 'permission-denied' });
 await act(() => result.current.loadMore());
 await act(() => result.current.loadMore());
 act(() => mocks.callbacks[0](ordered(42)));
 expect(result.current.items).toHaveLength(100);
 expect(result.current.pageError?.code).toBe('FIRESTORE-UNAVAILABLE');
 await act(() => result.current.loadMore());
 expect(mocks.get.mock.calls[2][0][1]).toBe(mocks.get.mock.calls[1][0][1]);
 expect(result.current.items).toEqual([]);
 expect(result.current.error?.code).toBe('FIRESTORE-PERMISSION-DENIED');
 expect(result.current.hasMore).toBe(false);
 act(() => mocks.callbacks[0](ordered(99)));
 expect(result.current.items).toEqual([]);
 expect(result.current.error?.code).toBe('FIRESTORE-PERMISSION-DENIED');
 expect(mocks.unsubscribe).toHaveBeenCalledOnce();
 act(() => result.current.retry());
 act(() => mocks.callbacks[1](ordered(7)));
 expect(result.current.error).toBeNull();
 expect(result.current.items).toHaveLength(PAGE_SIZE);
 expect(mocks.unsubscribe).toHaveBeenCalledOnce();
});

it('rejects an old load callback even after the next owner receives a full first page', async () => {
 const { result, rerender } = renderHook(({ query }) => usePagedCollection(query, id => id), { initialProps: { query: source } });
 act(() => mocks.callbacks[0](page(0, PAGE_SIZE)));
 const stale = result.current.loadMore;
 rerender({ query: {} as Query });
 act(() => mocks.callbacks[1](page(100, PAGE_SIZE)));
 await act(() => stale());
 expect(mocks.get).not.toHaveBeenCalled();
 expect(result.current.items[0]).toBe('100');
});

it.each([['en', 'Retry'], ['vi', 'Thử lại']])('routes %s retry to the failed continuation while preserving the first page', async (lang, label) => {
 function Reader() {
  const state = usePagedCollection(source, id => id);
  return <><output>{state.items.length}</output><PageControls {...state} lang={lang} /></>;
 }
 render(<Reader />);
 act(() => mocks.callbacks[0](page(0, PAGE_SIZE)));
 mocks.get.mockRejectedValueOnce({ code: 'unavailable' }).mockResolvedValueOnce(page(50, 1));
 await act(async () => { fireEvent.click(screen.getByRole('button')); });
 expect(screen.getByText('50')).toBeTruthy();
 expect(screen.getByRole('alert')).toBeTruthy();
 await act(async () => { fireEvent.click(screen.getByRole('button', { name: label })); });
 expect(screen.getByText('51')).toBeTruthy();
 expect(screen.queryByRole('alert')).toBeNull();
 expect(mocks.callbacks).toHaveLength(1);
});

it('materializes each snapshot once and keeps the current rows when a page adds nothing', async () => {
 const { result } = renderHook(() => usePagedCollection(source, id => id));
 const head = vi.fn(() => page(0, PAGE_SIZE).docs);
 act(() => mocks.callbacks[0]({ size: PAGE_SIZE, get docs() { return head(); } }));
 const rows = result.current.items;
 const tail = vi.fn(() => page(0, 1).docs);
 mocks.get.mockResolvedValueOnce({ size: 1, get docs() { return tail(); } });
 await act(async () => result.current.loadMore());
 expect(head).toHaveBeenCalledOnce();
 expect(tail).toHaveBeenCalledOnce();
 expect(result.current.items).toBe(rows);
 expect(result.current.hasMore).toBe(false);
});

it('preserves a confirmed cursor across cached heads and partial offline continuations', async () => {
 const { result } = renderHook(() => usePagedCollection(source, id => id));
 const cached = { ...page(50, 8), metadata: { fromCache: true } };
 act(() => mocks.callbacks[0](cached));
 expect(result.current.loading).toBe(true);
 act(() => mocks.callbacks[0](page(0, 50)));
 act(() => mocks.callbacks[0](cached));
 mocks.get.mockResolvedValueOnce(cached).mockResolvedValueOnce(page(50, 12));
 await act(async () => result.current.loadMore());
 expect(result.current.items).toHaveLength(50);
 expect(result.current.hasMore).toBe(true);
 expect(result.current.pageError?.code).toBe('FIRESTORE-UNAVAILABLE');
 await act(async () => result.current.loadMore());
 expect(mocks.get.mock.calls[1][0][1]).toBe(mocks.get.mock.calls[0][0][1]);
 expect(result.current.items).toHaveLength(62);
 expect(result.current.hasMore).toBe(false);
});
