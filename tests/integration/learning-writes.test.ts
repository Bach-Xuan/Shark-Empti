import { createHash } from 'node:crypto';
import { canonicalJson } from '@/lib/canonical-json';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { Timestamp } from 'firebase-admin/firestore';
vi.mock('server-only', () => ({}));
import { PUT, PATCH } from '@/app/api/learning/[kind]/[recordId]/route';
import { getAdminDb } from '@/lib/firebase-admin';
import { seedServiceConsent } from '../fixtures/service-consent';
import { history, assessed as analysis } from '../fixtures/quiz';

let uid: string, token: string, otherUid: string, otherToken: string;
const question = { question: '2+2?', correct: '4', explanation: 'Addition', type: 'Multiple Choice', options: ['4', '3', '2', '1'] };
const bodies = {
  history: { ...history, schemaVersion: 2, analysis },
  flashcards: { sourceType: 'manual', sourceValue: 'Addition', cards: [{ front: '2+2?', back: '4' }] },
  practice: { concept: 'Addition', questions: [question], userAnswers: [{ ...question, userAnswer: '4', isCorrect: true }], score: 100 },
};
const context = (kind: string, recordId: string) => ({ params: Promise.resolve({ kind, recordId }) });
function request(data: unknown, method = 'PUT', bearer = token) {
  return new Request('http://localhost/api/learning', { method, headers: bearer ? { Authorization: `Bearer ${bearer}` } : {}, body: JSON.stringify(data) });
}
beforeAll(async () => {
  for (let index = 0; index < 2; index++) {
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=test`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
    });
    const account = await response.json();
    if (!index) { uid = account.localId; token = account.idToken; } else { otherUid = account.localId; otherToken = account.idToken; }
  }
});
beforeEach(async () => {
  const cleared = await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/demo-shark-empti/databases/(default)/documents`, { method: 'DELETE' });
  expect(cleared.ok).toBe(true);
  await seedServiceConsent(uid, otherUid);
});
it.each(['history', 'flashcards', 'practice'] as const)('persists validated %s once under concurrent/lost-response retries with canonical timestamps', async kind => {
  const id = crypto.randomUUID(), input = bodies[kind];
  const results = await Promise.all([PUT(request(input), context(kind, id)), PUT(request(input), context(kind, id))]);
  expect(results.map(response => response.status).sort()).toEqual([200, 201]);
  const ref = getAdminDb().doc(`users/${uid}/${kind}/${id}`), saved = (await ref.get()).data()!;
  expect(saved.userId).toBe(uid); expect(saved.writeFingerprint).toMatch(/^[a-f0-9]{64}$/);
  const field = kind === 'history' ? 'date' : 'createdAt';
  expect(saved[field]).toBeInstanceOf(Timestamp);
  if (kind === 'history') expect(saved.date.toMillis()).toBe(history.date);
  expect((await PUT(request(input), context(kind, id))).status).toBe(200);
  expect((await ref.get()).get(field).isEqual(saved[field])).toBe(true);
  expect((await ref.parent.get()).size).toBe(1);
  const changed = kind === 'flashcards' ? { ...bodies.flashcards, sourceValue: 'Changed' }
    : kind === 'history' ? { ...bodies.history, totalTime: 2 } : { ...bodies.practice, concept: 'Changed' };
  expect((await PUT(request(changed), context(kind, id))).status).toBe(409);
  const legacy = saved[field].toDate().toISOString();
  await ref.update({ [field]: legacy });
  expect((await PUT(request(input), context(kind, id))).status).toBe(200);
  expect((await ref.get()).get(field).toMillis()).toBe(Date.parse(legacy));
});
it('requires a single zero in Quiz and both Practice formats before consuming the write ID', async () => {
  const short = { question: '1-1?', correct: '0', explanation: 'Subtract.', type: 'Short Answer' };
  const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  for (const userAnswer of ['-0', '0,0', '00', '0']) {
    const answer = { userAnswer, isCorrect: true };
    const result = { ...short, ...answer };
    const record = { ...bodies.history, config: { ...history.config, type: 'Short Answer' },
      quizResults: [{ ...result, difficulty: 'Recognition', timeTakenSeconds: 2 }] };
    const legacy = { ...bodies.practice, questions: [short], userAnswers: [result] };
    const compact = { ...legacy, schemaVersion: 2, userAnswers: [answer] };
    for (const [index, data] of [record, legacy, compact].entries()) {
      const response = await PUT(request(data), context(index ? 'practice' : 'history', ids[index]));
      expect(response.status).toBe(userAnswer === '0' ? 201 : 400);
    }
  }
});

it('saves four-slot decimal answers with equivalent separators for Quiz and Practice', async () => {
  const short = { ...question, question: '2.5 - 4?', options: undefined, type: 'Short Answer', correct: '-1.5' };
  const response = { ...short, userAnswer: '-1,5', isCorrect: true };
  const record = { ...bodies.history, config: { ...history.config, type: 'Short Answer' }, quizResults: [{ ...response, difficulty: 'Recognition', timeTakenSeconds: 2 }] };
  const practice = { ...bodies.practice, questions: [short], userAnswers: [response], score: 100 };
  expect((await PUT(request(record), context('history', crypto.randomUUID()))).status).toBe(201);
  expect((await PUT(request(practice), context('practice', crypto.randomUUID()))).status).toBe(201);
});
it.each(['four', '.5', ',5', '-.25', '-,25', '1-2', '0.-5', '4.', '4,.0', '-1.25', '+4', '00004', '-1000', '-'])('denies invalid short answer %s in personal history and practice', async userAnswer => {
  const short = { ...question, options: undefined, type: 'Short Answer' };
  const response = { ...short, userAnswer, isCorrect: false };
  const record = { ...bodies.history, config: { ...history.config, type: 'Short Answer' }, quizResults: [{ ...response, difficulty: 'Recognition', timeTakenSeconds: 2 }] };
  expect((await PUT(request(record), context('history', crypto.randomUUID()))).status).toBe(400);
  const practice = { ...bodies.practice, questions: [short], userAnswers: [response], score: 0 };
  expect((await PUT(request(practice), context('practice', crypto.randomUUID()))).status).toBe(400);
});
it.each([
  ['history', { ...bodies.history, userId: 'forged' }], ['history', { ...bodies.history, date: '2026-09-03' }],
  ['history', { ...bodies.history, date: Date.now() + 86_400_000 }], ['history', { ...bodies.history, quizResults: [null] }],
  ['history', { ...bodies.history, config: { ...history.config, numQuestions: '2' } }],
  ['history', { ...bodies.history, quizResults: [{ ...history.quizResults[0], nestedSecret: true }] }],
  ['history', { ...bodies.history, quizResults: [{ ...history.quizResults[0], options: ['4'] }] }],
  ['flashcards', { ...bodies.flashcards, createdAt: 1 }], ['flashcards', { ...bodies.flashcards, cards: [{ front: 1, back: '4' }] }],
  ['flashcards', { ...bodies.flashcards, cards: Array.from({ length: 51 }, () => ({ front: 'Q', back: 'A' })) }],
  ['practice', { ...bodies.practice, userAnswers: [] }], ['practice', { ...bodies.practice, score: 0 }],
  ['practice', { ...bodies.practice, userAnswers: [{ ...bodies.practice.userAnswers[0], question: 'Another question' }] }],
])('rejects forged or malformed %s structures %# without persistence', async (kind, body) => {
  const response = await PUT(request(body), context(kind as string, crypto.randomUUID()));
  expect(response.status).toBe(400);
  expect((await getAdminDb().collection(`users/${uid}/${kind}`).get()).empty).toBe(true);
});
it('rejects oversized valid structures below the stream limit as well as oversized streams', async () => {
  const body = { ...bodies.flashcards, cards: Array.from({ length: 20 }, () => ({ front: 'x'.repeat(19000), back: 'x'.repeat(19000) })) };
  expect((await PUT(request(body), context('flashcards', crypto.randomUUID()))).status).toBe(413);
  expect((await PUT(request({ padding: 'x'.repeat(800001) }), context('history', crypto.randomUUID()))).status).toBe(413);
});
it('attaches feedback without changing completion, answers or creation identity, and replay cannot roll it back', async () => {
  const id = crypto.randomUUID(), initial = { ...bodies.history, analysis: undefined };
  expect((await PUT(request(initial), context('history', id))).status).toBe(201);
  const ref = getAdminDb().doc(`users/${uid}/history/${id}`), before = (await ref.get()).data()!;
  const feedback = { analysis, topicEn: 'Addition', topicVi: 'Phép cộng' };
  await ref.update({ date: before.date.toDate().toISOString() });
  expect((await PATCH(request(feedback, 'PATCH'), context('history', id))).status).toBe(200);
  expect((await PATCH(request(feedback, 'PATCH'), context('history', id))).status).toBe(200);
  expect((await PUT(request(initial), context('history', id))).status).toBe(200);
  const after = (await ref.get()).data()!;
  expect(after.date.isEqual(before.date)).toBe(true); expect(after.quizResults).toEqual(before.quizResults);
  expect(after.writeFingerprint).toBe(before.writeFingerprint); expect(after.analysis).toEqual(analysis);
  expect(after.config).toMatchObject({ topicEn: 'Addition', topicVi: 'Phép cộng' });
  expect((await PATCH(request({ ...feedback, date: 1 }, 'PATCH'), context('history', id))).status).toBe(400);
  expect((await PATCH(request(feedback, 'PATCH', otherToken), context('history', id))).status).toBe(404);
});
it('keeps legacy history feedback recovery non-destructive and refuses invalid legacy core data', async () => {
  const ref = getAdminDb().doc(`users/${uid}/history/legacy`);
  await ref.set({ ...history, config: { ...history.config, preservedNested: 'Retain nested' }, date: new Date(history.date).toISOString(), preservedUnknown: 'Retain' });
  const feedback = { analysis, topicEn: 'Addition', topicVi: 'Phép cộng' };
  expect((await PATCH(request(feedback, 'PATCH'), context('history', 'legacy'))).status).toBe(200);
  expect((await ref.get()).get('date').isEqual(Timestamp.fromMillis(history.date))).toBe(true);
  expect((await ref.get()).get('preservedUnknown')).toBe('Retain');
  expect((await ref.get()).get('config.preservedNested')).toBe('Retain nested');
  await ref.update({ quizResults: [null] });
  expect((await PATCH(request(feedback, 'PATCH'), context('history', 'legacy'))).status).toBe(409);
});
it('rejects unknown routes, forged identity, missing authentication and active write barriers', async () => {
  const id = crypto.randomUUID();
  expect((await PUT(request(bodies.history, 'PUT', ''), context('history', id))).status).toBe(401);
  expect((await PUT(request(bodies.history), context('unknown', id))).status).toBe(400);
  expect((await PUT(request(bodies.history), context('history', '../bad'))).status).toBe(400);
  const db = getAdminDb();
  await db.doc('_accountLocks/' + uid).set({ status: 'synthetic-save-failure' });
  expect((await PUT(request(bodies.history), context('history', id))).status).toBe(409);
  await db.doc('_accountLocks/' + uid).delete();
  await db.doc('_serviceState/maintenance').set({ active: true, expiresAtMs: Date.now() + 60000 });
  expect((await PUT(request(bodies.history), context('history', id))).status).toBe(503);
  await db.doc('_serviceState/maintenance').delete(); await db.doc('_serviceConsents/' + uid).delete();
  expect((await PUT(request(bodies.history), context('history', id))).status).toBe(403);
});
it.each(['lock', 'consent'])('rechecks %s after admission and body parsing before committing', async barrier => {
  const id = crypto.randomUUID(), db = getAdminDb();
  const body = new ReadableStream({ async pull(controller) {
    if (barrier === 'lock') await db.doc('_accountLocks/' + uid).set({ status: 'deleting' });
    else await db.doc('_serviceConsents/' + uid).delete();
    controller.enqueue(new TextEncoder().encode(JSON.stringify(bodies.history))); controller.close();
  } }, { highWaterMark: 0 });
  const streamed = new Request('http://localhost/api/learning', { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body, duplex: 'half' } as RequestInit);
  expect((await PUT(streamed, context('history', id))).status).toBe(barrier === 'lock' ? 409 : 403);
  expect((await db.doc(`users/${uid}/history/${id}`).get()).exists).toBe(false);
});
it('reserves the last write allowance atomically across owners and leaves rejected records absent', async () => {
  const db = getAdminDb();
  await db.doc('_requestBudgets/learning-write_global').set({ tokens: 1, bytes: 240000000, updatedAtMs: Date.now() + 60000 });
  const results = await Promise.all([PUT(request(bodies.history), context('history', crypto.randomUUID())),
    PUT(request(bodies.history, 'PUT', otherToken), context('history', crypto.randomUUID()))]);
  expect(results.map(response => response.status).sort()).toEqual([201, 429]);
  const saved = await Promise.all([uid, otherUid].map(owner => db.collection(`users/${owner}/history`).get()));
  expect(saved.reduce((sum, page) => sum + page.size, 0)).toBe(1);
});

it('accepts the same legacy Practice under compact replay without overwriting it', async () => {
  const id = crypto.randomUUID(), ctx = context('practice', id);
  expect((await PUT(request(bodies.practice), ctx)).status).toBe(201);
  const compact = { ...bodies.practice, schemaVersion: 2, userAnswers: [{ userAnswer: '4', isCorrect: true }] };
  expect((await PUT(request(compact), ctx)).status).toBe(200);
  expect((await PUT(request({ ...compact, userAnswers: [{ userAnswer: '3', isCorrect: false }], score: 0 }), ctx)).status).toBe(409);
  expect((await getAdminDb().doc(`users/${uid}/practice/${id}`).get()).get('userAnswers')).toEqual(bodies.practice.userAnswers);
});

it('requires fixed settings, evidence and consistent item labels on new history writes', async () => {
  const missed = { ...history.quizResults[0], userAnswer: '3', isCorrect: false, errorCategory: 'Concept Error' };
  const mismatched = { ...analysis, mistakes: [{ questionIndex: 0, category: 'Reasoning Error' }], errorCategories: { 'Reasoning Error': 1 } };
  for (const change of [
    { config: { ...history.config, difficulty: 'Master' } },
    { config: { ...history.config, type: 'Short Answer' } },
    { analysis: history.analysis },
    { quizResults: [missed], analysis: mismatched },
  ]) expect((await PUT(request({ ...bodies.history, ...change }), context('history', crypto.randomUUID()))).status).toBe(400);
});

it('recognizes the former 23/40 fingerprint without rewriting a historical percentage', async () => {
  const id = crypto.randomUUID();
  const ref = getAdminDb().doc(`users/${uid}/practice/${id}`);
  const questions = Array(40).fill(question);
  const userAnswers = questions.map((_, i) => ({ userAnswer: i < 23 ? '4' : '3', isCorrect: i < 23 }));
  const original = { concept: 'Math', questions, userAnswers: userAnswers.map(answer => ({ ...question, ...answer })), score: 57 };
  const writeFingerprint = createHash('sha256').update(canonicalJson([uid, 'practice', id, original])).digest('hex');
  await ref.set({ ...original, userId: uid, writeFingerprint, createdAt: Timestamp.now() });
  const replay = { ...original, schemaVersion: 2, userAnswers, score: 58 };
  expect((await PUT(request(replay), context('practice', id))).status).toBe(200);
  expect((await ref.get()).get('score')).toBe(57);
});
