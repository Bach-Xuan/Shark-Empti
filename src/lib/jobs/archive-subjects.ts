import 'server-only';
import type { DocumentData } from 'firebase-admin/firestore';
import { exportValue } from '../export-value';
import { digest } from './crypto';

const maxSubjects = 512;
const identityFields = ['authorId', 'userId', 'actorId', 'hiddenBy', 'decidedBy', 'reporterId', 'uid', 'ownerUid'];
export const archiveCollections = ['_moderationArchives', '_arenaLegacyBackups'];
export const subjectField = 'deletionSubjectsV1';
export const coverageMarker = 'v1';
export const overflowMarker = 'overflow';

function isMap(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

// Index exactly the identity fields visited by anonymization, at any depth.
// An overflow row must be considered for every deletion.
function collect(value: unknown, subjects: Set<string>, limit: number) {
  if (subjects.size > limit) return;
  if (Array.isArray(value)) {
    for (const child of value) collect(child, subjects, limit);
  } else if (isMap(value)) {
    for (const field of identityFields) {
      const id = value[field];
      if (typeof id === 'string') subjects.add(id);
    }
    if (Array.isArray(value.likedBy)) {
      for (const id of value.likedBy) {
        if (typeof id === 'string') subjects.add(id);
        if (subjects.size > limit) return;
      }
    }
    for (const child of Object.values(value)) collect(child, subjects, limit);
  }
}

export function archiveSubjects(data: unknown, limit = Infinity) {
  const subjects = new Set<string>();
  collect(data, subjects, limit);
  return subjects;
}

export function indexedArchive(data: DocumentData): DocumentData {
  const { [subjectField]: _previous, ...archive } = data;
  // Include legacy top-level fields in the size guard, not just the snapshot.
  if (Buffer.byteLength(JSON.stringify(exportValue(archive))) > 850_000) return archive;
  const subjects = archiveSubjects(archive, maxSubjects);
  const keys = subjects.size > maxSubjects ? [overflowMarker] : [...subjects].map(digest).sort();
  return { ...archive, [subjectField]: [coverageMarker, ...keys] };
}

/** Preserve Firestore values and schema shape in retained contributions and archives. */
export function anonymizeContributions(value: unknown, deleted: ReadonlySet<string>): unknown {
  if (Array.isArray(value)) return value.map(item => anonymizeContributions(item, deleted));
  if (!isMap(value)) return value;
  const record = { ...value };
  for (const field of identityFields) {
    const owner = record[field];
    if (typeof owner !== 'string' || !deleted.has(owner)) continue;
    record[field] = '__deleted__';
    if (field === 'authorId' || field === 'userId') {
      const prefix = field === 'authorId' ? 'author' : 'user';
      if (Object.hasOwn(record, prefix + 'Name')) record[prefix + 'Name'] = 'Former member';
      if (Object.hasOwn(record, prefix + 'Photo')) record[prefix + 'Photo'] = '';
    }
  }
  if (Array.isArray(record.likedBy)) {
    const remaining = record.likedBy.filter(member => typeof member !== 'string' || !deleted.has(member));
    if (remaining.length !== record.likedBy.length) {
      record.likedBy = remaining;
      record.likesCount = remaining.length;
    }
  }
  for (const [key, child] of Object.entries(record)) record[key] = anonymizeContributions(child, deleted);
  return record;
}
