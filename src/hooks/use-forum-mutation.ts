'use client';
import type { User } from 'firebase/auth';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { deleteForumPost, mutateForum } from '@/lib/forum-client';
import { useMutation } from './use-mutation';

type Edit = { title: string; content: string; subject: string };

/** Share the existing single-flight lock with comment and publishing actions. */
export function useForumMutation() {
  const mutation = useMutation();
  function changePost(user: User, id: string, update: Edit | null) {
    return mutation.run(
      () => update ? mutateForum(user, id, { action: 'edit-post', ...update }) : deleteForumPost(user, id),
      cause => errorEmitter.emit('permission-error', new FirestorePermissionError({
        path: 'posts/' + id, operation: update ? 'update' : 'delete',
        ...(update ? { requestResourceData: update } : {}),
      }, cause)),
    );
  }
  return { ...mutation, changePost };
}
