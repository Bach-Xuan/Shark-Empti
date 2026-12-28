import { POST as startAttempt } from '@/app/api/arena/[examId]/start/route';
import { POST as submit } from '@/app/api/arena/[examId]/submit/route';
import { DELETE as deletePost } from '@/app/api/forum/[postId]/route';
import { POST as createExam } from '@/app/api/arena/route';
import { POST as comment,DELETE as deleteComment } from '@/app/api/forum/[postId]/comments/route';
import { getAdminDb } from '@/lib/firebase-admin';
import { ARENA_SESSION_TTL_MS,arenaSessionId } from '@/lib/arena-session';
import { NextRequest } from 'next/server';
import { afterEach,beforeAll,beforeEach,expect,it,vi } from 'vitest';
import { seedServiceConsent } from '../fixtures/service-consent';
vi.mock('server-only', () => ({}));
afterEach(() => vi.restoreAllMocks());

let token: string;
let uid: string;
const params = { params: Promise.resolve({ examId: 'exam' }) };
const postParams = { params: Promise.resolve({ postId: 'post' }) };
const question = { question: '2 + 2?', correct: '4', type: 'Short Answer', explanation: 'Addition', difficulty: 'Easy' };
function request(body: unknown, path = '/api/arena/exam/submit', bearer = token) {
  return new NextRequest(`http://localhost${path}`, { method: 'POST', headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
beforeAll(async () => {
  process.env.GCLOUD_PROJECT = 'demo-shark-empti';
  const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=test`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `api-${Date.now()}@example.test`, password: 'Testing123!', returnSecureToken: true }),
  });
  const account = await response.json(); token = account.idToken; uid = account.localId;
  expect(token).toBeTruthy();
});
beforeEach(async () => {
  const response = await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/demo-shark-empti/databases/(default)/documents`, { method: 'DELETE' });
  expect(response.ok).toBe(true);
  await seedServiceConsent(uid);
  const db = getAdminDb();
  await db.doc('arenaExams/exam').set({ schemaVersion: 2, questionCount: 1, title: 'Exam', config: { subject: 'math', grade: '12', topic: 'Math', type: 'Mixed', difficulty: 'Mixed', numQuestions: '1' }, totalAttempts: 0, authorId: 'other-author' });
  await db.doc('_arenaAnswerKeys/exam').set({ schemaVersion: 2, authorId: 'other-author', questions: [question] });
  await db.doc('posts/post').set({ title: 'Post', content: 'Body', subject: 'math', commentsCount: 0, likesCount: 0, likedBy: [], authorId: uid });
});
it('accepts long UTF-8 choices, rejects unlisted choices and keeps the original Arena attempt usable', async () => {
  const requestId = crypto.randomUUID();
  const correct = 'ộ'.repeat(2000);
  const choices = Array.from({ length: 50 }, (_, i) => ({
    ...question, question: 'Question ' + i, type: 'Multiple Choice', options: [correct, 'a', 'b', 'c'], correct,
  }));
  const db = getAdminDb();
  await db.doc('arenaExams/exam').update({ questionCount: choices.length, 'config.numQuestions': '50' });
  await db.doc('_arenaAnswerKeys/exam').update({ questions: choices });
  expect((await startAttempt(request({ requestId }), params)).status).toBe(200);
  const answers = choices.map(item => item.correct);
  expect(Buffer.byteLength(JSON.stringify(answers))).toBeGreaterThan(128_000);
  for (const value of ['other', '-']) {
    const invalid = [value, ...answers.slice(1)];
    expect((await submit(request({ requestId, answers: invalid }), params)).status).toBe(400);
  }
  const response = await submit(request({ requestId, answers }), params);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ score: 100 });
});

it('scores a listed minus independently from expiry and replays the same review and reward', async () => {
  const requestId = crypto.randomUUID();
  const db = getAdminDb();
  const item = { ...question, type: 'Multiple Choice', options: ['-', '+', '*', '/'], correct: '-' };
  await db.doc('arenaExams/exam').update({ questionCount: 2, 'config.numQuestions': '2', 'config.timeLimit': '1' });
  await db.doc('_arenaAnswerKeys/exam').update({ questions: [item, { ...item, question: 'Operator?' }] });
  expect((await startAttempt(request({ requestId }), params)).status).toBe(200);
  const body = { requestId, answers: ['-', ''] };
  expect((await submit(request(body), params)).status).toBe(400);
  await db.doc(`_arenaSessions/${arenaSessionId(uid, 'exam', requestId)}`).update({ startedAtMs: Date.now() - 60_100 });
  const response = await submit(request(body), params);
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result).toMatchObject({ score: 50, reviewResults: [
    { isCorrect: true, userAnswer: '-', errorCategory: null },
    { isCorrect: false, userAnswer: '-', errorCategory: 'Time Expired' },
  ] });
  expect(await (await submit(request(body), params)).json()).toEqual(result);
  expect((await db.doc('arenaExams/exam').get()).get('totalAttempts')).toBe(1);
  expect((await db.doc(`users/${uid}`).get()).get('sharkCoins') ?? 0).toBe(result.coinsAwarded);
});

it('rejects negative zero without consuming the Arena attempt, then accepts a single zero', async () => {
  const requestId = crypto.randomUUID();
  const db = getAdminDb();
  await db.doc('_arenaAnswerKeys/exam').update({ questions: [{ ...question, question: '1-1?', correct: '0' }] });
  expect((await startAttempt(request({ requestId }), params)).status).toBe(200);
  for (const value of ['-0', '-0,0', '0.0', '00']) {
    expect((await submit(request({ requestId, answers: [value] }), params)).status).toBe(400);
  }
  expect((await db.doc('arenaExams/exam').get()).get('totalAttempts')).toBe(0);
  const result = await submit(request({ requestId, answers: ['0'] }), params);
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({ score: 100, reviewResults: [{ userAnswer: '0', isCorrect: true }] });
});

it('rejects text and fake timeout markers before accepting a numeric Arena submission', async () => {
  const requestId = crypto.randomUUID();
  expect((await startAttempt(request({ requestId }), params)).status).toBe(200);
  for (const answer of ['four', '4 kg', '-', '', '4,', '.5', '-,25', '1-2', '--4', '4..0', '4.,0', '-1,25', '+4', ' 4', '00004', '-1000']) {
    expect((await submit(request({ requestId, answers: [answer] }), params)).status).toBe(400);
  }
  expect((await getAdminDb().doc('arenaExams/exam').get()).get('totalAttempts')).toBe(0);
  const result = await submit(request({ requestId, answers: ['4,0'] }), params);
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({ score: 100 });
});

it('commits one Arena attempt and one reward for concurrent retries', async () => {
  const body = { answers: ['4'], duration: 2, requestId: crypto.randomUUID() };
  expect((await startAttempt(request({ requestId: body.requestId }), params)).status).toBe(200);
  const responses = await Promise.all([submit(request(body), params), submit(request(body), params)]);
  expect(responses.map(r => r.status)).toEqual([200, 200]);
  expect(await responses[0].json()).toEqual(await responses[1].json());
  const db = getAdminDb();
  expect((await db.collection('arenaExams/exam/attempts').get()).size).toBe(1);
  expect((await db.doc('arenaExams/exam').get()).get('totalAttempts')).toBe(1);
  expect((await db.doc(`users/${uid}`).get()).get('sharkCoins')).toBeGreaterThan(0);
  expect((await submit(request({ ...body, answers: ['3'] }), params)).status).toBe(409);
});
it.each([0, -5, 0.001, Number.MAX_VALUE, undefined])('derives duration from server state despite supplied duration %s', async duration => {
  const requestId = crypto.randomUUID();
  expect((await startAttempt(request({ requestId }), params)).status).toBe(200);
  const db = getAdminDb();
  const session = db.doc(`_arenaSessions/${arenaSessionId(uid, 'exam', requestId)}`);
  await session.update({ startedAtMs: Date.now() - 20_000 });
  const body = { requestId, answers: ['4'], duration };
  const result = await submit(request(body), params);
  expect(result.status).toBe(200);
  const stored = (await db.collection('arenaExams/exam/attempts').get()).docs[0].data();
  expect(stored.duration).toBeGreaterThanOrEqual(20);
  expect(stored.duration).toBeLessThan(30);
  expect(stored.timingVersion).toBe(1);
  expect((await submit(request({ ...body, duration: 0 }), params)).status).toBe(200);
  expect((await db.collection('arenaExams/exam/attempts').get()).size).toBe(1);
  // Even if a receipt is removed, the consumed session cannot mint another reward.
  for (const receipt of (await db.collection('_requestReceipts').get()).docs) await receipt.ref.delete();
  expect((await submit(request(body), params)).status).toBe(200);
  expect((await db.collection('arenaExams/exam/attempts').get()).size).toBe(1);
});
it('requires a started, unexpired session for the same user and exam and never resets its clock on retry', async () => {
  const requestId = crypto.randomUUID();
  const body = { requestId, answers: ['4'] };
  expect((await submit(request(body), params)).status).toBe(409);
  expect((await submit(request({ answers: ['4'] }), params)).status).toBe(400);
  const starts = await Promise.all([startAttempt(request({ requestId }), params), startAttempt(request({ requestId }), params)]);
  expect(starts.map(r => r.status)).toEqual([200, 200]);
  const db = getAdminDb();
  const ref = db.doc(`_arenaSessions/${arenaSessionId(uid, 'exam', requestId)}`);
  const original = (await ref.get()).get('startedAtMs');
  expect((await startAttempt(request({ requestId }), params)).status).toBe(200);
  expect((await ref.get()).get('startedAtMs')).toBe(original);
  await ref.update({ uid: 'another-account' });
  expect((await submit(request(body), params)).status).toBe(409);
  await ref.update({ uid, startedAtMs: Date.now() - ARENA_SESSION_TTL_MS });
  expect((await submit(request(body), params)).status).toBe(409);
  expect((await db.collection('arenaExams/exam/attempts').get()).size).toBe(0);
});
it('awards the global pioneer bonus once, including another user and a retake', async () => {
  const signup = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=test`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
  });
  const other = await signup.json();
  await seedServiceConsent(other.localId);
  const bonuses = [];
  for (const bearer of [token, other.idToken, token]) {
    const requestId = crypto.randomUUID();
    expect((await startAttempt(request({ requestId }, undefined, bearer), params)).status).toBe(200);
    const response = await submit(request({ requestId, answers: ['4'] }, undefined, bearer), params);
    expect(response.status).toBe(200);
    bonuses.push(await response.json());
  }
  expect(bonuses.map(r => r.isFirstAttempt)).toEqual([true, false, false]);
  expect(bonuses.map(r => r.coinsAwarded)).toEqual([150, 100, 0]);
  expect((await getAdminDb().collection('arenaExams/exam/attempts').get()).size).toBe(2);
});
it('rejects invalid tokens, null payloads and legacy free-text exams', async () => {
  expect((await submit(request({}, undefined, 'invalid'), params)).status).toBe(401);
  expect((await submit(request(null), params)).status).toBe(400);
  await getAdminDb().doc('_arenaAnswerKeys/exam').update({ questions: [{ ...question, correct: 'four' }] });
  expect((await submit(request({ answers: ['four'], requestId: crypto.randomUUID() }), params)).status).toBe(409);
});
it('creates a comment once and decrements the counter on authorized delete', async () => {
  const body = { content: 'Hello', requestId: crypto.randomUUID() };
  expect((await comment(request(body), postParams)).status).toBe(201);
  expect((await comment(request(body), postParams)).status).toBe(201);
  const db = getAdminDb();
  const comments = await db.collection('posts/post/comments').get();
  expect(comments.size).toBe(1);
  expect((await db.doc('posts/post').get()).get('commentsCount')).toBe(1);
  const deletion = new NextRequest(`http://localhost/api/forum/post/comments?commentId=${comments.docs[0].id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  expect((await deleteComment(deletion, postParams)).status).toBe(200);
  expect((await db.doc('posts/post').get()).get('commentsCount')).toBe(0);
});

it.each(['maintenance', 'lock', 'consent'] as const)('rechecks %s after post visibility cutover before deleting descendants', async barrier => {
  const db = getAdminDb(), child = db.doc('posts/post/comments/keep');
  await child.set({ content: 'Retain until cleanup is writable' });
  const original = db.runTransaction.bind(db);
  let injected = false;
  vi.spyOn(db, 'runTransaction').mockImplementation(async (callback, options) => {
    const result = await original(callback, options);
    if (!injected && (await db.doc('_forumDeletions/post').get()).exists) {
      injected = true;
      if (barrier === 'maintenance') await db.doc('_serviceState/maintenance').set({ active: true, expiresAtMs: Date.now() + 60000 });
      else if (barrier === 'lock') await db.doc('_accountLocks/' + uid).set({ status: 'deleting' });
      else await db.doc('_serviceConsents/' + uid).delete();
    }
    return result;
  });
  const response = await deletePost(new NextRequest('http://localhost/api/forum/post', { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } }), postParams);
  expect(response.status).toBe(barrier === 'maintenance' ? 503 : barrier === 'lock' ? 409 : 403);
  expect((await child.get()).exists).toBe(true);
  expect((await db.doc('posts/post').get()).exists).toBe(false);
  expect((await db.doc('_forumDeletions/post').get()).get('status')).toBe('pending');
});
it('recursively deletes more than 500 descendants and keeps owner retries idempotent', async () => {
  const db = getAdminDb();
  const writer = db.bulkWriter();
  for (let i = 0; i < 501; i++) writer.set(db.doc(`posts/post/comments/${i}`), { authorId: uid, content: 'Comment' });
  writer.set(db.doc('posts/post/comments/0/nested/child'), { content: 'Nested descendant' });
  writer.set(db.doc('posts/post/legacy/missing/nested/orphan'), { content: 'Missing parent descendant' });
  writer.set(db.doc('posts/post/legacy/' + 'x'.repeat(300)), { content: 'Long legacy ID' });
  await writer.close();
  const deletion = () => new NextRequest('http://localhost/api/forum/post', { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  expect((await deletePost(deletion(), postParams)).status).toBe(200);
  expect((await db.doc('posts/post').get()).exists).toBe(false);
  expect((await db.collection('posts/post/comments').get()).empty).toBe(true);
  expect((await db.doc('posts/post/comments/0/nested/child').get()).exists).toBe(false);
  expect((await db.doc('posts/post/legacy/missing/nested/orphan').get()).exists).toBe(false);
  expect((await db.doc('posts/post/legacy/' + 'x'.repeat(300)).get()).exists).toBe(false);
  expect((await db.doc('_forumDeletions/post').get()).get('status')).toBe('complete');
  expect((await deletePost(deletion(), postParams)).status).toBe(200);
});
it('halts between cleanup batches and resumes remaining descendants after maintenance', async () => {
  const db = getAdminDb(), batch = db.batch();
  for (let i = 0; i < 105; i++) batch.set(db.doc('posts/post/comments/' + String(i).padStart(3, '0')), { content: 'Comment' });
  await batch.commit();
  const original = db.runTransaction.bind(db); let paused = false;
  vi.spyOn(db, 'runTransaction').mockImplementation(async (callback, options) => {
    const result = await original(callback, options);
    if (!paused && (await db.doc('_forumDeletions/post').get()).exists && (await db.collection('posts/post/comments').count().get()).data().count === 5) {
      paused = true;
      await db.doc('_serviceState/maintenance').set({ active: true, expiresAtMs: Date.now() + 60000 });
    }
    return result;
  });
  const deletion = () => new NextRequest('http://localhost/api/forum/post', { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
  expect((await deletePost(deletion(), postParams)).status).toBe(503);
  expect((await db.collection('posts/post/comments').get()).size).toBe(5);
  expect((await db.doc('_forumDeletions/post').get()).get('status')).toBe('pending');
  await db.doc('_serviceState/maintenance').delete();
  expect((await deletePost(deletion(), postParams)).status).toBe(200);
  expect((await db.collection('posts/post/comments').get()).empty).toBe(true);
  expect((await db.doc('_forumDeletions/post').get()).get('status')).toBe('complete');
});
it('guards tombstone completion when the backup barrier starts after the last descendants are deleted', async () => {
  const db = getAdminDb(); await db.doc('posts/post/comments/last').set({ content: 'Last' });
  const original = db.runTransaction.bind(db); let paused = false;
  vi.spyOn(db, 'runTransaction').mockImplementation(async (callback, options) => {
    const result = await original(callback, options);
    if (!paused && (await db.doc('_forumDeletions/post').get()).get('status') === 'pending' && (await db.collection('posts/post/comments').get()).empty) {
      paused = true; await db.doc('_serviceState/maintenance').set({ active: true, expiresAtMs: Date.now() + 60000 });
    }
    return result;
  });
  const deletion = () => new NextRequest('http://localhost/api/forum/post', { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
  expect((await deletePost(deletion(), postParams)).status).toBe(503);
  expect((await db.doc('_forumDeletions/post').get()).get('status')).toBe('pending');
  await db.doc('_serviceState/maintenance').delete();
  expect((await deletePost(deletion(), postParams)).status).toBe(200);
  expect((await db.doc('_forumDeletions/post').get()).get('status')).toBe('complete');
});

it('cannot leave a new comment behind when creation races the parent visibility cutover', async () => {
  const deletion = new NextRequest('http://localhost/api/forum/post', { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  const [created, removed] = await Promise.all([comment(request({ content: 'Racing comment' }), postParams), deletePost(deletion, postParams)]);
  expect([201, 404]).toContain(created.status);
  expect(removed.status).toBe(200);
  expect((await getAdminDb().collection('posts/post/comments').get()).empty).toBe(true);
  expect((await comment(request({ content: 'After deletion' }), postParams)).status).toBe(404);
});

it('creates one validated Arena exam for concurrent retries', async () => {
  const body = { title: 'Exam', config: { subject: 'math', grade: '12', topic: 'Math', type: 'Mixed', difficulty: 'Mixed', numQuestions: '1', timeLimit: '999' }, questions: [question], requestId: crypto.randomUUID() };
  const responses = await Promise.all([createExam(request(body)), createExam(request(body))]);
  expect(responses.map(response => response.status)).toEqual([201, 201]);
  const first = await responses[0].json();
  expect(await responses[1].json()).toEqual(first);
  expect((await getAdminDb().collection('arenaExams').get()).size).toBe(2);
});

it('preserves an expired ranked session but gives a new request a full practice clock and no award', async () => {
  const db = getAdminDb();
  await db.doc('arenaExams/exam').update({ 'config.timeLimit': '1' });
  const original = crypto.randomUUID();
  await startAttempt(request({ requestId: original }), params);
  const expired = Date.now() - 120_000;
  const eligibility = (await db.collection('_arenaEligibility').get()).docs[0].ref;
  await eligibility.update({ firstStartedAtMs: expired });
  await db.doc(`_arenaSessions/${arenaSessionId(uid, 'exam', original)}`).update({ startedAtMs: expired });
  expect((await (await startAttempt(request({ requestId: original }), params)).json()).startedAtMs).toBe(expired);
  const requestId = crypto.randomUUID();
  const now = Date.now();
  const timing = await (await startAttempt(request({ requestId }), params)).json();
  expect(timing.startedAtMs).toBeGreaterThanOrEqual(now);
  const result = await (await submit(request({ requestId, answers: ['4'] }), params)).json();
  expect(result).toMatchObject({ score: 100, ranked: false, coinsAwarded: 0 });
  expect((await eligibility.get()).get('firstStartedAtMs')).toBe(expired);
});

it('reads an old zero key without changing its stored spelling or accepting it as a submission', async () => {
  const ref = getAdminDb().doc('_arenaAnswerKeys/exam');
  const requestId = crypto.randomUUID();
  await ref.update({ questions: [{ ...question, question: '1-1?', correct: '0.0' }] });
  const started = await startAttempt(request({ requestId }), params);
  expect(started.status).toBe(200);
  expect((await started.json()).questions[0]).not.toHaveProperty('correct');
  expect((await submit(request({ requestId, answers: ['0.0'] }), params)).status).toBe(400);
  const response = await submit(request({ requestId, answers: ['0'] }), params);
  expect(await response.json()).toMatchObject({ score: 100, reviewResults: [{ correct: '0' }] });
  expect((await ref.get()).get('questions')[0].correct).toBe('0.0');
});
