import 'server-only';
import { Client, Receiver, QstashError } from '@upstash/qstash';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '../firebase-admin';
import { ApiError } from '../server-api';
import { fixtureOrigin, jobSecret, JOB_LIMITS, requireJobs, requireRetention } from './config';
import { canProcessJob, readJob, type JobMessage } from './types';

export async function verifyJobSignature(body: string, signature: string | null) {
  const config = requireRetention();
  if (!signature) throw new ApiError('AUTH-FORBIDDEN', 403, 'Job authorization is required.');
  try {
    const valid = await new Receiver({ currentSigningKey: jobSecret('QSTASH_CURRENT_SIGNING_KEY'), nextSigningKey: jobSecret('QSTASH_NEXT_SIGNING_KEY') })
      .verify({ body, signature, url: config.workerUrl });
    if (!valid) throw new Error('Invalid signature');
  } catch { throw new ApiError('AUTH-FORBIDDEN', 403, 'Job authorization is invalid.'); }
}

async function deferOrStop(transaction: import('firebase-admin/firestore').Transaction,
  ref: import('firebase-admin/firestore').DocumentReference, job: ReturnType<typeof readJob>, nextRunAtMs: number) {
  let interrupted = job.kind === 'backup' && job.cursor.phase > 0;
  if (job.kind === 'backup') {
    const maintenance = getAdminDb().collection('_serviceState').doc('maintenance');
    const state = await transaction.get(maintenance);
    if (state.get('jobId') === ref.id) {
      interrupted = true;
      transaction.update(maintenance, { active: false, jobId: FieldValue.delete() });
    }
  }
  transaction.update(ref, { status: interrupted ? 'failed' : 'waiting_quota', nextRunAtMs,
    updatedAtMs: Date.now(), errorCode: 'ACCOUNT-JOBS-QUOTA' });
}

/** Reserve all possible deliveries before publish; ambiguous failures keep credit spent. */
export async function enqueueJob(jobId: string): Promise<boolean> {
  const config = requireJobs();
  const db = getAdminDb();
  const jobRef = db.collection('_accountJobs').doc(jobId);
  const reservedAt = await db.runTransaction(async transaction => {
    const snapshot = await transaction.get(jobRef);
    if (!snapshot.exists) return null;
    const job = readJob(snapshot.data());
    const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
    if (!canProcessJob(job, config.environment, now) || job.nextRunAtMs > now) return null;
    const budgetRef = db.collection('_jobBudgets').doc(config.environment + '_' + day);
    const budget = await transaction.get(budgetRef);
    if (!canProcessJob(job, config.environment, Date.now())) return null;
    const reserved = budget.get('reserved') ?? 0;
    if (!Number.isSafeInteger(reserved) || reserved + JOB_LIMITS.retries + 1 > config.deliveryBudget) {
      const tomorrow = Date.parse(day + 'T00:00:00Z') + 86_400_000;
      await deferOrStop(transaction, jobRef, job, tomorrow);
      return null;
    }
    transaction.set(budgetRef, { reserved: reserved + JOB_LIMITS.retries + 1, expiresAt: new Date(now + JOB_LIMITS.backupLifetimeMs) });
    transaction.update(jobRef, { status: 'queued', lease: FieldValue.delete(), nextRunAtMs: now + JOB_LIMITS.leaseMs });
    return now;
  });
  if (reservedAt === null) return false;
  const message: JobMessage = { jobId, environment: config.environment };
  try {
    const client = new Client({ token: jobSecret('QSTASH_TOKEN'), retry: false,
      ...(fixtureOrigin() ? { baseUrl: fixtureOrigin() + '/qstash' } : {}), enableTelemetry: false });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        client.publishJSON({ url: config.workerUrl, body: message, retries: JOB_LIMITS.retries, timeout: '25s', deduplicationId: jobId + ':' + reservedAt }),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Queue publish deadline')), 5_000); }),
      ]);
    } finally { clearTimeout(timer); }
    return true;
  } catch (error) {
    if (error instanceof QstashError && error.status === 429) await db.runTransaction(async transaction => {
      const current = await transaction.get(jobRef);
      if (current.exists && current.get('status') === 'queued' && !current.get('lease')
        && current.get('nextRunAtMs') === reservedAt + JOB_LIMITS.leaseMs) {
        await deferOrStop(transaction, jobRef, readJob(current.data()), Date.now() + 3_600_000);
      }
    });
    // Durable Firestore state remains discoverable by the signed hourly sweep.
    return false;
  }
}
