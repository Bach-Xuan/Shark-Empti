import 'server-only';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { Auth } from 'firebase-admin/auth';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { isDocumentId } from './document-id';

/** Deny direct access first. A failed Auth call leaves a retryable barrier.
 * A concurrent deletion, operator block or newer revocation must win. */
export async function revokeSessions(db: Firestore, auth: Pick<Auth, 'revokeRefreshTokens' | 'getUser'>, uid: string) {
  if (!isDocumentId(uid)) throw new Error('Invalid account ID.');
  const ref = db.collection('_sessionAccess').doc(uid);
  const operation = randomUUID();
  const block = await ref.set({ revoking: operation, expiresAt: Timestamp.fromMillis(0) }, { merge: true });
  // Auth compares whole seconds. Do not leave a token issued in the lock second valid.
  const boundary = block.writeTime.seconds + 1;
  await delay(Math.max(0, boundary * 1000 - Date.now()));
  await auth.revokeRefreshTokens(uid);
  const record = await auth.getUser(uid);
  const cutoff = Date.parse(record.tokensValidAfterTime ?? '') / 1000;
  if (!Number.isSafeInteger(cutoff) || cutoff < boundary) throw new Error('Revocation not confirmed.');
  await db.runTransaction(async transaction => {
    const current = await transaction.get(ref);
    if (current.get('revoking') !== operation) throw new Error('Session state changed.');
    const prior = current.get('validAfter') ?? 0;
    if (!Number.isSafeInteger(prior)) throw new Error('Invalid session state.');
    transaction.update(ref, {
      validAfter: Math.max(cutoff, prior), expiresAt: Timestamp.fromMillis(0),
      revoking: FieldValue.delete(),
    });
  });
}
