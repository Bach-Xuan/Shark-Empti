import { runAdmissionTransaction } from '@/lib/admission-transaction';
import { providerAvailability } from './provider-availability';
import 'server-only';
import { createHash,randomUUID } from 'node:crypto';
import { FieldValue,Timestamp,type DocumentSnapshot,type Transaction } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { ApiError, assertWritable } from '@/lib/server-api';
import { createAppError,type AppError } from '@/lib/app-error';
import { validateOnce } from './validation-cache';
import { buildAiRequest, getAiOperationDefinition } from './operation-registry';
import type { AiGenerationState,AiOperation,AiProtocolResponse } from './protocol';
import type { NormalizedAiFailure } from './openrouter';
import type { RetryDecision } from './error-classifier';
import { recordAiEvent } from './telemetry';
import { prepareRequestBudget } from '@/lib/request-budget';
import { AI_IO_LIMITS } from './config/limits';

type AttemptOrdinal = 0 | 1 | 2;
type AttemptRecord = { attempt: AttemptOrdinal; outcome: string; durationMs: number; completedAt: Timestamp };
type Reservation = { weight: number; windows: number[] };
type GenerationRecord = {
  ownerUid: string; operation: AiOperation; inputFingerprint: string; validatedInput: unknown; status: AiGenerationState; nextAttempt: 0 | 1 | 2 | 3;
  inFlight?: { attempt: AttemptOrdinal; leaseId: string; reservation?: Reservation; leaseExpiresAt: Timestamp; startedAt: Timestamp };
  attempts: AttemptRecord[]; result?: unknown; terminalError?: AppError; retryNotBefore?: Timestamp;
  createdAt: Timestamp; updatedAt: Timestamp; expiresAt: Timestamp;
};

const COLLECTION = '_aiGenerations';
const LEASE_MS = 35_000;
const RETENTION_MS = 24 * 60 * 60 * 1_000;
const WINDOW_MS = 15 * 60 * 1_000;
const USER_BUDGET = 30;
const GLOBAL_BUDGET = 300;
const ACTIVE_TTL_MS = 40_000;

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`;
  return JSON.stringify(value);
}
const fingerprint = (uid: string, operation: AiOperation, input: unknown) => createHash('sha256').update(canonical([uid, operation, input])).digest('hex');
const safeError = (failure: NormalizedAiFailure): AppError => createAppError(failure.code, failure.kind === 'configuration' ? 'The AI service is not configured.' : 'The AI request could not be completed.');

function assertGenerationLifetime(record: GenerationRecord) {
  if (!(record.expiresAt instanceof Timestamp) || record.expiresAt.toMillis() <= Date.now()) {
    throw new ApiError('APP-NOT-FOUND', 404, 'Generation was not found.');
  }
}

function response(id: string, record: GenerationRecord): AiProtocolResponse {
  return { generationId: id, state: record.status, ...(record.result !== undefined ? { data: record.result } : {}), ...(record.terminalError && ['retryable', 'failed', 'cancelled', 'cancel_requested'].includes(record.status) ? { error: record.terminalError } : {}), ...(record.status === 'running' ? { pollAfterMs: 1_000 } : {}) };
}

export async function createGeneration(id: string, uid: string, operation: AiOperation, input: unknown) {
  const db = getAdminDb();
  const ref = db.collection(COLLECTION).doc(id);
  const inputFingerprint = fingerprint(uid, operation, input);
  return runAdmissionTransaction(db, 'ai-create', async transaction => {
    const snapshot = await transaction.get(ref);
    if (snapshot.exists) {
      const current = snapshot.data() as GenerationRecord;
      if (current.ownerUid !== uid) throw new ApiError('APP-NOT-FOUND', 404, 'Generation was not found.');
      if (current.inputFingerprint !== inputFingerprint || current.operation !== operation) throw new ApiError('APP-REQUEST-CONFLICT', 409, 'Generation ID was already used with different data.');
      assertGenerationLifetime(current);
      return response(id, current);
    }
    const now = Timestamp.now();
    const commitAdmission = await prepareRequestBudget(transaction, uid, 'ai-create', Buffer.byteLength(JSON.stringify(input)), now.toMillis());
    const record: GenerationRecord = { ownerUid: uid, operation, inputFingerprint, validatedInput: input, status: 'ready', nextAttempt: 0, attempts: [], createdAt: now, updatedAt: now, expiresAt: Timestamp.fromMillis(now.toMillis() + RETENTION_MS) };
    commitAdmission();
    transaction.create(ref, record);
    return response(id, record);
  });
}

export async function getGeneration(id: string, uid: string): Promise<AiProtocolResponse> {
  const db = getAdminDb();
  const ref = db.collection(COLLECTION).doc(id);
  const settled = await runAdmissionTransaction(db, 'ai-status', async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists || snapshot.get('ownerUid') !== uid) throw new ApiError('APP-NOT-FOUND', 404, 'Generation was not found.');
    const record = snapshot.data() as GenerationRecord;
    assertGenerationLifetime(record);
    const now = Timestamp.now();
    const expired = record.inFlight && record.inFlight.leaseExpiresAt.toMillis() <= now.toMillis();
    if ((record.status === 'cancel_requested' && (!record.inFlight || expired)) || (record.status === 'running' && expired)) {
      await assertWritable(transaction, uid);
      await releaseQuota(transaction, uid, [id]);
      const nextAttempt = record.inFlight ? record.inFlight.attempt + 1 : record.nextAttempt;
      const cancelled = record.status === 'cancel_requested';
      const terminal = cancelled || nextAttempt >= 3;
      const state = cancelled ? 'cancelled' as const : terminal ? 'failed' as const : 'retryable' as const;
      const error = createAppError(cancelled ? 'AI-CANCELLED' : terminal ? 'AI-FALLBACK-EXHAUSTED' : 'AI-ATTEMPT-EXPIRED', cancelled ? 'The AI request was cancelled.' : 'The AI request could not be completed.');
      const attempts = record.inFlight ? [...record.attempts, {
        attempt: record.inFlight.attempt, outcome: 'lease_expired',
        durationMs: Math.max(0, now.toMillis() - record.inFlight.startedAt.toMillis()), completedAt: now,
      }] : record.attempts;
      transaction.update(ref, {
        status: state, terminalError: error, nextAttempt, attempts, updatedAt: now,
        inFlight: FieldValue.delete(), retryNotBefore: FieldValue.delete(),
        ...(terminal ? { validatedInput: FieldValue.delete(), result: FieldValue.delete() } : {}),
      });
      return { value: { generationId: id, state, error } satisfies AiProtocolResponse, recovered: record.operation };
    }
    return { value: response(id, record), recovered: undefined };
  });
  if (settled.recovered) recordRecovery(id, settled.recovered, settled.value.state);
  return settled.value;
}

// Emit only for the transaction that committed the state transition.
function recordRecovery(generationId: string, operation: AiOperation, state: AiGenerationState) {
  const event = { generationId, operation, state, outcome: 'lease_expired' };
  recordAiEvent({ ...event, stage: 'lease_recovered' });
  if (state === 'failed') recordAiEvent({ ...event, stage: 'generation_failed' });
}

type QuotaRecord = { windowStartMs?: number; used?: number; active?: Array<{ generationId: string; expiresAtMs: number }> };
async function reserveQuota(transaction: Transaction, uid: string, generationId: string, weight: number, nowMs: number) {
  const db = getAdminDb();
  const userRef = db.collection('_aiQuota').doc(`user_${uid}`);
  const globalRef = db.collection('_aiQuota').doc('global');
  const [userSnapshot, globalSnapshot] = await transaction.getAll(userRef, globalRef);
  const apply = (current: QuotaRecord, limit: number, concurrentLimit?: number) => {
    const reset = !current.windowStartMs || nowMs - current.windowStartMs >= WINDOW_MS;
    const used = reset ? 0 : current.used ?? 0;
    const active = (current.active ?? []).filter(item => item.expiresAtMs > nowMs && item.generationId !== generationId);
    if (concurrentLimit && active.length >= concurrentLimit) throw new ApiError('AI-CONCURRENT-LIMIT', 429, 'Too many AI generations are running.');
    if (used + weight > limit) throw new ApiError('AI-QUOTA-EXCEEDED', 429, 'AI quota is temporarily exhausted.');
    return { windowStartMs: reset ? nowMs : current.windowStartMs, used: used + weight, active: [...active, { generationId, expiresAtMs: nowMs + ACTIVE_TTL_MS }], expiresAt: Timestamp.fromMillis(nowMs + WINDOW_MS * 2) };
  };
  const user = apply(userSnapshot.data() ?? {}, USER_BUDGET, 2);
  const global = apply(globalSnapshot.data() ?? {}, GLOBAL_BUDGET);
  transaction.set(userRef, user);
  transaction.set(globalRef, global);
  return { weight, windows: [user.windowStartMs!, global.windowStartMs!] };
}

type Claim = { kind: 'claimed'; record: GenerationRecord; attempt: AttemptOrdinal; leaseId: string; cached?: ReturnType<typeof validateOnce.peek> } | { kind: 'response'; value: AiProtocolResponse };
export async function claimGeneration(id: string, uid: string): Promise<Claim> {
  const db = getAdminDb();
  const ref = db.collection(COLLECTION).doc(id);
  const claim = await runAdmissionTransaction(db, 'ai-claim', async (transaction): Promise<Claim & { recovered?: AiOperation }> => {
    await assertWritable(transaction, uid);
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists || snapshot.get('ownerUid') !== uid) throw new ApiError('APP-NOT-FOUND', 404, 'Generation was not found.');
    const record = snapshot.data() as GenerationRecord;
    assertGenerationLifetime(record);
    const now = Timestamp.now();
    if (['succeeded', 'failed', 'cancelled', 'cancel_requested'].includes(record.status)) return { kind: 'response', value: response(id, record) };
    if (record.status === 'running' && record.inFlight && record.inFlight.leaseExpiresAt.toMillis() > now.toMillis()) return { kind: 'response', value: response(id, record) };
    if (record.retryNotBefore && record.retryNotBefore.toMillis() > now.toMillis()) return { kind: 'response', value: { ...response(id, record), retryAfterMs: record.retryNotBefore.toMillis() - now.toMillis() } };
    const recoveredAttempt = record.status === 'running' && record.inFlight ? record.inFlight.attempt + 1 : record.nextAttempt;
    const recoveredAttempts = record.status === 'running' && record.inFlight
      ? [...record.attempts, { attempt: record.inFlight.attempt, outcome: 'lease_expired', durationMs: Math.max(0, now.toMillis() - record.inFlight.startedAt.toMillis()), completedAt: now }]
      : record.attempts;
    if (recoveredAttempt >= 3) {
      const terminalError = createAppError('AI-FALLBACK-EXHAUSTED', 'The AI service could not complete this request.');
      await releaseQuota(transaction, uid, [id]);
      transaction.update(ref, { status: 'failed', terminalError, attempts: recoveredAttempts, nextAttempt: 3, updatedAt: now, inFlight: FieldValue.delete(), validatedInput: FieldValue.delete() });
      return { kind: 'response', recovered: record.operation, value: { generationId: id, state: 'failed', error: terminalError } };
    }
    let cached: ReturnType<typeof validateOnce.peek>;
    if (!providerAvailability.available()) {
      if (record.operation === 'academic-validation') {
        cached = validateOnce.peek(uid, buildAiRequest(record.operation, record.validatedInput));
      }
      if (!cached) throw new ApiError('AI-PROVIDER-UNAVAILABLE', 503, 'The AI service is temporarily unavailable.');
    }
    const definition = getAiOperationDefinition(record.operation);
    const reservation = await reserveQuota(transaction, uid, id, definition.costWeight, now.toMillis());
    const attempt = recoveredAttempt as AttemptOrdinal;
    const leaseId = randomUUID();
    transaction.update(ref, { status: 'running', nextAttempt: attempt, attempts: recoveredAttempts, inFlight: { attempt, leaseId, reservation, leaseExpiresAt: Timestamp.fromMillis(now.toMillis() + LEASE_MS), startedAt: now }, updatedAt: now, retryNotBefore: FieldValue.delete() });
    return { kind: 'claimed', record, attempt, leaseId, cached };
  });
  if (claim.kind === 'response' && claim.recovered) recordRecovery(id, claim.recovered, claim.value.state);
  return claim;
}

async function releaseQuota(transaction: Transaction, uid: string, generationIds: readonly string[], refund?: Reservation) {
  const db = getAdminDb();
  const refs = [db.collection('_aiQuota').doc(`user_${uid}`), db.collection('_aiQuota').doc('global')];
  const snapshots = await Promise.all(refs.map(ref => transaction.get(ref)));
  snapshots.forEach((snapshot, index) => {
    const quota = snapshot.data() as QuotaRecord | undefined;
    const active = quota?.active ?? [];
    const remaining = active.filter(item => !generationIds.includes(item.generationId));
    if (remaining.length === active.length) return;
    // Each window rolls independently. The caller already verified owner, lease and ordinal.
    const credit = refund && quota?.windowStartMs === refund.windows[index] && (quota?.used ?? 0) >= refund.weight;
    transaction.update(refs[index], { active: remaining, ...(credit ? { used: FieldValue.increment(-refund.weight) } : {}) });
  });
}

/** The deletion worker reads this owner's page under its account lock and lease. */
export async function eraseOwnedGenerations(transaction: Transaction, uid: string, page: readonly DocumentSnapshot[]) {
  if (!page.length) return;
  if (page.some(document => document.ref.parent.path !== COLLECTION || document.get('ownerUid') !== uid)) {
    throw new ApiError('APP-DATA-INVALID', 409, 'The generation page does not belong to this account.');
  }
  await releaseQuota(transaction, uid, page.map(document => document.id));
  for (const document of page) transaction.delete(document.ref);
}

export async function finalizeGeneration(id: string, uid: string, leaseId: string, attempt: AttemptOrdinal, durationMs: number, outcome: { data: unknown } | { failure: NormalizedAiFailure; decision: RetryDecision; retryAfterMs?: number }): Promise<AiProtocolResponse> {
  const db = getAdminDb();
  const ref = db.collection(COLLECTION).doc(id);
  return runAdmissionTransaction(db, 'ai-finalize', async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists || snapshot.get('ownerUid') !== uid) throw new ApiError('APP-NOT-FOUND', 404, 'Generation was not found.');
    const record = snapshot.data() as GenerationRecord;
    assertGenerationLifetime(record);
    const now = Timestamp.now();
    if (record.inFlight?.leaseId !== leaseId || record.inFlight.attempt !== attempt
      || record.inFlight.leaseExpiresAt.toMillis() <= now.toMillis()) {
      throw new ApiError('AI-LEASE-CONFLICT', 409, 'Refresh the generation status before retrying.');
    }
    await assertWritable(transaction, uid);
    const refund = 'failure' in outcome && outcome.failure.blockedBeforeDispatch ? record.inFlight.reservation : undefined;
    await releaseQuota(transaction, uid, [id], refund);
    const attempts = [...record.attempts, { attempt, outcome: 'data' in outcome ? 'succeeded' : outcome.failure.code, durationMs, completedAt: now }];
    if (record.status === 'cancel_requested' || record.status === 'cancelled') {
      const terminalError = createAppError('AI-CANCELLED', 'The AI request was cancelled.');
      transaction.update(ref, { status: 'cancelled', terminalError, attempts, updatedAt: now, inFlight: FieldValue.delete(), result: FieldValue.delete(), validatedInput: FieldValue.delete() });
      return { generationId: id, state: 'cancelled', error: terminalError };
    }
    if ('data' in outcome) {
      let wireData: unknown;
      try {
        const serialized = JSON.stringify(outcome.data);
        if (typeof serialized !== 'string' || Buffer.byteLength(serialized, 'utf8') > AI_IO_LIMITS.storedResultBytes) throw new Error('Unpersistable result');
        wireData = JSON.parse(serialized);
      } catch {
        const terminalError = createAppError('AI-PERSISTENCE-INVALID', 'The AI result could not be saved.');
        attempts[attempts.length - 1].outcome = terminalError.code;
        transaction.update(ref, { status: 'failed', terminalError, attempts, updatedAt: now, inFlight: FieldValue.delete(), result: FieldValue.delete(), validatedInput: FieldValue.delete() });
        return { generationId: id, state: 'failed', error: terminalError };
      }
      transaction.update(ref, { status: 'succeeded', result: wireData, terminalError: FieldValue.delete(), retryNotBefore: FieldValue.delete(), attempts, updatedAt: now, inFlight: FieldValue.delete(), validatedInput: FieldValue.delete() });
      return { generationId: id, state: 'succeeded', data: wireData };
    }
    const error = safeError(outcome.failure);
    if (outcome.decision === 'cancelled') {
      transaction.update(ref, { status: 'cancelled', terminalError: error, attempts, updatedAt: now, inFlight: FieldValue.delete(), validatedInput: FieldValue.delete() });
      return { generationId: id, state: 'cancelled', error };
    }
    if (outcome.decision === 'terminal' || attempt === 2) {
      transaction.update(ref, { status: 'failed', terminalError: error, attempts, nextAttempt: attempt + 1, updatedAt: now, inFlight: FieldValue.delete(), validatedInput: FieldValue.delete() });
      return { generationId: id, state: 'failed', error };
    }
    const retryAfterMs = outcome.retryAfterMs ?? 500 * 2 ** attempt;
    transaction.update(ref, { status: 'retryable', terminalError: error, attempts, nextAttempt: attempt + 1, updatedAt: now, inFlight: FieldValue.delete(), ...(retryAfterMs ? { retryNotBefore: Timestamp.fromMillis(now.toMillis() + retryAfterMs) } : {}) });
    return { generationId: id, state: 'retryable', error, retryAfterMs };
  });
}

export async function cancelGeneration(id: string, uid: string): Promise<AiProtocolResponse> {
  const db = getAdminDb();
  const ref = db.collection(COLLECTION).doc(id);
  return runAdmissionTransaction(db, 'ai-cancel', async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists || snapshot.get('ownerUid') !== uid) throw new ApiError('APP-NOT-FOUND', 404, 'Generation was not found.');
    const record = snapshot.data() as GenerationRecord;
    assertGenerationLifetime(record);
    if (['succeeded', 'failed', 'cancelled', 'cancel_requested'].includes(record.status)) return response(id, record);
    await assertWritable(transaction, uid);
    const state = record.status === 'running' ? 'cancel_requested' : 'cancelled';
    const terminalError = createAppError('AI-CANCELLED', 'The AI request was cancelled.');
    transaction.update(ref, { status: state, terminalError, updatedAt: Timestamp.now(), ...(state === 'cancelled' ? { validatedInput: FieldValue.delete() } : {}) });
    return { generationId: id, state, error: terminalError };
  });
}
