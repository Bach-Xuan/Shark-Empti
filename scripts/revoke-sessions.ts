import { parseArgs } from 'node:util';
import { getAdminAuth, getAdminDb } from '../src/lib/firebase-admin';
import { isDocumentId } from '../src/lib/document-id';
import { revokeSessions } from '../src/lib/revoke-sessions';

async function main() {
  const { values: { project, uid, apply } } = parseArgs({ options: {
    project: { type: 'string' }, uid: { type: 'string' }, apply: { type: 'boolean' },
  } });
  const env = process.env;
  const demo = Boolean(env.FIREBASE_AUTH_EMULATOR_HOST || env.FIRESTORE_EMULATOR_HOST);
  if (!isDocumentId(uid) || !project || project.startsWith('demo-') !== demo ||
    (demo ? !env.FIREBASE_AUTH_EMULATOR_HOST || !env.FIRESTORE_EMULATOR_HOST || env.GCLOUD_PROJECT !== project
      : env.FIREBASE_ADMIN_PROJECT_ID !== project)) throw new Error('Check project and UID.');
  const auth = getAdminAuth();
  await auth.getUser(uid);
  if (!apply) return console.info('Account found. Dry run only. Use --apply to revoke all current sessions.');
  await revokeSessions(getAdminDb(), auth, uid);
  console.info('Sessions revoked. Fresh authentication required.');
}
main().catch(() => {
  console.error('Revocation not confirmed. Check project, UID and Auth. A pending Firestore block must remain until retry succeeds.');
  process.exitCode = 1;
});
