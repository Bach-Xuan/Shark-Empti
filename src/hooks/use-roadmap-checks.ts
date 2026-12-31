'use client';
import { useEffect, useRef, useState } from 'react';
import { roadmapStorageKey, tryReadRoadmapChecks, writeRoadmapChecks, type RoadmapChecks } from '@/lib/roadmap-storage';

const changedEvent = 'shark-roadmap-changed';
type Change = { key: string; sender: symbol };
const emptyChecks: RoadmapChecks = Object.freeze({});
export function useRoadmapChecks(uid: string | undefined) {
  const sender = useRef(Symbol());
  const [snapshot, setSnapshot] = useState<{ uid?: string; checks: RoadmapChecks }>({ checks: {} });
  useEffect(() => {
    if (!uid) return;
    const key = roadmapStorageKey(uid);
    const sync = () => {
      const checks = tryReadRoadmapChecks(uid);
      if (checks) setSnapshot({ uid, checks });
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === key) sync();
    };
    const onChange = (event: Event) => {
      const change = (event as CustomEvent<Change>).detail;
      if (change?.key === key && change.sender !== sender.current) sync();
    };
    sync();
    window.addEventListener('storage', onStorage);
    window.addEventListener(changedEvent, onChange);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(changedEvent, onChange);
    };
  }, [uid]);
  const toggleCheck = (topicId: string, recommendationId: string) => {
    if (!uid) return false;
    const checks = tryReadRoadmapChecks(uid);
    if (!checks) return false;
    const next = { ...checks, [topicId]: { ...checks[topicId], [recommendationId]: !checks[topicId]?.[recommendationId] } };
    if (!writeRoadmapChecks(uid, next)) return false;
    setSnapshot({ uid, checks: next });
    window.dispatchEvent(new CustomEvent<Change>(changedEvent, {
      detail: { key: roadmapStorageKey(uid), sender: sender.current },
    }));
    return true;
  };
  return { roadmapStatus: snapshot.uid === uid ? snapshot.checks : emptyChecks, toggleCheck };
}
