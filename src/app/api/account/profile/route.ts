import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { avatarUrl } from '@/lib/avatar-url';
import { PROFILE_LIMITS } from '@/lib/data-limits';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { enforceRequestBudget, prepareRequestBudget } from '@/lib/request-budget';
import { ApiError, apiFailure, assertWritable, verifyRequestSession } from '@/lib/server-api';
import { readLimitedJson } from '@/lib/server-json';
import { SESSION_ACCESS_MS } from '@/lib/session-access';

export const runtime = 'nodejs';
const Input = z.union([
  z.object({ action: z.literal('bootstrap') }).strict(),
  z.object({ action: z.literal('renew') }).strict(),
  z.object({ action: z.literal('bio'), bio: z.string().max(PROFILE_LIMITS.bio) }).strict(),
]);
const validName = (value: unknown): value is string =>
  typeof value === 'string' && !!value.trim() && value.length <= PROFILE_LIMITS.displayName;

export async function POST(request: Request) {
  try {
    const { uid, auth_time: authTime } = await verifyRequestSession(request);
    let input: z.infer<typeof Input>;
    try { input = Input.parse(await readLimitedJson(request, 128_000)); }
    catch (error) {
      await enforceRequestBudget(uid, 'learning-traffic');
      throw error;
    }
    if (input.action !== 'renew') await enforceRequestBudget(uid, 'learning-traffic');
    const db = getAdminDb(), profile = db.collection('users').doc(uid);
    const access = db.collection('_sessionAccess').doc(uid);
    const checkedAt = Date.now();
    const user = await getAdminAuth().getUser(uid);
    // Firebase may omit validSince for accounts that have never been revoked.
    // A recreated UID must still reject credentials predating this account.
    const created = Math.floor(Date.parse(user.metadata.creationTime) / 1000);
    const cutoff = Math.max(created, user.tokensValidAfterTime ? Date.parse(user.tokensValidAfterTime) / 1000 : 0);
    if (user.disabled || !Number.isSafeInteger(cutoff) || !Number.isSafeInteger(authTime) || authTime < cutoff) {
      throw new ApiError('AUTH-INVALID', 401, 'Sign in again.');
    }

    const accepted = await db.runTransaction(async transaction => {
      // Renewal has no profile mutation. Share the traffic transaction and its barriers.
      const chargeTraffic = input.action === 'renew'
        ? await prepareRequestBudget(transaction, uid, 'learning-traffic') : null;
      const previous = await transaction.get(access);
      // An operator can block access before disabling Auth. A concurrent or
      // delayed renewal must never roll back a newer revocation boundary.
      const priorCutoff = previous.get('validAfter') ?? 0;
      const validAfter = Math.max(cutoff, priorCutoff);
      if (previous.get('disabled') || previous.get('revoking') !== undefined || !Number.isSafeInteger(priorCutoff) || authTime < validAfter) {
        chargeTraffic?.();
        return false;
      }
      const patch: Record<string, unknown> = {};
      if (input.action !== 'renew') {
        const current = (await transaction.get(profile)).data();
        if (!validName(current?.displayName)) patch.displayName = validName(user.displayName) ? user.displayName : 'Learner';
        if (current?.photoURL !== avatarUrl(current?.photoURL)) patch.photoURL = avatarUrl(user.photoURL);
        if (!current?.createdAt) patch.createdAt = FieldValue.serverTimestamp();
        if (current && Object.hasOwn(current, 'email')) patch.email = FieldValue.delete();
        if (input.action === 'bio' && input.bio !== current?.bio) patch.bio = input.bio;
      }
      if (Object.keys(patch).length) {
        const charge = await prepareRequestBudget(transaction, uid, 'profile-write', Buffer.byteLength(JSON.stringify(input)));
        charge();
        transaction.set(profile, { ...patch, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      } else if (chargeTraffic) {
        chargeTraffic();
      } else {
        await assertWritable(transaction, uid);
      }
      if (input.action !== 'bio') {
        transaction.set(access, { validAfter, disabled: false, expiresAt: Timestamp.fromMillis(checkedAt + SESSION_ACCESS_MS) });
      }
      return true;
    });
    if (!accepted) throw new ApiError('AUTH-INVALID', 401, 'Sign in again.');
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return apiFailure(error); }
}
