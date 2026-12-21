import { authenticatedRequest } from './authenticated-request';
import { browserUuid } from '@/lib/browser-uuid';
import type { User } from 'firebase/auth';

export async function communityRequest(user: Pick<User, 'getIdToken'>, path: string, body: unknown, method = 'POST', signal?: AbortSignal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) throw { code: 'APP-UNAVAILABLE', values: {} };
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    const { response, payload } = await authenticatedRequest(controller, () => user.getIdToken(), path, body, method);
    if (!response.ok) {
      const code = payload && typeof payload === 'object' && 'code' in payload && typeof payload.code === 'string' && /^(?:APP|AUTH|FORUM|COMMUNITY)-[A-Z0-9-]{1,60}$/.test(payload.code) ? payload.code : 'APP-REQUEST-FAILED';
      throw { code, status: response.status, message: 'The community request could not be completed.', values: {} };
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw { code: 'APP-DATA-INVALID', values: {} };
    return payload;
  } catch (error) {
    if (controller.signal.aborted) throw { code: 'APP-UNAVAILABLE', values: {} };
    throw error;
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
}

export async function mutateForum(user: Pick<User, 'getIdToken'>, postId: string, mutation: unknown) {
  return communityRequest(user, `/api/forum/${encodeURIComponent(postId)}`, { requestId: browserUuid(), mutation }, 'PATCH');
}

/** Repeating DELETE resumes the same server-owned deletion, including partial cascades. */
export async function deleteForumPost(user: Pick<User, 'getIdToken'>, postId: string) {
  try { await communityRequest(user, `/api/forum/${encodeURIComponent(postId)}`, undefined, 'DELETE'); }
  catch (error) {
    const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' && /^(?:APP|AUTH|FORUM)-[A-Z0-9-]{1,60}$/.test(error.code) ? error.code : 'APP-REQUEST-FAILED';
    throw { code, message: 'Could not delete post. Retry to resume deletion.', values: {} };
  }
}
