import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
vi.mock('server-only', () => ({}));
import { revokeSessions } from '@/lib/revoke-sessions';
import { POST as profile } from '@/app/api/account/profile/route';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { POST as createPost } from '@/app/api/forum/route';
import { GET as consentStatus, POST as acceptConsent } from '@/app/api/account/consent/route';
import { POST as exportLearningData } from '@/app/api/account/export/route';
import { GET as accountJobs } from '@/app/api/account/jobs/route';
import { assertWritable } from '@/lib/server-api';
import { currentServicePolicy, SERVICE_CONSENT_COLLECTION } from '@/lib/service-policy';

let uid: string, token: string;
beforeAll(async () => {
  process.env.GCLOUD_PROJECT = 'demo-shark-empti';
  const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=test`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
  });
  const account = await response.json(); uid = account.localId; token = account.idToken;
  expect(token).toBeTruthy();
});
beforeEach(async () => {
  const response = await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/demo-shark-empti/databases/(default)/documents`, { method: 'DELETE' });
  expect(response.ok).toBe(true);
});
function publish() {
  return createPost(new NextRequest('http://localhost/api/forum', { method: 'POST', headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ title: 'A question', content: 'Help with algebra', subject: 'math', requestId: crypto.randomUUID() }) }));
}
function request(body?: unknown, bearer = token) {
  return new NextRequest('http://localhost/api/account/consent', { method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${bearer}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
it('rejects business mutations without server-owned consent even when the client forges the legacy preference', async () => {
  await getAdminDb().doc(`users/${uid}/preferences/service`).set({ policyVersion: '2', minimumAge: 16, acceptedAt: Timestamp.now() });
  const response = await publish();
  expect(response.status).toBe(403);
  expect(await response.json()).toMatchObject({ code: 'APP-CONSENT-REQUIRED' });
  expect((await getAdminDb().collection('posts').get()).empty).toBe(true);
});
it.each([
  { policyVersion: 'old', minimumAge: 16, acceptedAt: Timestamp.fromMillis(1) },
  { policyVersion: '2', minimumAge: 15, acceptedAt: Timestamp.fromMillis(1) },
  { policyVersion: '2', minimumAge: 16, acceptedAt: null },
  { policyVersion: '2', minimumAge: 16, acceptedAt: Timestamp.fromMillis(Date.now() + 86_400_000) },
])('rejects obsolete or malformed server acknowledgements %#', async record => {
  await getAdminDb().collection(SERVICE_CONSENT_COLLECTION).doc(uid).set(record);
  expect((await publish()).status).toBe(403);
  expect(await (await consentStatus(request())).json()).toMatchObject({ accepted: false });
});
it('records the authenticated owner acknowledgement once, admits business work and rechecks before later transactions', async () => {
  const input = { ...currentServicePolicy, accept: true };
  const first = await acceptConsent(request(input));
  expect(first.status).toBe(200);
  expect(first.headers.get('cache-control')).toBe('no-store');
  const ref = getAdminDb().collection(SERVICE_CONSENT_COLLECTION).doc(uid);
  const recorded = (await ref.get()).get('acceptedAt') as Timestamp;
  expect(recorded).toBeInstanceOf(Timestamp);
  expect((await acceptConsent(request(input))).status).toBe(200);
  expect((await ref.get()).get('acceptedAt').isEqual(recorded)).toBe(true);
  expect(await (await consentStatus(request())).json()).toMatchObject({ ...currentServicePolicy, accepted: true });
  expect((await publish()).status).toBe(201);
  await ref.delete();
  await expect(getAdminDb().runTransaction(transaction => assertWritable(transaction, uid))).rejects.toMatchObject({ code: 'APP-CONSENT-REQUIRED' });
  expect((await publish()).status).toBe(403);
});
it.each([
  { ...currentServicePolicy, accept: false }, { ...currentServicePolicy, accept: true, uid: 'another-owner' },
  { ...currentServicePolicy, policyVersion: 'old', accept: true }, { ...currentServicePolicy, minimumAge: 15, accept: true },
])('requires explicit current eligibility and rejects forged authority %#', async input => {
  expect((await acceptConsent(request(input))).status).toBe(400);
  expect((await getAdminDb().collection(SERVICE_CONSENT_COLLECTION).get()).empty).toBe(true);
});
it('keeps owner data controls available without learning consent and honors deletion/backup write barriers', async () => {
  const exported = await exportLearningData(request({ dataset: 'profile' }));
  expect(exported.status).toBe(200);
  expect(await exported.json()).toMatchObject({ uid, serviceConsent: null });
  expect((await accountJobs(request())).status).toBe(200);
  const db = getAdminDb();
  await db.doc('_accountLocks/' + uid).set({ status: 'deleting' });
  expect((await consentStatus(request())).status).toBe(200);
  expect((await acceptConsent(request({ ...currentServicePolicy, accept: true }))).status).toBe(409);
  await db.doc('_accountLocks/' + uid).delete();
  await db.doc('_serviceState/maintenance').set({ active: true, expiresAtMs: Date.now() + 60_000 });
  expect((await consentStatus(request())).status).toBe(200);
  expect((await acceptConsent(request({ ...currentServicePolicy, accept: true }))).status).toBe(503);
});
it('authenticates both consent endpoints and limits status traffic before exposing a record', async () => {
  expect((await consentStatus(request(undefined, 'invalid'))).status).toBe(401);
  expect((await acceptConsent(request({ ...currentServicePolicy, accept: true }, 'invalid'))).status).toBe(401);
  await getAdminDb().doc('_requestBudgets/account-traffic_global').set({ tokens: 0, bytes: 0, updatedAtMs: Date.now() + 60_000 });
  expect((await consentStatus(request())).status).toBe(429);
});

it('budgets consented profile repair and bio edits without exposing arbitrary Auth photos', async () => {
  const db = getAdminDb(), ref = db.doc('users/' + uid), grant = db.doc('_sessionAccess/' + uid);
  const bootstrap = () => profile(request({ action: 'bootstrap' }));
  expect((await bootstrap()).status).toBe(403);
  expect((await grant.get()).exists).toBe(false);
  await acceptConsent(request({ ...currentServicePolicy, accept: true }));
  await getAdminAuth().updateUser(uid, { photoURL: 'https://tracking.invalid/pixel' });
  await ref.set({ email: 'private@example.invalid', sharkCoins: 72, bio: 'Original' });
  expect((await bootstrap()).status).toBe(200);
  expect((await ref.get()).data()).toMatchObject({ photoURL: '', sharkCoins: 72, bio: 'Original' });
  expect((await ref.get()).get('email')).toBeUndefined();
  expect((await grant.get()).get('expiresAt').toMillis()).toBeGreaterThan(Date.now());
  expect((await profile(request({ action: 'bio', bio: 'Updated', sharkCoins: 1 }))).status).toBe(400);
  expect((await profile(request({ action: 'bio', bio: 'x'.repeat(20001) }))).status).toBe(400);
  expect((await profile(request({ action: 'bio', bio: 'Updated' }))).status).toBe(200);
  const post = await (await publish()).json();
  expect((await db.doc('forumPosts/' + post.id).get()).get('authorPhoto')).toBe('');
  await db.doc('_requestBudgets/profile-write_global').update({ tokens: 0, updatedAtMs: Date.now() });
  expect((await profile(request({ action: 'bio', bio: 'Blocked' }))).status).toBe(429);
  expect((await ref.get()).get('bio')).toBe('Updated');
  expect((await profile(request({ action: 'renew' }))).status).toBe(200);
  const userBudget = (await db.collection('_requestBudgets').get()).docs.find(row => row.id.startsWith('profile-write_user_'))!;
  await userBudget.ref.update({ tokens: 0, updatedAtMs: Date.now() });
  await db.doc('_requestBudgets/profile-write_global').update({ tokens: 300 });
  expect((await profile(request({ action: 'bio', bio: 'Still blocked' }))).status).toBe(429);
  await grant.update({ disabled: true });
  expect((await bootstrap()).status).toBe(401);
  await grant.update({ disabled: false, validAfter: Math.floor(Date.now() / 1000) + 600 });
  expect((await profile(request({ action: 'renew' }))).status).toBe(401);
});

it('refuses to renew a disabled Auth account and denies SDK access with a server block', async () => {
  const response = await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=test', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
  });
  const { localId, idToken } = await response.json();
  expect(idToken).toBeTruthy();
  const db = getAdminDb();
  await acceptConsent(request({ ...currentServicePolicy, accept: true }, idToken));
  expect((await profile(request({ action: 'bootstrap' }, idToken))).status).toBe(200);
  const path = 'users/' + localId + '/notes/main';
  await db.doc(path).set({ content: 'Private' });
  const read = async () => {
    const result = await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST +
      '/v1/projects/demo-shark-empti/databases/(default)/documents/' + path, { headers: { Authorization: 'Bearer ' + idToken } });
    await result.body?.cancel();
    return result.status;
  };
  expect(await read()).toBe(200);
  const auth = getAdminAuth();
  await expect(revokeSessions(db, {
    getUser: auth.getUser.bind(auth), revokeRefreshTokens: async () => { throw Error('Service unavailable'); },
  }, localId)).rejects.toThrow('Service unavailable');
  expect(await read()).toBe(403);
  expect((await profile(request({ action: 'renew' }, idToken))).status).toBe(401);
  await revokeSessions(db, auth, localId);
  expect((await db.doc('_sessionAccess/' + localId).get()).get('revoking')).toBeUndefined();
  expect((await profile(request({ action: 'bootstrap' }, idToken))).status).toBe(401);
  expect(await read()).toBe(403);
  await getAdminAuth().updateUser(localId, { disabled: true });
  expect((await profile(request({ action: 'renew' }, idToken))).status).toBe(401);
});
