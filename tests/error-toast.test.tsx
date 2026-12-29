import { AppPreferencesProvider } from '@/components/app-preferences';
import { Toaster } from '@/components/ui/toaster';
import { showErrorToast } from '@/lib/error-toast';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

afterEach(cleanup);

describe('error toast', () => {
  it.each([
    ['en', 'Notifications (F8)', 'Close notification'],
    ['vi', 'Thông báo (F8)', 'Đóng thông báo'],
  ] as const)('labels the notification region and dismiss button in %s', (lang, region, close) => {
    render(<AppPreferencesProvider initialPreferences={{ lang, theme: 'light' }}><Toaster /></AppPreferencesProvider>);
    act(() => { showErrorToast({ code: 'AI-UPSTREAM-502', message: 'Request unavailable.', values: {} }, lang); });
    expect(screen.getByRole('region', { name: region })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: close }));
    expect(screen.queryByRole('button', { name: close })).toBeNull();
  });

  it('renders the code and safe diagnostic values', async () => {
    render(<Toaster />);
    showErrorToast({ code: 'AI-UPSTREAM-502', message: 'Request unavailable.', values: { provider: 'Nvidia', providerCode: '502' } });
    expect(await screen.findByText('Error code: AI-UPSTREAM-502')).toBeTruthy();
    expect(screen.getByText(/providerCode: 502/)).toBeTruthy();
    expect(screen.queryByText(/Request unavailable/)).toBeNull();
  });

  it('shows fallback diagnostics but not the provider message', async () => {
    render(<Toaster />);
    showErrorToast({ code: 'AI-FALLBACK-EXHAUSTED', message: 'raw provider message', values: { operation: 'generate-questions', attemptedModels: 3, lastFailure: 'AI-TIMEOUT', providerCode: '403' } }, 'vi');
    expect(await screen.findByText('Mã lỗi: AI-FALLBACK-EXHAUSTED')).toBeTruthy();
    expect(screen.getByText(/attemptedModels: 3/)).toBeTruthy();
    expect(screen.getByText(/lastFailure: AI-TIMEOUT/)).toBeTruthy();
    expect(screen.queryByText(/raw provider message/)).toBeNull();
  });
});
