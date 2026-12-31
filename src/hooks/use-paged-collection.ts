'use client';
import { isHistoryIso } from '@/lib/time';
import { useSessionRevision } from '@/firebase/session-revision';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { getDocs,limit,onSnapshot,query,startAfter,type DocumentData,type Query,type QueryDocumentSnapshot } from 'firebase/firestore';
import { useCallback,useEffect,useRef,useState } from 'react';
export const PAGE_SIZE = 50;
type PageOrder = 'date' | 'createdAt' | 'mostLiked';

// Compare raw ordering values, including Firestore timestamp nanoseconds. Two
// identical ID lists alone cannot prove that a continuation cursor is valid.
function pageIdentity(docs: QueryDocumentSnapshot<DocumentData>[], order: PageOrder) {
 const keys = [];
 for (const doc of docs) {
  const created = doc.get(order === 'date' ? 'date' : 'createdAt');
  const likes = order === 'mostLiked' ? doc.get('likesCount') : 0;
  // A malformed sort value must never preserve an unverified cursor.
  if (!Number.isFinite(likes)) return;
  if (order === 'date' && isHistoryIso(created)) {
   keys.push([doc.id, likes, 'iso', created]);
   continue;
  }
  if (order === 'date' && (!Number.isInteger(created?.seconds) || !Number.isInteger(created?.nanoseconds) || created.nanoseconds < 0 || created.nanoseconds >= 1e9)) return;
  if (created === null || typeof created === 'string' || Number.isFinite(created)) {
   keys.push([doc.id, likes, created]);
  } else if (Number.isInteger(created?.seconds) && Number.isInteger(created?.nanoseconds)) {
   keys.push([doc.id, likes, created.seconds, created.nanoseconds]);
  } else return;
 }
 return JSON.stringify(keys);
}

/** Opt in only for queries with known sort fields. Other sources reset on every snapshot. */
export function usePagedCollection<T>(source: Query<DocumentData> | null, read: (id: string, data: DocumentData) => T | null, order?: PageOrder) {
 const sessionRevision = useSessionRevision();
 const reader = useRef(read);
 useEffect(() => { reader.current = read; }, [read]);
 const currentSource = useRef(source);
 const stopListening = useRef<(() => void) | null>(null);
 const epoch = useRef(0), busy = useRef(false);
 const seenIds = useRef(new Set<string>());
 const cursor = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
 const [items, setItems] = useState<T[]>([]);
 const [activeSource, setActiveSource] = useState(source);
 const [loading, setLoading] = useState(Boolean(source)), [hasMore, setHasMore] = useState(false);
 const [error, setError] = useState<FirestorePermissionError | null>(null);
 const [pageError, setPageError] = useState<FirestorePermissionError | null>(null);
 const [retryEpoch, setRetryEpoch] = useState(0);
 const [invalidRecords, setInvalidRecords] = useState(0);
 const report = useCallback((cause: unknown) => {
  const problem = new FirestorePermissionError({ path: 'paged-collection', operation: 'list' }, cause);
  errorEmitter.emit('permission-error', problem);
  return problem;
 }, []);
 // A terminal error invalidates both the head and every outstanding continuation.
 const failChain = useCallback((problem: FirestorePermissionError) => {
  epoch.current++;
  stopListening.current?.();
  stopListening.current = null;
  cursor.current = null;
  seenIds.current.clear();
  busy.current = false;
  setPageError(null);
  setError(problem);
  setItems([]);
  setHasMore(false);
  setLoading(false);
  setInvalidRecords(0);
 }, []);
 const decode = useCallback((docs: QueryDocumentSnapshot<DocumentData>[]) => docs.flatMap(doc => {
  try {
   const item = reader.current(doc.id, doc.data());
   if (item !== null) return [item];
  } catch { /* One malformed record must not abort the rest of a page. */ }
  report({ code: 'data-loss' }); return [];
 }), [report]);
 useEffect(() => {
  const lifecycle = epoch;
  const generation = ++lifecycle.current;
  currentSource.current = source;
  setActiveSource(source);
  setPageError(null);
  busy.current = false; cursor.current = null; seenIds.current.clear(); setItems([]); setHasMore(false); setLoading(!!source); setError(null); setInvalidRecords(0);
  if (!source) return;
  let head: { identity: string; valid: number; invalid: number } | undefined;
  const timer = setTimeout(() => {
   if (generation === epoch.current) { setError(report({ code: 'deadline-exceeded' })); setLoading(false); setHasMore(false); }
  }, 15000);
  const unsubscribe = onSnapshot(query(source, limit(PAGE_SIZE)), { includeMetadataChanges: true }, snapshot => {
   // A cache-only head cannot establish membership or invalidate server-confirmed pages.
   if (snapshot.metadata?.fromCache || snapshot.metadata?.hasPendingWrites) return;
   clearTimeout(timer);
   if (generation !== epoch.current) return;
   // The Firestore docs getter materializes the entire page on each access.
   const docs = snapshot.docs;
   const items = decode(docs);
   const invalid = snapshot.size - items.length;
   const previous = head;
   const identity = order ? pageIdentity(docs, order) : undefined;
   head = identity === undefined ? undefined : { identity, valid: items.length, invalid };
   setError(null);
   if (previous && previous.identity === identity && cursor.current) {
    setItems(all => all.length === previous.valid ? items : [...items, ...all.slice(previous.valid)]);
    setInvalidRecords(count => count - previous.invalid + invalid);
    return;
   }
   setPageError(null);
   cursor.current = docs[docs.length - 1] ?? null;
   seenIds.current = new Set(docs.map(doc => doc.id));
   busy.current = false;
   setItems(items);
   setInvalidRecords(invalid);
   setHasMore(snapshot.size === PAGE_SIZE);
   setLoading(false);
  }, cause => {
   clearTimeout(timer);
   if (generation === lifecycle.current) failChain(report(cause));
  });
  const listener = stopListening;
  if (generation === lifecycle.current) listener.current = unsubscribe;
  else unsubscribe();
  return () => {
   clearTimeout(timer);
   lifecycle.current++;
   listener.current?.();
   listener.current = null;
  };
 }, [source, order, decode, report, failChain, retryEpoch, sessionRevision]);
 const retry = useCallback(() => setRetryEpoch(value => value + 1), []);
 const loadMore = useCallback(async () => {
  if (!source || currentSource.current !== source || !cursor.current || busy.current || !hasMore) return;
  const generation = epoch.current, anchor = cursor.current, seen = seenIds.current;
  busy.current = true; setLoading(true); setPageError(null);
  try {
   let timer: ReturnType<typeof setTimeout> | undefined;
   const snapshot = await Promise.race([getDocs(query(source, startAfter(anchor), limit(PAGE_SIZE))), new Promise<never>((_, reject) => { timer = setTimeout(() => reject({ code: 'deadline-exceeded' }), 15000); })]).finally(() => clearTimeout(timer));
   // Ignore continuations invalidated by a source, membership or sort-key change.
   if (generation !== epoch.current || seen !== seenIds.current || cursor.current !== anchor) return;
   if (snapshot.metadata?.fromCache || snapshot.metadata?.hasPendingWrites) throw { code: 'unavailable' };
   const docs = snapshot.docs;
   cursor.current = docs[docs.length - 1] ?? anchor;
   const unseen = docs.filter(doc => !seenIds.current.has(doc.id));
   unseen.forEach(doc => seenIds.current.add(doc.id));
   const additions = decode(unseen);
   setInvalidRecords(previous => previous + unseen.length - additions.length);
   if (additions.length) setItems(previous => previous.concat(additions));
   setHasMore(snapshot.size === PAGE_SIZE);
  } catch (cause) {
   if (generation !== epoch.current || seen !== seenIds.current || cursor.current !== anchor) return;
   const problem = report(cause);
   if (problem.code === 'FIRESTORE-TIMEOUT' || problem.code === 'FIRESTORE-UNAVAILABLE') {
    setPageError(problem);
   } else {
    failChain(problem);
   }
  }
  finally { if (generation === epoch.current && seen === seenIds.current) { busy.current = false; setLoading(false); } }
 }, [source, hasMore, decode, report, failChain]);
 // A newly enabled reader must not briefly expose the previous query's empty state or rows.
 if (activeSource !== source) return { items: [], loading: Boolean(source), hasMore: false, loadMore, error: null, retry, invalidRecords: 0 };
 return { items, loading, hasMore, loadMore, error, pageError, retry, invalidRecords };
}
