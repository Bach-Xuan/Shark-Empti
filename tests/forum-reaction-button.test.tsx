import type { User } from 'firebase/auth';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ForumReactionButton } from '@/components/forum-reaction-button';

const mocks = vi.hoisted(() => ({ mutate: vi.fn(), toast: vi.fn() }));
vi.mock('@/lib/forum-client', () => ({ mutateForum: mocks.mutate }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const base = { lang: 'vi', postId: 'post', count: 3, user: { uid: 'reader' } as User, unavailable: false };
it('shows one pending like, prevents duplicates and rolls back a rejected update', async () => {
  let reject!: () => void;
  mocks.mutate.mockReturnValue(new Promise((_, fail) => { reject = () => fail(new Error('conflict')); }));
  render(<ForumReactionButton {...base} liked={false} />);
  const button = screen.getByRole('button', { name: 'Thích bài viết' });
  fireEvent.click(button);
  expect(button.getAttribute('aria-pressed')).toBe('true');
  expect(button.getAttribute('aria-busy')).toBe('true');
  fireEvent.click(button);
  expect(mocks.mutate).toHaveBeenCalledTimes(1);
  await act(async () => reject());
  expect(button.getAttribute('aria-pressed')).toBe('false');
  expect(button.getAttribute('aria-busy')).toBe('false');
  expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' }));
});

it('retains the confirmed comment reaction when the listener wins the race', async () => {
  let resolve!: () => void;
  mocks.mutate.mockReturnValue(new Promise<void>(done => { resolve = done; }));
  const view = render(<ForumReactionButton {...base} commentId="a" liked />);
  const button = screen.getByRole('button', { name: 'Thích bình luận' });
  fireEvent.click(button);
  expect(mocks.mutate).toHaveBeenCalledWith(base.user, 'post', { action: 'like', commentId: 'a', liked: false });
  view.rerender(<ForumReactionButton {...base} commentId="a" liked={false} count={2} />);
  await act(async () => resolve());
  expect(button.getAttribute('aria-pressed')).toBe('false');
  expect(button.textContent).toBe('2');
  expect(mocks.toast).not.toHaveBeenCalled();
});
