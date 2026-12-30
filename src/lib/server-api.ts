import { type Transaction } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { createHash, randomUUID } from 'node:crypto';
import 'server-only';
import { ZodError } from 'zod';
import { AdminConfigurationError,getAdminAuth,getAdminDb } from './firebase-admin';
import { receiptExpiry } from './receipt-retention';
import { canonicalJson } from './canonical-json';
import { SERVICE_CONSENT_COLLECTION } from './service-policy';
import { hasCurrentServiceConsent } from './server-consent';

type AccountAccessOptions = { allowLocked?: boolean; allowMaintenance?: boolean; allowUnconsented?: boolean };

export class ApiError extends Error {
  constructor(public code: string, public status: number, message: string) { super(message); }
}
/** Identity only. Admission must check account barriers before returning control to a route. */
export async function verifyRequestIdentity(request: Request) {
  return (await verifyRequestSession(request)).uid;
}

export async function verifyRequestSession(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) throw new ApiError('AUTH-REQUIRED', 401, 'Authentication is required.');
  const token = authorization.slice(7);
  if (!token || token.length > 8192 || /\s/.test(token)) throw new ApiError('AUTH-INVALID', 401, 'Authentication is invalid or expired.');
  const auth = getAdminAuth();
  try { return await auth.verifyIdToken(token, true); }
  catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
    if (['auth/argument-error', 'auth/invalid-argument', 'auth/invalid-id-token', 'auth/id-token-expired', 'auth/id-token-revoked', 'auth/user-disabled', 'auth/user-not-found'].includes(String(code))) {
      throw new ApiError('AUTH-INVALID', 401, 'Authentication is invalid or expired.');
    }
    // An Auth service outage is not evidence that the user's session is invalid.
    throw new ApiError('APP-UNAVAILABLE', 503, 'Authentication is temporarily unavailable.');
  }
}

export async function authenticatedUser(request: Request, options: AccountAccessOptions & { recentAuth?: boolean } = {}) {
  const { uid, auth_time: authTime } = await verifyRequestSession(request);
  if (options.recentAuth) {
    const age = Date.now() / 1000 - authTime;
    if (!Number.isSafeInteger(authTime) || age > 300 || age < -30) {
      throw new ApiError('AUTH-REAUTHENTICATE', 401, 'Sign in again to confirm this sensitive action.');
    }
  }
  await getAdminDb().runTransaction(async transaction => assertWritable(transaction, uid, options));
  return uid;
}

/** Read in the SAME transaction as a mutation to close deletion/backup races. */
export async function assertWritable(transaction: Transaction, uid: string, options: AccountAccessOptions = {}) {
  const db = getAdminDb();
  const [lock, maintenance, consent] = await transaction.getAll(
    db.collection('_accountLocks').doc(uid),
    db.collection('_serviceState').doc('maintenance'),
    ...(options.allowUnconsented ? [] : [db.collection(SERVICE_CONSENT_COLLECTION).doc(uid)]),
  );
  if (!options.allowLocked && lock.exists) throw new ApiError('ACCOUNT-DELETING', 409, 'Account writes are locked.');
  if (!options.allowMaintenance && maintenance.get('active') === true && maintenance.get('expiresAtMs') > Date.now()) throw new ApiError('APP-MAINTENANCE', 503, 'Writes are temporarily paused for a consistent backup.');
  if (!options.allowUnconsented && !hasCurrentServiceConsent(consent?.data())) throw new ApiError('APP-CONSENT-REQUIRED', 403, 'Confirm the current service policy before using learning and community features.');
}
function classifyFailure(error: unknown): ApiError {
  if (error instanceof AdminConfigurationError) return new ApiError('APP-CONFIG-MISSING', 503, 'Server configuration is unavailable.');
  if (error instanceof ApiError) return error;
  if (error instanceof ZodError || error instanceof SyntaxError) return new ApiError('APP-INVALID-INPUT', 400, 'Invalid request data.');
  return new ApiError('APP-REQUEST-FAILED', 500, 'Could not complete the request.');
}

export function apiFailure(error: unknown) {
  const { code, status, message } = classifyFailure(error);
  const incident = randomUUID();
  // Only server-side failures enter the event log. Omit request paths, bodies,
  // credential identifiers, upstream messages and other user-controlled values.
  if (status >= 500) {
    const category = code === 'APP-CONFIG-MISSING' ? 'configuration' : code.startsWith('ACCOUNT-STORAGE-') ? 'storage'
      : code === 'APP-UNAVAILABLE' ? 'service' : code === 'APP-MAINTENANCE' ? 'maintenance' : 'internal';
    console.warn(JSON.stringify({ event: 'api-failure', incident, status, category }));
  }
  return NextResponse.json({ error: message, code, values: {} }, { status, headers: { 'X-Request-ID': incident } });
}

/** Receipt and business writes share a transaction, including concurrent retries. */
export async function idempotentTransaction<T extends object>(scope: string, uid: string, requestId: string | undefined, payload: unknown, operation: (transaction: Transaction) => Promise<T>, options: AccountAccessOptions = {}): Promise<T> {
  const db = getAdminDb();
  const hash = (value: string) => createHash('sha256').update(value).digest('hex');
  const receipt = requestId ? db.collection('_requestReceipts').doc(hash(JSON.stringify([scope, uid, requestId]))) : null;
  const fingerprint = hash(canonicalJson(payload));
  return db.runTransaction(async transaction => {
    await assertWritable(transaction, uid, options);
    if (receipt) {
      const previous = await transaction.get(receipt);
      if (previous.exists) {
        // Retained legacy receipts lack the original payload: preserve their exact
        // comparison rather than accepting an unverifiable changed request.
        const expected = previous.get('fingerprintVersion') === 2 ? fingerprint : hash(JSON.stringify(payload));
        if (previous.get('fingerprint') !== expected) throw new ApiError('APP-REQUEST-CONFLICT', 409, 'Request ID was already used with different data.');
        return previous.get('result') as T;
      }
    }
    const result = await operation(transaction);
    if (receipt) transaction.create(receipt, { ownerUid: uid, scope, fingerprintVersion: 2, fingerprint, result, createdAt: new Date(), expiresAt: receiptExpiry(new Date()) });
    return result;
  });
}
