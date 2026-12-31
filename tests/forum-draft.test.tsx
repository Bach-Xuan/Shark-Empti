import ForumPage from '@/app/forum/page';
import { onSnapshot } from 'firebase/firestore';
import { uiMessage } from '@/lib/i18n';
import { translations } from '@/lib/translations';
import { act,cleanup,fireEvent,render,screen,waitFor } from '@testing-library/react';
import { afterEach,beforeEach,expect,it,vi } from 'vitest';
const mocks = vi.hoisted(() => ({ write: vi.fn(), toast: vi.fn(), emit: vi.fn(), user: { uid: 'author' } as { uid: string } | null, loading: false }));
vi.mock('@/lib/forum-client', () => ({ communityRequest: async (_user: unknown, _path: string, body: unknown) => { await mocks.write(body); return { id: 'created-post' }; }, mutateForum: vi.fn(), deleteForumPost: vi.fn() }));
vi.mock('@/components/navigation', () => ({ default: () => null }));
vi.mock('@/components/feature-help', () => ({ default: () => null }));
vi.mock('@/components/activity-calendar', () => ({ default: () => null }));
vi.mock('@/components/quick-notes', () => ({ default: () => null }));
vi.mock('@/components/latex-toolbar', () => ({ LatexQuickToolbar: () => null }));
vi.mock('@/components/ui-text', () => ({ UiText: () => null }));
vi.mock('@/components/app-preferences', () => ({ useLanguageState: () => ['en', vi.fn()], useThemeState: () => ['light', vi.fn()] }));
vi.mock('@/firebase', () => ({ useUser: () => ({ user: mocks.user, loading: mocks.loading }), useFirestore: () => 'database' }));
vi.mock('@/firebase/firestore/use-user-notes', () => ({ useUserNotes: () => ({ notes: '', updateNotes: vi.fn() }) }));
vi.mock('@/firebase/error-emitter', () => ({ errorEmitter: { emit: mocks.emit } }));
vi.mock('@/hooks/use-toast', () => ({ toast: mocks.toast }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('firebase/firestore', () => ({
  limit: vi.fn(), where: vi.fn(), collection: () => 'posts', query: () => ({}), orderBy: vi.fn(), serverTimestamp: () => 1, addDoc: mocks.write,
  onSnapshot: vi.fn((_ref: unknown, _options: unknown, callback: (snapshot: unknown) => void) => { callback({ docs: [], size: 0 }); return vi.fn(); }),
}));
beforeEach(() => { vi.clearAllMocks(); mocks.user = { uid: 'author' }; mocks.loading = false; });
afterEach(cleanup);
it('keeps the pending deletion listener for the same UID and replaces it for a new owner', () => {
  const page = render(<ForumPage />);
  expect(onSnapshot).toHaveBeenCalledTimes(2);
  mocks.user = { uid: 'author' };
  page.rerender(<ForumPage />);
  expect(onSnapshot).toHaveBeenCalledTimes(2);
  mocks.user = { uid: 'another' };
  page.rerender(<ForumPage />);
  expect(onSnapshot).toHaveBeenCalledTimes(3);
});
function createDraft() {
  render(<ForumPage />);
  fireEvent.click(screen.getByRole('button', { name: translations.en.createPost }));
  expect(screen.getByRole('combobox', { name: translations.en.subjectTag })).toBeTruthy();
  fireEvent.change(screen.getByRole('textbox', { name: translations.en.postTitle }), { target: { value: 'My title' } });
  fireEvent.change(screen.getByRole('textbox', { name: translations.en.postContent }), { target: { value: 'My draft' } });
}
it('blocks early draft entry until authentication restoration resolves', () => {
  mocks.user = null; mocks.loading = true;
  const view = render(<ForumPage />);
  const create = screen.getByRole('button', { name: translations.en.createPost });
  expect((create as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(create);
  expect(screen.queryByRole('dialog')).toBeNull();
  mocks.loading = false; mocks.user = { uid: 'restored' };
  view.rerender(<ForumPage />);
  fireEvent.click(screen.getByRole('button', { name: translations.en.createPost }));
  expect(screen.getByRole('dialog')).toBeTruthy();
});
it('allows a resolved guest to compose but requires authentication to publish', () => {
  mocks.user = null;
  createDraft();
  fireEvent.click(screen.getByRole('button', { name: translations.en.publish }));
  expect(mocks.write).not.toHaveBeenCalled();
  expect((screen.getByPlaceholderText(translations.en.postContent) as HTMLTextAreaElement).value).toBe('My draft');
});
it('waits for confirmation, blocks duplicate submissions, then closes the draft', async () => {
  let resolve!: () => void;
  mocks.write.mockReturnValue(new Promise<void>(done => { resolve = done; }));
  createDraft();
  const publish = screen.getByRole('button', { name: translations.en.publish });
  fireEvent.click(publish); fireEvent.click(publish);
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(mocks.write).toHaveBeenCalledTimes(1);
  expect(mocks.toast).not.toHaveBeenCalledWith({ title: uiMessage('en', 'forum.posted_successfully') });
  await act(async () => resolve());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(mocks.toast).toHaveBeenCalledWith({ title: uiMessage('en', 'forum.posted_successfully') });
});
it('keeps the same draft and allows retry after a rejected write', async () => {
  mocks.write.mockRejectedValueOnce({ code: 'permission-denied' }).mockResolvedValueOnce(undefined);
  createDraft();
  fireEvent.click(screen.getByRole('button', { name: translations.en.publish }));
  await waitFor(() => expect(mocks.emit).toHaveBeenCalled());
  expect((screen.getByPlaceholderText(translations.en.postContent) as HTMLTextAreaElement).value).toBe('My draft');
  expect(mocks.toast).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: translations.en.publish }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(mocks.write).toHaveBeenCalledTimes(2);
});
