import type { User } from 'firebase/auth';
import { communityRequest } from '@/lib/forum-client';
import { SESSION_ACCESS_MS, SESSION_RENEW_MS } from '@/lib/session-access';

/** Start only after consent. A suspended tab may have lost its Firestore
 * subscriptions, so reconnect its listeners after a fresh grant on resume. */
export function watchLearnerSession(user: User, ready: (resume: boolean) => void, failed: () => void) {
  let stopped = false, deadline = 0, next = 0;
  let pending: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout>;
  const refresh = async () => {
    if (stopped || pending || Date.now() < next) return;
    clearTimeout(timer);
    const started = Date.now();
    const controller = new AbortController();
    pending = controller;
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      await communityRequest(user, '/api/account/profile', { action: deadline ? 'renew' : 'bootstrap' }, 'POST', controller.signal);
      if (stopped) return;
      const resume = deadline > 0 && Date.now() >= deadline;
      deadline = started + SESSION_ACCESS_MS;
      next = started + SESSION_RENEW_MS;
      ready(resume);
    } catch (error) {
      if (stopped) return;
      const status = (error as { status?: number })?.status;
      if (Date.now() >= deadline || status === 401 || status === 403 || status === 409) {
        stopped = true;
        failed();
        return;
      }
      next = Math.min(deadline, Date.now() + 15_000);
    } finally {
      clearTimeout(timeout);
      pending = undefined;
    }
    timer = setTimeout(refresh, Math.max(0, next - Date.now()));
  };
  const resume = () => { if (!document.hidden) void refresh(); };
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  void refresh();
  return () => {
    stopped = true;
    pending?.abort();
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('online', resume);
  };
}
