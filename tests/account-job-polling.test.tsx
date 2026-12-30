import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AccountDataControls } from '@/components/account-data-controls';
import * as accountStatus from '@/lib/account-status-client';
import { jobMessages } from '@/lib/i18n/jobs';

const mocks = vi.hoisted(() => ({ request: vi.fn(), reauth: vi.fn(), user: { uid: 'owner', getIdToken: vi.fn() } }));
vi.mock('firebase/auth', () => ({ GoogleAuthProvider: class {}, reauthenticateWithPopup: mocks.reauth }));
vi.mock('@/firebase', () => ({ useUser: () => ({ user: mocks.user }) }));
vi.mock('@/lib/forum-client', () => ({ communityRequest: mocks.request }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); vi.resetAllMocks(); });
const job = { id: 'ed259772-c4b5-4dbb-9787-4311d5a4a736', kind: 'export', status: 'ready', processed: 1, parts: 1, expiresAtMs: 9_000_000_000_000 };

it.each([true, false])('shows deletion recovery appropriate to receipt-only access (%s)', async receiptOnly => {
  vi.spyOn(accountStatus, 'readAccountStatus').mockResolvedValue({
    enabled: !receiptOnly, receiptOnly, jobs: [{ ...job, kind: 'deletion', status: 'failed' }],
  });
  await act(async () => { render(<AccountDataControls lang="vi" />); });
  const copy = jobMessages.vi;
  expect(screen.getByText(receiptOnly ? copy.receiptRecovery : copy.resumeDeletion)).toBeTruthy();
  expect(screen.queryByText(receiptOnly ? copy.resumeDeletion : copy.receiptRecovery)).toBeNull();
});
it('recovers a transient status-read failure automatically without replaying a mutation', async () => {
  vi.useFakeTimers();
  mocks.request.mockRejectedValueOnce(new TypeError('Offline')).mockResolvedValue({ enabled: true, jobs: [job] });
  await act(async () => { render(<AccountDataControls lang="en" />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
  expect(mocks.request).toHaveBeenCalledTimes(2);
  for (const call of mocks.request.mock.calls) expect(call.slice(1, 4)).toEqual(['/api/account/jobs', undefined, 'GET']);
  expect(screen.getByText('Create complete export: Ready to download')).toBeTruthy();
});
it('gives a timed-out status read a fresh request signal for bounded recovery', async () => {
  vi.useFakeTimers();
  mocks.request.mockImplementationOnce((_user, _path, _body, _method, signal: AbortSignal) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject({ code: 'APP-UNAVAILABLE' }), { once: true });
  })).mockResolvedValue({ enabled: true, jobs: [job] });
  await act(async () => { render(<AccountDataControls lang="en" />); });
  const firstSignal = mocks.request.mock.calls[0][4] as AbortSignal;
  await act(async () => { await vi.advanceTimersByTimeAsync(35_000); });
  expect(firstSignal.aborted).toBe(true);
  expect(mocks.request).toHaveBeenCalledTimes(2);
  expect((mocks.request.mock.calls[1][4] as AbortSignal).aborted).toBe(false);
});

it.each([
  { enabled: false, jobs: [] },
  { enabled: true, jobs: [job] },
])('stops automatic reads for an unavailable service or terminal job', async response => {
  vi.useFakeTimers();
  mocks.request.mockResolvedValue(response);
  await act(async () => { render(<AccountDataControls lang="en" />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(30 * 60_000); });
  expect(mocks.request).toHaveBeenCalledTimes(1);
});

it.each(['en', 'vi'] as const)('shows an expired export with a localized way to request again in %s', async lang => {
  vi.useFakeTimers();
  mocks.request.mockResolvedValue({ enabled: true, jobs: [{ ...job, status: 'failed', errorCode: 'ACCOUNT-JOB-EXPIRED' }] });
  await act(async () => { render(<AccountDataControls lang={lang} />); });
  expect(screen.getByText(lang === 'en' ? /exceeded its seven-day/ : /vượt thời hạn xử lý bảy ngày/)).toBeTruthy();
  expect((screen.getByRole('button', { name: lang === 'en' ? 'Create complete export' : 'Tạo bản xuất đầy đủ' }) as HTMLButtonElement).disabled).toBe(false);
  await act(async () => { await vi.advanceTimersByTimeAsync(30 * 60_000); });
  expect(mocks.request).toHaveBeenCalledTimes(1);
});

it('polls active work and stops after completion', async () => {
  vi.useFakeTimers();
  mocks.request.mockResolvedValueOnce({ enabled: true, jobs: [{ ...job, status: 'running' }] })
    .mockResolvedValue({ enabled: true, jobs: [job] });
  await act(async () => { render(<AccountDataControls lang="en" />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(mocks.request).toHaveBeenCalledTimes(2);
  await act(async () => { await vi.advanceTimersByTimeAsync(30 * 60_000); });
  expect(mocks.request).toHaveBeenCalledTimes(2);
});
it('uses the longer quota-wait interval rather than continuously polling delayed work', async () => {
  vi.useFakeTimers();
  mocks.request.mockResolvedValueOnce({ enabled: true, jobs: [{ ...job, status: 'waiting_quota' }] }).mockResolvedValue({ enabled: true, jobs: [job] });
  await act(async () => { render(<AccountDataControls lang="en" />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(15 * 60_000 - 1); });
  expect(mocks.request).toHaveBeenCalledOnce();
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(mocks.request).toHaveBeenCalledTimes(2);
});

it('resumes only the selected part on a fresh Google sign-in gesture', async () => {
  vi.spyOn(accountStatus, 'readAccountStatus').mockResolvedValue({ enabled: true, receiptOnly: false, jobs: [{ ...job, kind: 'export', status: 'ready', parts: 3 }] });
  mocks.user.getIdToken.mockResolvedValueOnce('old').mockResolvedValueOnce('new');
  const fetchPart = vi.fn().mockResolvedValueOnce(Response.json({ code: 'AUTH-REAUTHENTICATE' }, { status: 401 }))
    .mockResolvedValueOnce(new Response('part'));
  vi.stubGlobal('fetch', fetchPart);
  const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const original = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  vi.useFakeTimers();
  try {
    URL.createObjectURL = () => 'blob:fixture';
    URL.revokeObjectURL = vi.fn();
    await act(async () => { render(<AccountDataControls lang="en" />); });
    const part = screen.getByRole('button', { name: jobMessages.en.part + ' 1' });
    expect(part.title).toBe('shark-account-1.json');
    await act(async () => { fireEvent.click(part); });
    expect(mocks.reauth).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sign in again and resume download (Download part 1)' })); });
    expect(mocks.reauth).toHaveBeenCalledOnce();
    expect(fetchPart.mock.calls.map(([url]) => url)).toEqual(Array(2).fill('/api/account/jobs/' + job.id + '?part=1'));
    expect(mocks.user.getIdToken).toHaveBeenLastCalledWith(true);
    expect(download).toHaveBeenCalledOnce();
    expect((download.mock.contexts[0] as HTMLAnchorElement).download).toBe('shark-account-1.json');
    await vi.advanceTimersByTimeAsync(1000);
  } finally {
    URL.createObjectURL = original;
    URL.revokeObjectURL = revoke;
  }
});

it('expires only due exports with one local wakeup, even with a skewed device clock', async () => {
  vi.useFakeTimers();
  const now = Date.now() - 60_000;
  mocks.request.mockResolvedValue({ enabled: true, serverTimeMs: now, jobs: [
    { ...job, expiresAtMs: now + 1000 },
    { ...job, id: 'ae156dfb-c87b-4add-819f-911386ae0adf', expiresAtMs: now + 3000 },
  ] });
  await act(async () => { render(<AccountDataControls lang="vi" />); });
  const manifests = () => screen.queryAllByRole('button', { name: jobMessages.vi.manifest });
  expect(manifests()).toHaveLength(2);
  await act(async () => vi.advanceTimersByTimeAsync(999));
  expect(manifests()).toHaveLength(2);
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(manifests()).toHaveLength(1);
  vi.setSystemTime(Date.now() + 4000);
  act(() => { window.dispatchEvent(new Event('pageshow')); });
  expect(manifests()).toHaveLength(0);
  expect(screen.getAllByText(/Bản xuất này không còn khả dụng/)).toHaveLength(2);
  expect(mocks.request).toHaveBeenCalledTimes(1);
});

it('does not reauthenticate or send a delayed download after the manifest expires', async () => {
  vi.useFakeTimers();
  mocks.request.mockResolvedValue({ enabled: true, jobs: [{ ...job, expiresAtMs: Date.now() + 1000 }] });
  mocks.user.getIdToken.mockResolvedValue('old');
  const fetchPart = vi.fn().mockResolvedValueOnce(Response.json({ code: 'AUTH-REAUTHENTICATE' }, { status: 401 }));
  vi.stubGlobal('fetch', fetchPart);
  await act(async () => { render(<AccountDataControls lang="vi" />); });
  const copy = jobMessages.vi;
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: copy.manifest })); });
  const resume = screen.getByRole('button', { name: copy.resumeDownload + ' (' + copy.manifest + ')' });
  vi.setSystemTime(Date.now() + 2000);
  await act(async () => { fireEvent.click(resume); });
  expect(mocks.reauth).not.toHaveBeenCalled();
  expect(fetchPart).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: copy.manifest })).toBeNull();
  expect(resume.isConnected).toBe(false);
});

it('rechecks expiry after token retrieval and cancels the wakeup on unmount', async () => {
  vi.useFakeTimers();
  const fetchPart = vi.fn();
  vi.stubGlobal('fetch', fetchPart);
  mocks.request.mockResolvedValue({ enabled: true, jobs: [{ ...job, expiresAtMs: Date.now() + 1000 }] });
  mocks.user.getIdToken.mockImplementationOnce(async () => { vi.setSystemTime(Date.now() + 2000); return 'token'; });
  await act(async () => { render(<AccountDataControls lang="en" />); });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: jobMessages.en.manifest })); });
  expect(fetchPart).not.toHaveBeenCalled();
  expect(screen.getByText(/This export is no longer available/)).toBeTruthy();
  cleanup();
  expect(vi.getTimerCount()).toBe(0);
});
