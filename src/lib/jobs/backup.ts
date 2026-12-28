import 'server-only';
import { getAdminAuth, getAdminDb } from '../firebase-admin';
import { exportValue } from '../export-value';
import { ApiError } from '../server-api';
import { digest } from './crypto';
import { JOB_LIMITS } from './config';
import { inventoryPage } from './inventory';
import { assertJobLease } from './store';
import { PrivateJobStorage } from './storage';
import type { JobCursor, JobRecord, StepResult } from './types';

const WINDOW_MS = 5 * 60_000;
const EXCLUDED_CONTROL_COLLECTIONS = new Set(['_jobWorkerState', '_serviceState', '_sessionAccess']);
async function part(id: string, job: JobRecord, data: unknown, records: number) {
  const bytes = Buffer.from(JSON.stringify(data));
  return new PrivateJobStorage().put('backups/' + id + '/' + digest(bytes) + '.enc', bytes, records, job.expiresAtMs);
}
// Visit children before the next page of their parent. A token is tied to
// its collection path even when several small pages share a checkpoint.
export async function backupInventory(cursor: JobCursor) {
  const collections = cursor.collections!.slice(cursor.collectionIndex ?? 0);
  const paths = [...(cursor.pending ?? [])];
  const tokens = new Map(cursor.resumes?.map(({ path, token }) => [path, token]));
  if (cursor.after && collections.length) tokens.set(collections[0], cursor.after);
  const started = Date.now();
  for (let page = 0; !cursor.pending?.length && collections.length && page < 12; page++) {
    const path = collections[0];
    const batch = await inventoryPage(path, tokens.get(path), 100 - paths.length);
    paths.push(...batch.paths);
    if (batch.after) {
      tokens.set(path, batch.after);
      break;
    }
    tokens.delete(path);
    collections.shift();
    if (paths.length === 100 || Date.now() - started > 4000) break;
  }
  const resumes = Array.from(tokens, ([path, token]) => ({ path, token }));
  return { paths, resumes, collections };
}

export async function backupStep(id: string, job: JobRecord): Promise<StepResult> {
  const db = getAdminDb(), maintenance = db.collection('_serviceState').doc('maintenance');
  if (job.cursor.phase === 0) {
    await db.runTransaction(async transaction => {
      await assertJobLease(transaction, id, job);
      const previous = await transaction.get(maintenance);
      const sameWindow = previous.get('jobId') === id;
      if (sameWindow && previous.get('expiresAtMs') <= Date.now()) throw new ApiError('APP-DATA-INVALID', 409, 'The consistent backup window expired.');
      transaction.set(maintenance, { active: true, jobId: id, expiresAtMs: sameWindow ? previous.get('expiresAtMs') : Date.now() + WINDOW_MS });
    });
    const collections = (await db.listCollections()).map(collection => collection.path).filter(name => !EXCLUDED_CONTROL_COLLECTIONS.has(name));
    return { cursor: { phase: 1, collections, collectionIndex: 0 }, processed: 0 };
  }
  const state = await maintenance.get();
  if (state.get('active') !== true || state.get('jobId') !== id || state.get('expiresAtMs') <= Date.now()) throw new ApiError('APP-DATA-INVALID', 409, 'The consistent backup window expired.');
  if (job.cursor.phase === 1) {
    const inventory = await backupInventory(job.cursor);
    const { collections } = inventory;
    // Read only what the current part is likely to fit. Never advance past a
    // document we did not export, including missing parents with descendants.
    const snapshots = [];
    const documents = [];
    let bytes = 0, consumed = 0;
    let readBatch = job.cursor.readBatch ?? JOB_LIMITS.pageSize;
    const started = Date.now();
    while (consumed < inventory.paths.length) {
      const paths = inventory.paths.slice(consumed, consumed + readBatch);
      const batch = await db.getAll(...paths.map(path => db.doc(path)));
      let overflow = false;
      for (const document of batch) {
        if (document.ref.path !== '_accountJobs/' + id && document.exists) {
          const item = { path: document.ref.path, data: exportValue(document.data()) };
          const length = Buffer.byteLength(JSON.stringify(item));
          if (bytes + length > JOB_LIMITS.partBytes && consumed) {
            readBatch = Math.max(1, Math.min(readBatch, Math.floor(JOB_LIMITS.partBytes / length)));
            overflow = true;
            break;
          }
          if (length > JOB_LIMITS.objectBytes - 1000) throw new ApiError('APP-EXPORT-LIMIT', 413, 'A backup record exceeds its bounded capacity.');
          documents.push(item);
          bytes += length;
        }
        snapshots.push(document);
        consumed++;
      }
      if (overflow || bytes >= JOB_LIMITS.partBytes || Date.now() - started >= 4000) break;
      const average = bytes / Math.max(1, documents.length);
      const remaining = Math.floor((JOB_LIMITS.partBytes - bytes) / Math.max(1, average));
      if (!remaining) break;
      readBatch = Math.min(25, remaining);
    }
    // Include missing parents. Their descendants may still be present.
    const descendants = new Set<string>();
    for (let start = 0; start < consumed; start += 8) {
      const batch = snapshots.slice(start, Math.min(start + 8, consumed))
        .filter(doc => doc.ref.path !== '_accountJobs/' + id);
      for (const children of await Promise.all(batch.map(doc => doc.ref.listCollections()))) {
        for (const child of children) descendants.add(child.path);
      }
    }
    collections.unshift(...descendants);
    if (collections.length > 2000 || inventory.resumes.length > 100) throw new ApiError('APP-EXPORT-LIMIT', 413, 'Backup inventory exceeds its bounded capacity.');
    const pending = inventory.paths.slice(consumed);
    return { cursor: pending.length || collections.length ? { phase: 1, collections, collectionIndex: 0,
      ...(inventory.resumes.length ? { resumes: inventory.resumes } : {}), ...(pending.length ? { pending, readBatch } : {}) } : { phase: 2 },
      processed: documents.length, ...(documents.length ? { artifact: await part(id, job, { kind: 'firestore', documents }, documents.length) } : {}) };
  }
  if (job.cursor.phase === 2) {
    const result = await getAdminAuth().listUsers(100, job.cursor.after);
    if (result.users.some(user => user.providerData.some(provider => provider.providerId !== 'google.com'))) throw new ApiError('APP-DATA-INVALID', 409, 'A backup strategy for this identity provider is required.');
    // exportUsers password hashes/salts are intentionally never requested or stored.
    const users = result.users.map(user => ({ uid: user.uid, email: user.email ?? null, emailVerified: user.emailVerified, displayName: user.displayName ?? null,
      photoURL: user.photoURL ?? null, disabled: user.disabled, customClaims: user.customClaims ?? {}, providers: user.providerData.map(provider => provider.toJSON()), metadata: user.metadata.toJSON() }));
    return { cursor: result.pageToken ? { phase: 2, after: result.pageToken } : { phase: 3 }, processed: users.length,
      ...(users.length ? { artifact: await part(id, job, { kind: 'auth', users }, users.length) } : {}) };
  }
  const artifact = await part(id, job, { format: 'shark-backup-v1', records: job.processed, environment: job.environment,
    writeWindowStartedAtMs: state.get('expiresAtMs') - WINDOW_MS, artifacts: job.artifacts,
    exclusions: [...EXCLUDED_CONTROL_COLLECTIONS], auth: 'Google federated identities and claims; no password credentials',
    restore: 'Isolated project only; apply the current deletion journal before enabling access.' }, 0);
  // finishStep releases the barrier atomically with the durable completion checkpoint.
  return { cursor: { phase: 4 }, processed: 0, artifact, complete: true };
}
