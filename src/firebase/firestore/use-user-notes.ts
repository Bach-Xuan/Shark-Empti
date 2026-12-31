
'use client';
import { useSessionRevision } from '@/firebase/session-revision';

import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { doc, onSnapshot } from 'firebase/firestore';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useUser } from '../auth/use-user';
import { useFirestore } from '../provider';
import { NOTES_MAX_LENGTH } from '@/lib/data-limits';

import { readNoteVersion, saveNoteVersion, type SaveNote } from './note-version';

export function useUserNotes() {
  const { user } = useUser();
  const sessionRevision = useSessionRevision();
  const db = useFirestore();
  const uid = user?.uid;
  const [subscriptionAttempt, setSubscriptionAttempt] = useState(0);
  const subscription = useMemo(() => ({ uid, db, sessionRevision, subscriptionAttempt }), [uid, db, sessionRevision, subscriptionAttempt]);
  const [snapshot, setSnapshot] = useState<{ subscription: typeof subscription; content: string; revision: number; failed: boolean }>();
  const confirmed = useRef<typeof subscription | null>(null);
  // Keep the same learner's text while reconnecting. Only the new listener may enable saving.
  const current = snapshot && snapshot.subscription.uid === uid && snapshot.subscription.db === db ? snapshot : undefined;
  const settled = current?.subscription === subscription;

  useEffect(() => {
    if (!uid || !db) return;
    const notesRef = doc(db, 'users', uid, 'notes', 'main');
    let active = true;
    const unsubscribe = onSnapshot(
      notesRef, { includeMetadataChanges: true },
      (docSnap) => {
        if (!active || docSnap.metadata.fromCache || docSnap.metadata.hasPendingWrites) return;
        const version = readNoteVersion(docSnap.data());
        confirmed.current = subscription;
        setSnapshot({ subscription, ...version, failed: false });
      },
      (cause) => {
        if (!active) return;
        active = false;
        confirmed.current = null;
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: notesRef.path, operation: 'get' }, cause));
        setSnapshot(last => {
          const previous = last?.subscription.uid === uid && last.subscription.db === db ? last : undefined;
          return { subscription, revision: previous?.revision ?? 0, content: previous?.content ?? '', failed: true };
        });
      }
    );

    return () => { active = false; confirmed.current = null; unsubscribe(); };
  }, [uid, db, subscription]);

  const updateNotes = useCallback<SaveNote>(async (newContent, base) => {
    if (!uid || !db || confirmed.current !== subscription) return false;
    const notesRef = doc(db, 'users', uid, 'notes', 'main');

    const write = newContent.length > NOTES_MAX_LENGTH ? Promise.reject({ code: 'APP-INVALID-INPUT' })
      : saveNoteVersion(db, uid, newContent, base);
    return write
      .catch((cause) => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({
          path: notesRef.path,
          operation: 'write',
          requestResourceData: { content: newContent }
        }, cause));
        return false;
      });
  }, [uid, db, subscription]);

  return {
    notesRevision: current?.revision ?? 0, notes: current?.content ?? '', updateNotes,
    loading: !!uid && !!db && !settled, ready: settled && !current.failed,
    failed: settled && current.failed, retry: () => setSubscriptionAttempt(value => value + 1),
  };
}
