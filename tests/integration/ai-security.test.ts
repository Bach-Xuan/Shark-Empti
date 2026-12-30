import { randomUUID, createHash } from 'node:crypto';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { seedServiceConsent } from '../fixtures/service-consent';
vi.mock('server-only', () => ({}));
const provider = vi.hoisted(() => vi.fn());
vi.mock('@/ai/openrouter', () => ({ requestStructuredOnce: provider }));
import { POST as create } from '@/app/api/ai/generations/route';
import { POST as attempt } from '@/app/api/ai/generations/[generationId]/attempt/route';
import { GET as status, DELETE as cancel } from '@/app/api/ai/generations/[generationId]/route';
import { getAdminDb } from '@/lib/firebase-admin';
import { createGeneration, claimGeneration, getGeneration, finalizeGeneration, cancelGeneration } from '@/ai/generation-store';
import { Timestamp } from 'firebase-admin/firestore';
import { providerAvailability } from '@/ai/provider-availability';
import { AI_IO_LIMITS } from '@/ai/config/limits';

let token: string, uid: string;
const input = { topic: 'Algebra', language: 'en' };
const context = (id: string) => ({ params: Promise.resolve({ generationId: id }) });
function request(body?: unknown, bearer: string | null = token) {
  return new Request('http://localhost/api/ai/generations', { method: 'POST', headers: bearer === null ? {} : { Authorization: `Bearer ${bearer}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
beforeAll(async () => {
  process.env.GCLOUD_PROJECT = 'demo-shark-empti';
  process.env.AI_GENERATION_PROTOCOL_ENABLED = 'true';
  const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=test`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) });
  const account = await response.json(); token = account.idToken; uid = account.localId;
  expect(token).toBeTruthy();
});
beforeEach(async () => {
  provider.mockReset().mockResolvedValue({ ok: true, data: { isAcademic: true } });
  const cleared = await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/demo-shark-empti/databases/(default)/documents`, { method: 'DELETE' });
  expect(cleared.ok).toBe(true);
  await seedServiceConsent(uid, 'user-0', 'user-1', 'creator-0', 'creator-1', 'another-user');
});
it.each(['missing', 'invalid', 'tampered-expiry'])('rejects %s credentials on every AI route before upstream work', async kind => {
  const parts = token.split('.');
  const expired = JSON.parse(Buffer.from(parts[1], 'base64url').toString()); expired.exp = 1;
  const bearer = kind === 'missing' ? null : kind === 'invalid' ? 'invalid' : `${parts[0]}.${Buffer.from(JSON.stringify(expired)).toString('base64url')}.${parts[2]}`;
  const id = randomUUID();
  const responses = await Promise.all([create(request({}, bearer)), attempt(request(undefined, bearer), context(id)), status(request(undefined, bearer), context(id)), cancel(request(undefined, bearer), context(id))]);
  expect(responses.map(r => r.status)).toEqual([401, 401, 401, 401]);
  expect(provider).not.toHaveBeenCalled();
  expect((await getAdminDb().collection('_aiGenerations').get()).empty).toBe(true);
});
it('rejects oversized unannounced bodies and operation input before ledger/provider work', async () => {
  expect((await create(request({ padding: 'x'.repeat(140001) }))).status).toBe(413);
  expect((await create(request({ generationId: randomUUID(), operation: 'academic-validation', input: { topic: 'x'.repeat(50000), language: 'en' } }))).status).toBe(413);
  expect(provider).not.toHaveBeenCalled();
  expect((await getAdminDb().collection('_aiGenerations').get()).empty).toBe(true);
});
it('accepts a valid owner, rejects another owner and invokes the provider only once for simultaneous retries', async () => {
  const id = randomUUID();
  expect((await create(request({ generationId: id, operation: 'academic-validation', input }))).status).toBe(200);
  let finish!: (v: unknown) => void;
  provider.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const first = attempt(request(), context(id));
  await vi.waitFor(() => expect(provider).toHaveBeenCalledOnce());
  expect((await attempt(request(), context(id))).status).toBe(202);
  finish({ ok: true, data: { isAcademic: true } });
  expect((await first).status).toBe(200);
  expect((await attempt(request(), context(id))).status).toBe(200);
  expect(provider).toHaveBeenCalledOnce();
  await expect(claimGeneration(id, 'another-user')).rejects.toMatchObject({ status: 404 });
});
it('atomically limits concurrent generations and rolls back rejected quota reservations', async () => {
  const ids = Array.from({ length: 5 }, () => randomUUID());
  await Promise.all(ids.map(id => createGeneration(id, uid, 'academic-validation', input)));
  const claims = await Promise.allSettled(ids.map(id => claimGeneration(id, uid)));
  expect(claims.filter(r => r.status === 'fulfilled')).toHaveLength(2);
  for (const r of claims) if (r.status === 'rejected') expect(r.reason).toMatchObject({ code: 'AI-CONCURRENT-LIMIT', status: 429 });
  const db = getAdminDb();
  expect((await db.doc(`_aiQuota/user_${uid}`).get()).get('used')).toBe(2);
  expect((await db.doc('_aiQuota/global').get()).get('used')).toBe(2);
});
it.each(['user', 'global'])('rejects exhausted %s quota before provider invocation', async scope => {
  const id = randomUUID(), db = getAdminDb();
  await createGeneration(id, uid, 'academic-validation', input);
  await db.doc(scope === 'user' ? `_aiQuota/user_${uid}` : '_aiQuota/global').set({ windowStartMs: Date.now(), used: scope === 'user' ? 30 : 300, active: [] });
  expect((await attempt(request(), context(id))).status).toBe(429);
  expect(provider).not.toHaveBeenCalled();
  expect((await db.doc(`_aiGenerations/${id}`).get()).get('status')).toBe('ready');
});
it('enforces the global ceiling atomically across distinct users and resets an expired window', async () => {
  const db = getAdminDb();
  await db.doc('_aiQuota/global').set({ windowStartMs: Date.now(), used: 299, active: [] });
  const ids = [randomUUID(), randomUUID()];
  await Promise.all(ids.map((id, i) => createGeneration(id, `user-${i}`, 'academic-validation', input)));
  const claims = await Promise.allSettled(ids.map((id, i) => claimGeneration(id, `user-${i}`)));
  expect(claims.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  expect((await db.doc('_aiQuota/global').get()).get('used')).toBe(300);
  await db.doc('_aiQuota/global').update({ windowStartMs: Date.now() - 900001 });
  const id = randomUUID(); await createGeneration(id, uid, 'academic-validation', input);
  expect((await claimGeneration(id, uid)).kind).toBe('claimed');
  expect((await db.doc('_aiQuota/global').get()).get('used')).toBe(1);
});

it('settles an expired running lease during status recovery and rejects its late finalizer', async () => {
  const db = getAdminDb();
  const id = randomUUID();
  await createGeneration(id, uid, 'academic-validation', input);
  const first = await claimGeneration(id, uid);
  expect(first.kind).toBe('claimed');
  if (first.kind !== 'claimed') throw new Error('Missing fixture lease');
  await db.doc(`_aiGenerations/${id}`).update({ 'inFlight.leaseExpiresAt': Timestamp.fromMillis(Date.now() - 1) });
  expect(await getGeneration(id, uid)).toMatchObject({ state: 'retryable' });
  expect((await db.doc(`_aiQuota/user_${uid}`).get()).get('active')).toEqual([]);
  expect((await db.doc(`_aiGenerations/${id}`).get()).get('attempts')).toHaveLength(1);
  const second = await claimGeneration(id, uid);
  expect(second).toMatchObject({ kind: 'claimed', attempt: 1 });
  await expect(finalizeGeneration(id, uid, first.leaseId, 0, 10, { data: { isAcademic: true } })).rejects.toMatchObject({ code: 'AI-LEASE-CONFLICT' });
  expect((await db.doc(`_aiGenerations/${id}`).get()).get('nextAttempt')).toBe(1);
});

it('terminates recovery after three expired leases without another provider invocation', async () => {
  const db = getAdminDb();
  const id = randomUUID();
  await createGeneration(id, uid, 'academic-validation', input);
  for (let ordinal = 0; ordinal < 3; ordinal++) {
    expect(await claimGeneration(id, uid)).toMatchObject({ kind: 'claimed', attempt: ordinal });
    await db.doc(`_aiGenerations/${id}`).update({ 'inFlight.leaseExpiresAt': Timestamp.fromMillis(Date.now() - 1) });
    expect((await getGeneration(id, uid)).state).toBe(ordinal === 2 ? 'failed' : 'retryable');
  }
  expect(await claimGeneration(id, uid)).toMatchObject({ kind: 'response', value: { state: 'failed' } });
  const stored = await db.doc(`_aiGenerations/${id}`).get();
  expect(stored.get('validatedInput')).toBeUndefined();
  expect(stored.get('attempts')).toHaveLength(3);
  expect(provider).not.toHaveBeenCalled();
});

it('bounds distinct creation/storage admission while leaving idempotent creation replays free', async () => {
  const id = randomUUID();
  await createGeneration(id, uid, 'academic-validation', input);
  await createGeneration(id, uid, 'academic-validation', input);
  for (let index = 1; index < 30; index++) await createGeneration(randomUUID(), uid, 'academic-validation', input);
  await expect(createGeneration(randomUUID(), uid, 'academic-validation', input)).rejects.toMatchObject({ status: 429 });
  expect((await getAdminDb().collection('_aiGenerations').get()).size).toBe(30);
  expect(provider).not.toHaveBeenCalled();
});

it('enforces aggregate input bytes and rolls back a rejected generation creation', async () => {
  const owner = createHash('sha256').update(uid).digest('hex');
  await getAdminDb().doc(`_requestBudgets/ai-create_user_${owner}`).set({ tokens: 10, bytes: 0, updatedAtMs: Date.now() + 10_000 });
  const id = randomUUID();
  await expect(createGeneration(id, uid, 'academic-validation', input)).rejects.toMatchObject({ status: 429 });
  expect((await getAdminDb().doc(`_aiGenerations/${id}`).get()).exists).toBe(false);
});

it('reserves the last global creation token atomically across users', async () => {
  await getAdminDb().doc('_requestBudgets/ai-create_global').set({ tokens: 1, bytes: 5_120_000, updatedAtMs: Date.now() + 10_000 });
  const results = await Promise.allSettled([0, 1].map(index => createGeneration(randomUUID(), `creator-${index}`, 'academic-validation', input)));
  expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
  expect((await getAdminDb().collection('_aiGenerations').get()).size).toBe(1);
});

it('limits authenticated status/cancel traffic before reading or mutating a generation', async () => {
  const id = randomUUID();
  await createGeneration(id, uid, 'academic-validation', input);
  const owner = createHash('sha256').update(uid).digest('hex');
  await getAdminDb().doc(`_requestBudgets/ai-traffic_user_${owner}`).set({ tokens: 0, bytes: 0, updatedAtMs: Date.now() + 10_000 });
  expect((await status(request(), context(id))).status).toBe(429);
  expect((await cancel(request(), context(id))).status).toBe(429);
  expect((await getAdminDb().doc(`_aiGenerations/${id}`).get()).get('status')).toBe('ready');
  expect(provider).not.toHaveBeenCalled();
});

it.each([
  { label: 'nonserializable', data: { answer: BigInt(1) } },
  { label: 'oversized', data: { answer: 'x'.repeat(AI_IO_LIMITS.storedResultBytes) } },
])('atomically fails $label output and releases its lease/quota', async ({ data }) => {
  const id = randomUUID();
  await createGeneration(id, uid, 'academic-validation', input);
  provider.mockResolvedValueOnce({ ok: true, data });
  const result = await attempt(request(), context(id));
  expect(result.status).toBe(422);
  expect(await result.json()).toMatchObject({ state: 'failed', error: { code: 'AI-PERSISTENCE-INVALID' } });
  const stored = await getAdminDb().doc(`_aiGenerations/${id}`).get();
  expect(stored.get('status')).toBe('failed');
  expect(stored.get('inFlight')).toBeUndefined();
  expect(stored.get('validatedInput')).toBeUndefined();
  expect((await getAdminDb().doc(`_aiQuota/user_${uid}`).get()).get('active')).toEqual([]);
  expect(await getGeneration(id, uid)).toMatchObject({ state: 'failed' });
  expect((await attempt(request(), context(id))).status).toBe(422);
  expect(provider).toHaveBeenCalledOnce();
});

it('rejects expired generations on replay, status, claim and cancellation without provider work', async () => {
  const id = randomUUID(); await createGeneration(id, uid, 'academic-validation', input);
  await getAdminDb().doc('_aiGenerations/' + id).update({ expiresAt: Timestamp.fromMillis(Date.now() - 1) });
  await expect(createGeneration(id, uid, 'academic-validation', input)).rejects.toMatchObject({ status: 404 });
  await expect(getGeneration(id, uid)).rejects.toMatchObject({ status: 404 });
  await expect(claimGeneration(id, uid)).rejects.toMatchObject({ status: 404 });
  expect((await cancel(request(undefined), context(id))).status).toBe(404);
  expect(provider).not.toHaveBeenCalled();
});

it('rejects finalization that crosses the generation deadline', async () => {
  const id = randomUUID(); await createGeneration(id, uid, 'academic-validation', input);
  const claim = await claimGeneration(id, uid); if (claim.kind !== 'claimed') throw Error('Expected claim');
  await getAdminDb().doc('_aiGenerations/' + id).update({ expiresAt: Timestamp.fromMillis(Date.now() - 1) });
  await expect(finalizeGeneration(id, uid, claim.leaseId, claim.attempt, 1, { data: { isAcademic: true } })).rejects.toMatchObject({ status: 404 });
  expect((await getAdminDb().doc('_aiGenerations/' + id).get()).get('result')).toBeUndefined();
});

it('keeps repeated cancellation pending until the active provider attempt settles', async () => {
  const id = randomUUID();
  await createGeneration(id, uid, 'academic-validation', input);
  const claim = await claimGeneration(id, uid);
  if (claim.kind !== 'claimed') throw Error('Expected claim');
  for (const result of await Promise.all([cancelGeneration(id, uid), cancelGeneration(id, uid)])) {
    expect(result.state).toBe('cancel_requested');
  }
  const result = await finalizeGeneration(id, uid, claim.leaseId, claim.attempt, 1, { data: { isAcademic: true } });
  expect(result.state).toBe('cancelled');
  const stored = await getAdminDb().doc('_aiGenerations/' + id).get();
  expect(stored.get('result')).toBeUndefined();
  expect(stored.get('inFlight')).toBeUndefined();
  expect((await getAdminDb().doc('_aiQuota/user_' + uid).get()).get('active')).toEqual([]);
});

it('defers finalization, cancellation and expired-lease settlement throughout a backup window', async () => {
  const id = randomUUID();
  const db = getAdminDb();
  await createGeneration(id, uid, 'academic-validation', input);
  const claim = await claimGeneration(id, uid);
  if (claim.kind !== 'claimed') throw Error('Expected claim');
  const barrier = db.doc('_serviceState/maintenance');
  await barrier.set({ active: true, expiresAtMs: Date.now() + 60_000 });
  const finish = () => finalizeGeneration(id, uid, claim.leaseId, claim.attempt, 1, { data: {} });
  await expect(finish()).rejects.toMatchObject({ code: 'APP-MAINTENANCE' });
  await expect(cancelGeneration(id, uid)).rejects.toMatchObject({ code: 'APP-MAINTENANCE' });
  const ref = db.doc('_aiGenerations/' + id);
  await ref.update({ 'inFlight.leaseExpiresAt': Timestamp.fromMillis(Date.now() - 1) });
  await expect(getGeneration(id, uid)).rejects.toMatchObject({ code: 'APP-MAINTENANCE' });
  expect((await ref.get()).get('status')).toBe('running');
  await barrier.delete();
  await expect(finish()).rejects.toMatchObject({ code: 'AI-LEASE-CONFLICT' });
  expect((await getGeneration(id, uid)).state).toBe('retryable');
  expect((await ref.get()).get('result')).toBeUndefined();
});

it('leaves the generation claimable without spending provider quota while the circuit is open', async () => {
  const id = randomUUID();
  expect((await create(request({ generationId: id, operation: 'academic-validation', input }))).status).toBe(200);
  const availability = vi.spyOn(providerAvailability, 'available').mockReturnValue(false);
  try {
    const denied = await attempt(request(), context(id));
    expect(denied.status).toBe(503);
    expect(await denied.json()).toMatchObject({ code: 'AI-PROVIDER-UNAVAILABLE' });
    expect(provider).not.toHaveBeenCalled();
    expect((await getAdminDb().collection('_aiQuota').get()).size).toBe(0);
  } finally {
    availability.mockRestore();
  }
  expect((await attempt(request(), context(id))).status).toBe(200);
  expect(provider).toHaveBeenCalledOnce();
  expect((await getAdminDb().collection('_aiQuota').get()).size).toBe(2);
});

it('persists increasing retry delays without dispatching another attempt before eligibility', async () => {
  const id = randomUUID();
  expect((await create(request({ generationId: id, operation: 'academic-validation', input }))).status).toBe(200);
  const ref = getAdminDb().doc('_aiGenerations/' + id);
  for (const [index, delay] of [500, 1000].entries()) {
    provider.mockResolvedValueOnce({ ok: false, failure: { kind: 'timeout', code: 'AI-TIMEOUT' } });
    const result = await attempt(request(), context(id));
    expect(await result.json()).toMatchObject({ state: 'retryable', retryAfterMs: delay });
    const record = await ref.get();
    expect(record.get('retryNotBefore').toMillis() - record.get('updatedAt').toMillis()).toBe(delay);
    // Move the test deadline forward so the assertion is independent of host speed.
    await ref.update({ retryNotBefore: Timestamp.fromMillis(Date.now() + 60_000) });
    const early = await attempt(request(), context(id));
    expect(await early.json()).toMatchObject({ state: 'retryable' });
    expect(provider).toHaveBeenCalledTimes(index + 1);
    await ref.update({ retryNotBefore: Timestamp.fromMillis(0) });
  }
  expect((await attempt(request(), context(id))).status).toBe(200);
  expect(provider).toHaveBeenCalledTimes(3);
  const saved = await ref.get();
  expect(saved.get('terminalError')).toBeUndefined();
  expect(saved.get('retryNotBefore')).toBeUndefined();
  expect(saved.get('attempts')).toHaveLength(3);
  await ref.update({ terminalError: { code: 'AI-TIMEOUT' } });
  for (const replay of [await getGeneration(id, uid), await createGeneration(id, uid, 'academic-validation', input)]) {
    expect(replay).toEqual({ generationId: id, state: 'succeeded', data: saved.get('result') });
  }
});

it('refunds only a breaker refusal between reservation and dispatch', async () => {
  const id = randomUUID();
  await createGeneration(id, uid, 'academic-validation', { ...input, topic: id });
  const breaker = vi.spyOn(providerAvailability, 'available').mockReturnValueOnce(true).mockReturnValue(false);
  try {
    expect(await (await attempt(request(), context(id))).json()).toMatchObject({ state: 'retryable' });
    expect(provider).not.toHaveBeenCalled();
    const quotas = await getAdminDb().collection('_aiQuota').get();
    expect(quotas.size).toBe(2);
    for (const doc of quotas.docs) expect(doc.data()).toMatchObject({ active: [], used: 0 });
  } finally { breaker.mockRestore(); }
});

it('does not credit a rolled window or a duplicate finalization', async () => {
  const id = randomUUID();
  await createGeneration(id, uid, 'academic-validation', input);
  const claim = await claimGeneration(id, uid);
  if (claim.kind !== 'claimed') throw Error('Missing claim');
  const global = getAdminDb().doc('_aiQuota/global');
  await global.update({ windowStartMs: (await global.get()).get('windowStartMs') + 1, used: 7 });
  const finish = () => finalizeGeneration(id, uid, claim.leaseId, claim.attempt, 1, {
    failure: { kind: 'provider', code: 'AI-PROVIDER-UNAVAILABLE', blockedBeforeDispatch: true }, decision: 'retry_same_model',
  });
  await finish();
  await expect(finish()).rejects.toMatchObject({ code: 'AI-LEASE-CONFLICT' });
  expect((await global.get()).data()).toMatchObject({ used: 7, active: [] });
  expect((await getAdminDb().doc('_aiQuota/user_' + uid).get()).get('used')).toBe(0);
});

it.each(['status', 'claim'])('records one terminal failure on expired last lease via %s', async route => {
  const id = randomUUID();
  await createGeneration(id, uid, 'academic-validation', input);
  const ref = getAdminDb().doc('_aiGenerations/' + id);
  await ref.update({ nextAttempt: 2 });
  await claimGeneration(id, uid);
  await ref.update({ 'inFlight.leaseExpiresAt': Timestamp.fromMillis(0) });
  const log = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    if (route === 'status') await getGeneration(id, uid);
    else await claimGeneration(id, uid);
    expect((await getGeneration(id, uid)).state).toBe('failed');
    await claimGeneration(id, uid);
    const events = log.mock.calls.filter(([line]) => String(line).includes('generation_failed'));
    expect(events).toHaveLength(1);
    expect(JSON.parse(events[0][0])).toMatchObject({ outcome: 'lease_expired' });
    expect((await ref.get()).get('attempts')).toMatchObject([{ attempt: 2, outcome: 'lease_expired' }]);
  } finally { log.mockRestore(); }
});

it('charges each validation lease on reuse and refuses a cached answer after an account lock', async () => {
  const db = getAdminDb();
  const repeat = { ...input, topic: 'Geometry' };
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  provider.mockResolvedValue({ ok: true, data: { isValid: true } });
  for (const id of ids) await createGeneration(id, uid, 'academic-validation', repeat);
  for (const id of ids.slice(0, 2)) {
    const response = await attempt(request(), context(id));
    expect(await response.json()).toMatchObject({ generationId: id, state: 'succeeded', data: { isValid: true } });
  }
  expect(provider).toHaveBeenCalledOnce();
  expect((await db.doc('_aiQuota/user_' + uid).get()).get('used')).toBe(2);
  await db.doc('_accountLocks/' + uid).set({ status: 'deleting' });
  expect((await attempt(request(), context(ids[2]))).status).toBe(409);
  expect((await db.doc('_aiGenerations/' + ids[2]).get()).get('status')).toBe('ready');
  expect(provider).toHaveBeenCalledOnce();
});

it('uses five transactions for one clean create and attempt without relaxing traffic checks', async () => {
  const id = randomUUID();
  const run = vi.spyOn(getAdminDb(), 'runTransaction');
  try {
    expect((await create(request({ generationId: id, operation: 'academic-validation',
      input: { ...input, topic: 'Linear functions' } }))).status).toBe(200);
    expect(run).toHaveBeenCalledTimes(2);
    expect((await attempt(request(), context(id))).status).toBe(200);
    expect(run).toHaveBeenCalledTimes(5);
    expect(provider).toHaveBeenCalledOnce();
  } finally { run.mockRestore(); }
});

it('serves an authorized positive cache hit under cooldown with a charged, finalized lease', async () => {
  const scoped = { ...input, topic: 'Plane geometry ' + randomUUID() };
  const start = async () => {
    const generationId = randomUUID();
    expect((await create(request({ generationId, operation: 'academic-validation', input: scoped }))).status).toBe(200);
    return generationId;
  };
  provider.mockResolvedValueOnce({ ok: true, data: { isValid: true } });
  const first = await start();
  expect((await attempt(request(), context(first))).status).toBe(200);
  const quota = getAdminDb().doc('_aiQuota/user_' + uid);
  const before = (await quota.get()).get('used');
  const id = await start();
  const breaker = vi.spyOn(providerAvailability, 'available').mockReturnValue(false);
  try {
    await expect(claimGeneration(id, 'another-user')).rejects.toMatchObject({ code: 'APP-NOT-FOUND' });
    const result = await attempt(request(), context(id));
    expect(await result.json()).toMatchObject({ state: 'succeeded', data: { isValid: true } });
    expect(provider).toHaveBeenCalledOnce();
    const after = await quota.get();
    expect(after.get('used')).toBeGreaterThan(before);
    expect(after.get('active')).toEqual([]);
  } finally { breaker.mockRestore(); }
});
