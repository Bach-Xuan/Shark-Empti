import ResultView from '@/components/result-view';
import { translations } from '@/lib/translations';
import { act,cleanup,fireEvent,render,renderHook,waitFor } from '@testing-library/react';
import { useCopyFeedback } from '@/hooks/use-copy-feedback';
import { afterEach,expect,it,vi } from 'vitest';
import { history } from './fixtures/quiz';
const mocks = vi.hoisted(() => ({ error: vi.fn(), toast: vi.fn() }));
vi.mock('@/ai/client-flows', () => ({ personalizedQuizPerformanceFeedback: vi.fn() }));
vi.mock('@/components/ui-text', () => ({ UiText: () => null }));
vi.mock('@/hooks/use-toast', () => ({ toast: mocks.toast }));
vi.mock('@/lib/error-toast', () => ({ showErrorToast: vi.fn(), showUnexpectedErrorToast: mocks.error }));
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.clearAllMocks(); });
it('ignores late confirmations after a newer copy or unmount and clears the active timer', async () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const writeText = vi.fn();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    vi.useFakeTimers();
    const view = renderHook(useCopyFeedback);
    const first = Promise.withResolvers<void>();
    writeText.mockReturnValueOnce(first.promise).mockResolvedValueOnce(undefined);
    const old = view.result.current.copy('first', 'A');
    await act(async () => { await view.result.current.copy('second', 'B'); });
    first.resolve();
    expect(await old).toBe('stale');
    expect(view.result.current.activeCopiedId).toBe('second');
    const last = Promise.withResolvers<void>();
    writeText.mockReturnValueOnce(last.promise);
    const pending = view.result.current.copy('third', 'C');
    view.unmount();
    last.resolve();
    expect(await pending).toBe('stale');
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});
it('gives each confirmed copy a full acknowledgement interval', async () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    vi.useFakeTimers();
    const { container } = render(<ResultView t={translations.en} lang="en" results={history} onRetakeNew={() => {}} onRetakeSame={() => {}} onViewDashboard={() => {}} />);
    const button = container.querySelector('svg.lucide-copy')!.closest('button')!;
    await act(async () => { fireEvent.click(button); });
    act(() => { vi.advanceTimersByTime(1500); });
    await act(async () => { fireEvent.click(button); });
    expect(writeText).toHaveBeenCalledTimes(2);
    act(() => { vi.advanceTimersByTime(500); });
    expect(button.querySelector('svg.lucide-check')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(1500); });
    expect(button.querySelector('svg.lucide-copy')).toBeTruthy();
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});
it('shows a recoverable error when clipboard is unavailable', async () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
  try {
    const { container } = render(<ResultView t={translations.en} lang="en" results={history} onRetakeNew={() => {}} onRetakeSame={() => {}} onViewDashboard={() => {}} />);
    fireEvent.click(container.querySelector('svg.lucide-copy')!.closest('button')!);
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('APP-CLIPBOARD-FAILED', '', {}, 'en'));
    expect(mocks.toast).not.toHaveBeenCalled();
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});
