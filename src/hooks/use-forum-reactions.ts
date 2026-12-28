'use client';
import { useSessionRevision } from '@/firebase/session-revision';
import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, documentId, onSnapshot, query, where, type Firestore } from 'firebase/firestore';
import { FORUM_REACTIONS_COLLECTION, forumReactionId, ownForumReactionSchema, type ForumReactionTarget } from '@/lib/community-privacy';

const logicalKey = (target: ForumReactionTarget) => JSON.stringify([target.postId, target.commentId ?? null]);
// Display order is independent of membership in a Firestore listener.
function targetSignature(targets: readonly ForumReactionTarget[]) {
  const unique = new Map<string, ForumReactionTarget>();
  for (const { postId, commentId } of targets) {
    const target = { postId, commentId };
    unique.set(logicalKey(target), target);
  }
  return JSON.stringify([...unique.keys()].sort().map(key => unique.get(key)));
}
type ReactionState = { db: Firestore; scope: string; loading: boolean; error: boolean; liked: Set<string> };

type Group = {
  keys: string[];
  ready: boolean;
  liked: string[];
  stop?: () => void;
};

// Keep complete groups alive across appends. Repack only the partial tail and
// groups with removed members. No owner's data survives a database or UID change.
function reactionSession(db: Firestore, uid: string, publish: (value: ReactionState) => void) {
  const groups = new Set<Group>();
  const hashes = new Map<string, Promise<string>>();
  let scope = '';
  let timer: ReturnType<typeof setTimeout> | undefined;

  function remove(group: Group) {
    groups.delete(group);
    group.stop?.();
  }
  function close() {
    clearTimeout(timer);
    timer = undefined;
    groups.forEach(remove);
    hashes.clear();
  }
  function fail() {
    close();
    publish({ db, scope, loading: false, error: true, liked: new Set() });
  }
  function notify() {
    const loading = [...groups].some(group => !group.ready);
    if (!loading) {
      clearTimeout(timer);
      timer = undefined;
    } else if (timer === undefined) timer = setTimeout(fail, 15_000);
    const liked = new Set([...groups].flatMap(group => group.liked));
    publish({ db, scope, loading, error: false, liked });
  }
  async function subscribe(group: Group, selected: Map<string, ForumReactionTarget>) {
    const ids = await Promise.all(group.keys.map(key => hashes.get(key)!));
    if (!groups.has(group)) return;
    const members = new Map(ids.map((id, i) => [id, selected.get(group.keys[i])!]));
    const source = query(collection(db, 'users', uid, FORUM_REACTIONS_COLLECTION), where(documentId(), 'in', ids));
    const stop = onSnapshot(source, { includeMetadataChanges: true }, snapshot => {
      if (!groups.has(group)) return;
      if (snapshot.metadata.fromCache) {
        group.ready = false;
        notify();
        return;
      }
      const likes: string[] = [];
      for (const document of snapshot.docs) {
        const target = members.get(document.id);
        const parsed = ownForumReactionSchema.safeParse(document.data());
        if (!target || !parsed.success || parsed.data.postId !== target.postId || parsed.data.commentId !== target.commentId) {
          fail();
          return;
        }
        likes.push(logicalKey(target));
      }
      group.liked = likes;
      group.ready = true;
      if ([...groups].every(item => item.ready)) notify();
    }, () => { if (groups.has(group)) fail(); });
    if (groups.has(group)) group.stop = stop;
    else stop();
  }
  function update(nextScope: string, targets: ForumReactionTarget[]) {
    scope = nextScope;
    const selected = new Map(targets.map(target => [logicalKey(target), target]));
    const pending = new Set(selected.keys());
    for (const group of groups) {
      if (group.keys.length === 30 && group.keys.every(key => selected.has(key))) {
        group.keys.forEach(key => pending.delete(key));
      } else remove(group);
    }
    for (const key of hashes.keys()) if (!selected.has(key)) hashes.delete(key);
    if ([...groups].every(group => group.ready)) {
      clearTimeout(timer);
      timer = undefined;
    }
    const keys = [...pending];
    for (const key of keys) if (!hashes.has(key)) hashes.set(key, forumReactionId(selected.get(key)!));
    for (let i = 0; i < keys.length; i += 30) {
      const group: Group = { keys: keys.slice(i, i + 30), ready: false, liked: [] };
      groups.add(group);
      void subscribe(group, selected).catch(() => { if (groups.has(group)) fail(); });
    }
    notify();
  }
  return { update, close };
}

export function useForumReactions(db: Firestore | null, uid: string | undefined, targets: readonly ForumReactionTarget[]) {
  const signature = useMemo(() => targetSignature(targets), [targets]);
  const sessionRevision = useSessionRevision();
  const [revision, setRevision] = useState(0);
  const scope = JSON.stringify([uid ?? null, signature, revision, sessionRevision]);
  const [state, setState] = useState<ReactionState | null>(null);
  const session = useRef<ReturnType<typeof reactionSession> | null>(null);
  useEffect(() => {
    setState(null);
    if (!db || !uid) return;
    const active = reactionSession(db, uid, setState);
    session.current = active;
    return () => { active.close(); session.current = null; };
  }, [db, uid, revision, sessionRevision]);
  useEffect(() => {
    session.current?.update(scope, JSON.parse(signature));
  }, [db, scope, signature]);
  const selected = !!uid && targets.length > 0;
  const current = state && state.db === db && state.scope === scope ? state : null;
  return {
    loading: selected && !!db && (!current || current.loading), error: selected && (!db || (current?.error ?? false)),
    isLiked: (target: ForumReactionTarget) => selected && !!current?.liked.has(logicalKey(target)),
    retry: () => setRevision(value => value + 1),
  };
}
