import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { requireLocalEmulators } from './lib/demo-build.mjs';
import { PUT } from '../src/app/api/learning/[kind]/[recordId]/route';
import { seedServiceConsent } from '../tests/fixtures/service-consent';
import { getAdminDb } from '../src/lib/firebase-admin';

/** Route-handler timings include token verification and Emulator transactions, excluding HTTP transport. */
async function measure() {
  requireLocalEmulators();
  assert.equal(process.env.GCLOUD_PROJECT, 'demo-shark-empti');
  const account = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=test`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(account.ok, true);
  const { localId, idToken } = await account.json();
  assert.ok(localId && idToken);
  await seedServiceConsent(localId);
  const body = JSON.stringify({ sourceType: 'manual', sourceValue: 'Addition', cards: [{ front: '2+2?', back: '4' }] });
  const times = { create: [] as number[], replay: [] as number[] };
  const samples = 20;
  for (let index = 0; index <= samples; index++) {
    const recordId = randomUUID();
    for (const mode of ['create', 'replay'] as const) {
      const request = new Request('http://localhost/api/learning', { method: 'PUT', headers: { Authorization: 'Bearer ' + idToken }, body });
      const start = performance.now();
      const result = await PUT(request, { params: Promise.resolve({ kind: 'flashcards', recordId }) });
      const elapsed = performance.now() - start;
      assert.equal(result.status, mode === 'create' ? 201 : 200);
      assert.equal((await result.json()).recordId, recordId);
      if (index) times[mode].push(elapsed);
    }
  }
  assert.equal((await getAdminDb().collection('users/' + localId + '/flashcards').get()).size, samples + 1);
  for (const [mode, values] of Object.entries(times)) {
    assert.equal(values.length, samples);
    values.sort((a, b) => a - b);
    console.log(mode, { samples, p50Ms: values[9], p95Ms: values[18] });
  }
}
measure().catch(error => { console.error(error); process.exitCode = 1; });
