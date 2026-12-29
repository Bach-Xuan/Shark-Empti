import { useLayoutEffect } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { toast, useToast } from '@/hooks/use-toast';

beforeEach(() => { vi.useFakeTimers(); });

afterEach(() => {
  const { result, unmount } = renderHook(useToast);
  act(() => {
    result.current.dismiss();
    vi.runAllTimers();
  });
  unmount();
  vi.useRealTimers();
});

it('observes a toast published between render and subscription', () => {
  const { result, unmount } = renderHook(() => {
    const state = useToast();
    useLayoutEffect(() => { toast({ title: 'Ready' }); }, []);
    return state;
  });
  expect(result.current.toasts[0]?.title).toBe('Ready');
  unmount();
});

it('cancels pending removal on replacement and ignores stale handles', () => {
  const { result, unmount } = renderHook(useToast);
  let first!: ReturnType<typeof toast>;
  act(() => { first = toast({ title: 'First' }); });
  act(() => { first.dismiss(); first.dismiss(); });
  expect(vi.getTimerCount()).toBe(1);
  let second!: ReturnType<typeof toast>;
  act(() => { second = toast({ title: 'Second' }); });
  expect(vi.getTimerCount()).toBe(0);
  const snapshot = result.current;
  act(() => {
    first.dismiss();
    first.update({ id: first.id, title: 'Old' });
  });
  expect(result.current).toBe(snapshot);
  expect(vi.getTimerCount()).toBe(0);
  act(() => { second.update({ id: second.id, title: 'Updated' }); });
  expect(result.current.toasts).toMatchObject([{ title: 'Updated', open: true }]);
  act(() => { result.current.dismiss(); });
  expect(result.current.toasts[0].open).toBe(false);
  act(() => { vi.advanceTimersByTime(999_999); });
  expect(result.current.toasts).toHaveLength(1);
  act(() => { vi.advanceTimersByTime(1); });
  expect(result.current.toasts).toHaveLength(0);
  unmount();
});
