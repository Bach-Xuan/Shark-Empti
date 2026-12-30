
'use client';
import { useSessionRevision } from '@/firebase/session-revision';

import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { doc, onSnapshot } from 'firebase/firestore';
import { recordActiveDay } from './record-active-day';
import { isActivityDay } from '@/lib/activity-day';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useUser } from '../auth/use-user';
import { useFirestore } from '../provider';

const emptyActivity: Record<string, boolean> = Object.freeze({});

export function useUserActivity() {
  const { user } = useUser();
  const uid = user?.uid;
  const sessionRevision = useSessionRevision();
  const db = useFirestore();
  const [snapshot, setSnapshot] = useState<{ uid: string; db: typeof db; days: Record<string, boolean>; failed: boolean }>();
  const current = snapshot && snapshot.uid === uid && snapshot.db === db ? snapshot : undefined;
  const activity = current?.days ?? emptyActivity;
  const loading = !!uid && !current;
  const pending = useRef<{ uid: string; db: typeof db; day: string } | null>(null);
  const activeOwner = useRef<{ uid: string; db: typeof db } | null>(null);
  const failed = current?.failed === true;

  useEffect(() => {
    if (!uid || !db) return;

    const activityRef = doc(db, 'users', uid, 'activity', 'main');
    activeOwner.current = { uid, db };
    let active = true;
    const unsubscribe = onSnapshot(
      activityRef,
      (docSnap) => {
        if (!active) return;
        const stored: unknown = docSnap.exists() ? docSnap.data().activeDays : null;
        const days = stored && typeof stored === 'object' && !Array.isArray(stored)
          ? Object.fromEntries(Object.entries(stored).filter(([day, value]) => isActivityDay(day) && value === true)) : {};
        setSnapshot({ uid, db, days, failed: false });
      },
      (cause) => {
        if (!active) return;
        active = false;
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: activityRef.path, operation: 'get' }, cause));
        setSnapshot({ uid, db, days: emptyActivity, failed: true });
      }
    );

    return () => { active = false; activeOwner.current = null; unsubscribe(); };
  }, [uid, db, sessionRevision]);

  const trackToday = useCallback(() => {
    if (!uid || !db || failed) return;

    const now = new Date();
    const todayKey = `${now.getFullYear()}-${(now.getMonth() + 1).toString().padStart(2, '0')}-${now.getDate().toString().padStart(2, '0')}`;
    
    const writing = pending.current;
    if (activity[todayKey] || (writing?.uid === uid && writing.db === db && writing.day === todayKey)) return;
    const request = { uid, db, day: todayKey };
    pending.current = request;
    recordActiveDay(db, uid, todayKey).catch(cause => {
      if (pending.current !== request || activeOwner.current?.uid !== uid || activeOwner.current.db !== db) return;
      errorEmitter.emit('permission-error', new FirestorePermissionError({
        path: `users/${uid}/activity/main`,
        operation: 'write'
      }, cause));
    }).finally(() => {
      if (pending.current === request) pending.current = null;
    });
  }, [uid, db, activity, failed]);

  return { activity, trackToday, loading };
}
