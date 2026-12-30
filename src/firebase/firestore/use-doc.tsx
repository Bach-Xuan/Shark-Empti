'use client';
import { useSessionRevision } from '@/firebase/session-revision';

import { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot, type DocumentData, type DocumentReference } from 'firebase/firestore';
import { useFirestore } from '../provider';
import { FirestorePermissionError } from '../errors';

export function useDoc<T extends DocumentData = DocumentData>(path: string | null) {
  const sessionRevision = useSessionRevision();
  const firestore = useFirestore();
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [error, setError] = useState<FirestorePermissionError | null>(null);
  const [retryEpoch, setRetryEpoch] = useState(0);

  const docRef = useMemo(() => {
    if (!path || !firestore) return null;
    return doc(firestore, path) as DocumentReference<T>;
  }, [path, firestore]);
  const [owner, setOwner] = useState({ docRef, sessionRevision });
  const current = owner.docRef === docRef && owner.sessionRevision === sessionRevision;

  useEffect(() => {
    setOwner(previous => previous.docRef === docRef && previous.sessionRevision === sessionRevision
      ? previous : { docRef, sessionRevision });
    setError(null);
    setData(null);
    let active = true;

    if (!docRef) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = setTimeout(() => {
      if (active) { setError(new FirestorePermissionError({ path: path ?? 'document', operation: 'get' }, { code: 'deadline-exceeded' })); setLoading(false); }
    }, 15000);
    const unsubscribe = onSnapshot(
      docRef,
      snapshot => {
        clearTimeout(timer);
        if (!active) return;
        setError(null);
        setData(snapshot.exists() ? snapshot.data() : null);
        setLoading(false);
      },
      snapshotError => {
        clearTimeout(timer);
        if (!active) return;
        active = false;
        setData(null);
        setError(new FirestorePermissionError({ path: path ?? 'document', operation: 'get' }, snapshotError));
        setLoading(false);
      }
    );
    return () => {
      clearTimeout(timer);
      active = false;
      unsubscribe();
    };
  }, [docRef, path, retryEpoch, sessionRevision]);

  return {
    data: current ? data : null,
    loading: current ? loading : Boolean(path),
    error: current ? error : null,
    docRef,
    retry: () => setRetryEpoch(value => value + 1),
  };
}
