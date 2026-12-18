import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { requireLocalEmulators } from './lib/demo-build.mjs';
import { encryptArtifact, decryptArtifact, digest } from '../src/lib/jobs/crypto';
import { restoreBackup } from '../src/lib/jobs/restore';
import { finalizeRestoredDeletions, releaseDeletionCutover, RESTORE_MARKER } from '../src/lib/jobs/restore-cutover';
import type { Artifact } from '../src/lib/jobs/types';
import { history } from '../tests/fixtures/quiz';

const identities = 1_000;
const sessions = 10;
const uid = (n: number) => 'learner-' + n;

/** Synthetic encrypted parts held in memory. No credentials, bucket or deployed project required. */
function archive() {
  const blobs = new Map<string, Buffer>();
  const artifacts: Artifact[] = [];
  function add(value: object, records: number) {
    const name = 'part-' + artifacts.length;
    const bytes = Buffer.from(JSON.stringify(value));
    const blob = encryptArtifact(bytes, name);
    blobs.set(name, blob);
    artifacts.push({ name, fileId: name, records, bytes: blob.length, sha256: digest(blob),
      plaintextSha256: digest(bytes), expiresAtMs: Date.now() + 3_600_000 });
  }
  for (let i = 0; i < identities; i += 10) {
    const documents = Array.from({ length: 10 * sessions }, (_, n) => ({
      path: 'users/' + uid(i + Math.floor(n / sessions)) + '/history/quiz-' + (n % sessions),
      data: { ...history, date: new Date(history.date).toISOString() },
    }));
    add({ kind: 'firestore', documents }, documents.length);
  }
  for (let i = 0; i < identities; i += 100) {
    const users = Array.from({ length: 100 }, (_, n) => ({
      uid: uid(i + n), email: uid(i + n) + '@example.invalid', displayName: uid(i + n), photoURL: null,
      emailVerified: true, disabled: false, customClaims: { learner: true },
      providers: [{ providerId: 'google.com', uid: 'google-' + uid(i + n) }],
    }));
    add({ kind: 'auth', users }, users.length);
  }
  add({ format: 'shark-backup-v1', writeWindowStartedAtMs: Date.now(), artifacts: [...artifacts] }, 0);
  return { artifacts, currentDeletedUids: new Set([uid(0)]), read: async (part: Artifact) => {
    const blob = blobs.get(part.name);
    assert.ok(blob);
    assert.equal(digest(blob), part.sha256);
    const data = decryptArtifact(blob, part.name);
    assert.equal(digest(data), part.plaintextSha256);
    return data;
  } };
}

async function run() {
  requireLocalEmulators();
  assert.equal(process.env.GCLOUD_PROJECT, 'demo-shark-empti');
  process.env.JOB_ENCRYPTION_KEY = randomBytes(32).toString('base64');
  const apps: App[] = [];
  const fresh = () => {
    const projectId = 'demo-recovery-' + randomUUID().slice(0, 8);
    const app = initializeApp({ projectId }, projectId);
    apps.push(app);
    return { projectId, db: getFirestore(app), auth: getAuth(app) };
  };
  try {
    const source = fresh(), partial = fresh(), snapshot = archive(), jobId = randomUUID();
    const importBatch = partial.auth.importUsers.bind(partial.auth);
    let started = 0, attempts = 0;
    partial.auth.importUsers = async records => {
      if (++attempts === 2) {
        started = performance.now();
        throw new Error('Interrupted Auth import');
      }
      return importBatch(records);
    };
    await assert.rejects(restoreBackup({ ...partial, ...snapshot }), /Interrupted Auth import/);
    assert.equal(attempts, 2);
    assert.equal((await partial.auth.listUsers(100)).users.length, 99);
    await assert.rejects(restoreBackup({ ...partial, ...snapshot }), { code: 'APP-RESTORE-TARGET' });
    const target = fresh();
    const imported = await restoreBackup({ ...target, ...snapshot });
    assert.equal(imported.documents, (identities - 1) * sessions);
    assert.equal(imported.users, identities - 1);
    await target.db.doc(RESTORE_MARKER).create({ sourceProject: source.projectId, jobId, phase: 'restored' });
    await source.db.doc('_deletionJournal/' + uid(1)).set({ uid: uid(1) });
    const final = await finalizeRestoredDeletions(source.db, target.db, target.auth, jobId, source.projectId);
    assert.ok(final.verified);
    const retained = (await target.auth.listUsers(1000)).users;
    assert.equal(retained.length, identities - 2);
    const owners = new Set(retained.map(user => user.uid));
    for (const user of retained) {
      assert.equal(user.providerData[0].uid, 'google-' + user.uid);
      assert.equal(user.customClaims?.learner, true);
    }
    assert.ok(!owners.has(uid(0)) && !owners.has(uid(1)));
    const rows = await target.db.collectionGroup('history').select('date').get();
    assert.equal(rows.size, (identities - 2) * sessions);
    for (const row of rows.docs) {
      assert.ok(owners.has(row.ref.path.split('/')[1]));
      assert.equal(row.get('date').toMillis(), history.date);
    }
    await releaseDeletionCutover(source.db, jobId, target.projectId);
    const elapsedMs = Math.ceil(performance.now() - started);
    console.log({ environment: 'local Emulators', identities, history: identities * sessions,
      parts: snapshot.artifacts.length, verifiedUsers: retained.length, verifiedHistory: rows.size, elapsedMs });
    assert.ok(elapsedMs > 0 && elapsedMs < 4 * 60 * 60 * 1000);
  } finally {
    await Promise.all(apps.map(app => deleteApp(app)));
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
