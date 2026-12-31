import { z } from 'zod';
export type RoadmapChecks = Record<string, Record<string, boolean>>;
const schema = z.record(z.string(), z.record(z.string(), z.boolean()));
export const roadmapStorageKey = (uid: string) => `shark_roadmap_checks:v2:${uid}`;
/**
 * Non-destructive legacy policy: neither the unscoped key nor v1 account keys
 * are imported, overwritten, or removed. Their localized topics/indices cannot
 * prove task identity (or, for the unscoped key, account ownership). V2 starts
 * empty; old bytes remain available for an explicit, user-reviewed recovery.
 */
export function readRoadmapChecks(uid: string | undefined): RoadmapChecks {
  return uid ? tryReadRoadmapChecks(uid) ?? {} : {};
}

// Only a missing entry is safe to initialize. Never merge into a failed read.
export function tryReadRoadmapChecks(uid: string): RoadmapChecks | null {
  try {
    const raw = localStorage.getItem(roadmapStorageKey(uid));
    if (raw === null) return {};
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch { return null; }
}
export function writeRoadmapChecks(uid: string | undefined, checks: RoadmapChecks): boolean {
  if (!uid) return false;
  try { localStorage.setItem(roadmapStorageKey(uid), JSON.stringify(checks)); return true; }
  catch { return false; }
}
