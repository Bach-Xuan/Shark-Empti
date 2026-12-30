import { useState } from 'react';
import { SessionRevision } from '@/firebase/session-revision';
import { render, fireEvent } from '@testing-library/react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useDoc } from '@/firebase/firestore/use-doc';
const mocks = vi.hoisted(() => ({
  db: 'db', callbacks: [] as Array<(snapshot: unknown) => void>, errors: [] as Array<(error: unknown) => void>,
}));
vi.mock('@/firebase/provider', () => ({ useFirestore: () => mocks.db }));
vi.mock('firebase/firestore', () => ({
  doc: (db: string, path: string) => ({ db, path }),
  onSnapshot: (_ref: unknown, next: (snapshot: unknown) => void, error: (cause: unknown) => void) => {
    mocks.callbacks.push(next); mocks.errors.push(error); return vi.fn();
  },
}));
afterEach(() => { cleanup(); vi.useRealTimers(); mocks.callbacks.length = 0; mocks.errors.length = 0; mocks.db = 'db'; });

it('discards snapshots on a database switch and a terminal listener failure', () => {
  const seen: unknown[] = [];
  const view = renderHook(() => { const result = useDoc('users/one'); seen.push(result.data); return result; });
  const row = { exists: () => true, data: () => ({ bio: 'Content' }) };
  act(() => mocks.callbacks[0](row));
  seen.length = 0;
  mocks.db = 'other';
  view.rerender();
  expect(seen.every(item => item === null)).toBe(true);
  act(() => mocks.callbacks[1](row));
  act(() => mocks.errors[1]({ code: 'permission-denied' }));
  act(() => mocks.callbacks[1](row));
  expect(view.result.current.data).toBeNull();
  expect(view.result.current.error).toBeTruthy();
  act(() => view.result.current.retry());
  act(() => mocks.callbacks[2](row));
  expect(view.result.current.data).toEqual(row.data());
  expect(view.result.current.error).toBeNull();
});
it('never exposes a previous account snapshot on a changed path or accepts a revoked subscription', () => {
  const seen: unknown[] = [];
  const { result, rerender, unmount } = renderHook(({ path }) => { const doc = useDoc(path); seen.push(doc.data); return doc; }, { initialProps: { path: 'users/one' } });
  act(() => mocks.callbacks[0]({ exists: () => true, data: () => ({ bio: 'One' }) }));
  expect(result.current.data).toEqual({ bio: 'One' });
  seen.length = 0;
  rerender({ path: 'users/two' });
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.every(value => value === null)).toBe(true);
  act(() => mocks.callbacks[0]({ exists: () => true, data: () => ({ bio: 'Stale' }) }));
  expect(result.current.data).toBeNull();
  act(() => mocks.callbacks[1]({ exists: () => true, data: () => ({ bio: 'Two' }) }));
  expect(result.current.data).toEqual({ bio: 'Two' });
  unmount(); act(() => mocks.callbacks[1]({ exists: () => true, data: () => ({ bio: 'Late' }) }));
});

it('bounds an unsettled document subscription and clears the timeout when valid data arrives', () => {
  vi.useFakeTimers();
  const { result } = renderHook(() => useDoc('users/one'));
  act(() => vi.advanceTimersByTime(20_000));
  expect(result.current.loading).toBe(false);
  expect(result.current.error?.code).toBe('FIRESTORE-TIMEOUT');
  expect(result.current.data).toBeNull();
  act(() => mocks.callbacks[0]({ exists: () => true, data: () => ({ bio: 'Recovered' }) }));
  expect(result.current.error).toBeNull();
  expect(result.current.data).toEqual({ bio: 'Recovered' });
});

it('reopens a listener on renewal after expiry without losing local edits', () => {
  function Editor() {
    const { data } = useDoc('users/one');
    const [draft, setDraft] = useState('');
    return <input aria-label="Bio" value={draft} placeholder={data?.bio} onChange={event => setDraft(event.target.value)} />;
  }
  const page = (revision: number) => <SessionRevision.Provider value={revision}><Editor /></SessionRevision.Provider>;
  const view = render(page(1));
  const input = view.getByRole('textbox') as HTMLInputElement;
  fireEvent.change(input, { target: { value: 'Pending changes' } });
  view.rerender(page(2));
  expect(mocks.callbacks).toHaveLength(2);
  act(() => mocks.callbacks[1]({ exists: () => true, data: () => ({ bio: 'Current' }) }));
  act(() => mocks.callbacks[0]({ exists: () => true, data: () => ({ bio: 'Old' }) }));
  expect(input.placeholder).toBe('Current');
  expect(input.value).toBe('Pending changes');
});
