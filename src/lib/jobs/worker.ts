import 'server-only';
import { randomUUID } from 'node:crypto';
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { getAdminDb } from '../firebase-admin';
import { ApiError } from '../server-api';
import { claimJob, finishStep, jobIdFor } from './store';
import { exportStep, deletionStep } from './account-worker';
import { backupStep } from './backup';
import { JOB_LIMITS, requireRetention, jobsConfigured } from './config';
import { enqueueJob } from './queue';
import { PrivateJobStorage } from './storage';
import { processingExpired, readJob } from './types';

async function runStep(id: string): Promise<'light' | 'heavy' | 'stop'> {
  const job = await claimJob(id);
  if (!job) return 'stop';
  try {
    if (job.kind === 'export' && (await getAdminDb().collection('_accountLocks').doc(job.ownerUid!).get()).exists) {
      await finishStep(id, job, { cursor: job.cursor, processed: 0 }, 'APP-DATA-INVALID'); return 'stop';
    }
    const result = job.kind === 'export' ? await exportStep(id, job) : job.kind === 'deletion' ? await deletionStep(id, job) : await backupStep(id, job);
    await finishStep(id, job, result);
    if (result.complete) return 'stop';
    // The current job is a read-only inventory entry. All other populated
    // pages, including partial storage work, retain the conservative ceiling.
    const scan = result.inventory;
    const light = !result.processed || (scan?.selfOnly && scan.scannedRecords === 1 && !scan.mutatedRecords);
    return job.kind === 'deletion' && light && !result.artifact
      && result.cursor.phase > job.cursor.phase ? 'light' : 'heavy';
  } catch (error) {
    if (error instanceof ApiError && error.code === 'ACCOUNT-JOB-LEASE') return 'stop';
    const code = error instanceof ApiError ? error.code : 'ACCOUNT-JOB-RETRY';
    await finishStep(id, job, { cursor: job.cursor, processed: 0 }, code);
    console.warn(JSON.stringify({ event: 'account-job-step', jobId: id, environment: job.environment, code }));
    return 'stop';
  }
}

export async function runJob(id: string) {
  const started = Date.now();
  let limit: number = JOB_LIMITS.stepsPerInvocation;
  let longest = 0;
  for (let step = 0; step < limit; step++) {
    const before = Date.now();
    const outcome = await runStep(id);
    if (outcome === 'stop') return;
    if (outcome === 'heavy') limit = 2;
    const now = Date.now();
    longest = Math.max(longest, now - before);
    if (now - started + longest >= JOB_LIMITS.stepMs) break;
  }
  await enqueueJob(id);
}

const workerLeaseRef = () => getAdminDb().collection('_jobWorkerState').doc('lease');
async function maintenanceTransaction<T>(leaseId: string, operation: (transaction: Transaction) => Promise<T> | T) {
  return getAdminDb().runTransaction(async transaction => {
    const lease = await transaction.get(workerLeaseRef());
    if (lease.get('id') !== leaseId || lease.get('expiresAtMs') <= Date.now()) throw new ApiError('ACCOUNT-JOB-LEASE', 409, 'The maintenance lease expired.');
    return operation(transaction);
  });
}
async function cleanExpiredRecords(leaseId: string, now: number) {
  const db = getAdminDb();
  const collections = ['_aiGenerations', '_arenaSessions', '_requestReceipts', '_requestBudgets', '_aiQuota', '_accountRequests', '_accountLocks', '_jobBudgets'];
  const progressRef = db.collection('_serviceState').doc('retention');
  const previousProgress = await progressRef.get();
  const progress = previousProgress.get('collectionIndex');
  const start = Number.isSafeInteger(progress) && progress >= 0 ? progress % collections.length : 0;
  const kinds = ['export', 'backup', 'deletion'] as const;
  const previousKind = previousProgress.get('jobKindIndex');
  const kindStart = Number.isSafeInteger(previousKind) && previousKind >= 0 ? previousKind % kinds.length : 0;
  const queue = collections.map((_, i) => collections[(start + i) % collections.length]);
  const stats: Record<string, { inspected: number; removed: number; oldestExpiredAtMs: number | null; more: boolean }> = {};
  const deadline = Date.now() + JOB_LIMITS.retentionMs;
  let removed = 0, inspected = 0;
  // Give each collection a turn before spending unused capacity on busy ones.
  while (queue.length && inspected < JOB_LIMITS.retentionRecords && Date.now() < deadline) {
    const name = queue.shift()!;
    const take = Math.min(JOB_LIMITS.retentionBatch, JOB_LIMITS.retentionRecords - inspected);
    const expired = await db.collection(name).where('expiresAt', '<=', new Date(now))
      .orderBy('expiresAt').select('expiresAt').limit(take + 1).get();
    const candidates = expired.docs.slice(0, take);
    const deleted = candidates.length ? await maintenanceTransaction(leaseId, async transaction => {
      const current = await transaction.getAll(...candidates.map(document => document.ref), { fieldMask: ['expiresAt'] });
      let count = 0;
      for (const document of current) {
        const expiry = document.get('expiresAt');
        if (document.exists && typeof expiry?.toMillis === 'function' && expiry.toMillis() <= now) {
          transaction.delete(document.ref);
          count++;
        }
      }
      return count;
    }) : 0;
    inspected += candidates.length;
    removed += deleted;
    const next = expired.docs[take];
    stats[name] = {
      inspected: (stats[name]?.inspected ?? 0) + candidates.length,
      removed: (stats[name]?.removed ?? 0) + deleted,
      oldestExpiredAtMs: next?.get('expiresAt')?.toMillis() ?? null,
      more: !!next,
    };
    if (next) queue.push(name);
  }
  const checkpoint = {
    collectionIndex: (start + 1) % collections.length, jobKindIndex: (kindStart + 1) % kinds.length,
    lastSweepAtMs: Date.now(), inspected, removed, stats, pendingCollections: queue,
  };
  await maintenanceTransaction(leaseId, transaction => {
    transaction.set(progressRef, checkpoint, { mergeFields: Object.keys(checkpoint) });
  });
  if (queue.length) console.warn(JSON.stringify({ event: 'retention-backlog', inspected, removed, pendingCollections: queue }));
  const journals = await db.collection('_deletionJournal').where('expiresAt', '<=', new Date(now)).limit(10).get();
  for (const journal of journals.docs) await maintenanceTransaction(leaseId, async transaction => {
    const [current, lock] = await Promise.all([transaction.get(journal.ref), transaction.get(db.collection('_accountLocks').doc(journal.id))]);
    const expiry = current.get('expiresAt');
    if (!lock.exists && typeof expiry?.toMillis === 'function' && expiry.toMillis() <= now) transaction.delete(journal.ref);
  });
  if (!jobsConfigured()) return removed;
  // Expired backups enter artifact cleanup. Export owners retain a failure receipt.
  const pending = await db.collection('_accountJobs').where('kind', 'in', ['export', 'backup'])
    .where('status', 'in', ['queued', 'running', 'waiting_quota']).where('expiresAtMs', '<=', now).orderBy('expiresAtMs').limit(20).get();
  for (const snapshot of pending.docs) await maintenanceTransaction(leaseId, async transaction => {
    const current = await transaction.get(snapshot.ref);
    if (!current.exists) return;
    const job = readJob(current.data());
    if (!['queued', 'running', 'waiting_quota'].includes(job.status) || !processingExpired(job, now) || (job.lease?.expiresAtMs ?? 0) > now) return;
    transaction.update(snapshot.ref, { status: 'failed', errorCode: 'ACCOUNT-JOB-EXPIRED', lease: FieldValue.delete(),
      updatedAtMs: now, ...(job.kind === 'export' ? { expiresAtMs: now + JOB_LIMITS.exportLifetimeMs, expiresAt: new Date(now + JOB_LIMITS.exportLifetimeMs) } : {}) });
  });
  // Query terminal states only, and rotate kinds so pending deletion locks and a
  // large export cannot starve unrelated receipts/backups. Part cleanup resumes.
  let objectBudget = 20;
  let jobBudget = 20;
  const storage = new PrivateJobStorage();
  for (let offset = 0; offset < kinds.length && jobBudget && objectBudget; offset++) {
    const kind = kinds[(kindStart + offset) % kinds.length];
    const statuses = kind === 'export' ? ['ready', 'failed'] : kind === 'backup' ? ['completed', 'failed'] : ['completed'];
    const expiredJobs = await db.collection('_accountJobs').where('kind', '==', kind).where('status', 'in', statuses)
      .where('expiresAtMs', '<=', now).orderBy('expiresAtMs').limit(jobBudget).get();
    jobBudget -= expiredJobs.size;
    for (const snapshot of expiredJobs.docs) {
      const job = readJob(snapshot.data());
      if ((job.lease?.expiresAtMs ?? 0) > now) continue;
      const selected = job.artifacts.slice(0, objectBudget);
      for (const artifact of selected) await storage.remove({ fileId: artifact.fileId, fileName: artifact.name });
      objectBudget -= selected.length;
      await maintenanceTransaction(leaseId, transaction => {
        if (selected.length < job.artifacts.length) transaction.update(snapshot.ref, { artifacts: job.artifacts.slice(selected.length) });
        else transaction.delete(snapshot.ref);
      });
      if (!objectBudget) break;
    }
  }
  await storage.removeExpired();
  return removed;
}

async function dispatchDue(now: number) {
  const db = getAdminDb();
  const due = db.collection('_accountJobs').where('status', 'in', ['queued', 'waiting_quota', 'running'])
    .where('nextRunAtMs', '<=', now).orderBy('nextRunAtMs');
  const deletions = await due.where('kind', '==', 'deletion').limit(5).get();
  const ids = new Set(deletions.docs.map(document => document.id));
  if (ids.size < 5) {
    const oldest = await due.limit(5).get();
    for (const document of oldest.docs) {
      if (ids.size === 5) break;
      ids.add(document.id);
    }
  }
  for (const id of ids) await enqueueJob(id);
}

/** Signed hourly scheduler; cleanup and business jobs share one fenced worker. */
export async function maintenanceSweep() {
  const config = requireRetention(), db = getAdminDb(), now = Date.now();
  const maintenance = db.collection('_serviceState').doc('maintenance');
  const leaseId = randomUUID();
  const admission = await db.runTransaction(async transaction => {
    const [state, lease] = await transaction.getAll(maintenance, workerLeaseRef());
    const clock = Date.now();
    if (state.get('active') === true && state.get('expiresAtMs') > clock) {
      const owner = state.get('jobId');
      if (!jobsConfigured() || typeof owner !== 'string') return { admitted: false };
      const backup = await transaction.get(db.collection('_accountJobs').doc(owner));
      if (backup.get('kind') !== 'backup' || backup.get('environment') !== config.environment) return { admitted: false };
      const job = readJob(backup.data());
      if (!processingExpired(job, clock) && !['failed', 'completed'].includes(job.status)) return { admitted: false, resume: owner };
      if ((job.lease?.expiresAtMs ?? 0) > clock || lease.get('expiresAtMs') > clock) return { admitted: false };
      transaction.update(maintenance, { active: false, jobId: FieldValue.delete() });
    }
    if (lease.get('expiresAtMs') > clock) return { admitted: false };
    transaction.set(workerLeaseRef(), { id: leaseId, jobId: 'maintenance', expiresAtMs: clock + JOB_LIMITS.leaseMs });
    return { admitted: true };
  });
  if (!admission.admitted) {
    if (admission.resume) await enqueueJob(admission.resume);
    return { removed: 0 };
  }
  let removed = 0;
  try {
    removed = await cleanExpiredRecords(leaseId, now);
    if (jobsConfigured() && process.env.ACCOUNT_BACKUPS_ENABLED === 'true') {
      const id = jobIdFor('backup:' + config.environment + ':' + new Date(now).toISOString().slice(0, 10));
      await maintenanceTransaction(leaseId, async transaction => {
        const ref = db.collection('_accountJobs').doc(id), snapshot = await transaction.get(ref);
        if (!snapshot.exists) transaction.create(ref, { kind: 'backup', status: 'queued', environment: config.environment, cursor: { phase: 0 }, artifacts: [], processed: 0,
          createdAtMs: now, updatedAtMs: now, expiresAtMs: now + JOB_LIMITS.backupLifetimeMs, expiresAt: new Date(now + JOB_LIMITS.backupLifetimeMs), nextRunAtMs: now });
      });
    }
  } catch {
    // Storage/cleanup failure must not prevent independent deletion work resuming.
    console.warn(JSON.stringify({ event: 'account-maintenance', environment: config.environment, code: 'ACCOUNT-MAINTENANCE-RETRY' }));
  } finally {
    await db.runTransaction(async transaction => {
      const lease = await transaction.get(workerLeaseRef());
      if (lease.get('id') === leaseId) transaction.delete(workerLeaseRef());
    });
  }
  // Publish after releasing the lease so an immediate delivery can claim its job.
  if (jobsConfigured()) await dispatchDue(now);
  return { removed };
}
