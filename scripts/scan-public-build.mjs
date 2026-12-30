import fs from 'node:fs';
import path from 'node:path';
import { credentialScan } from './lib/credential-scan.mjs';

const secrets = Object.entries(process.env).filter(([key]) =>
  !key.startsWith('NEXT_PUBLIC_') && /(?:_API_KEY|_APPLICATION_KEY|_PRIVATE_KEY|_SECRET|_TOKEN|_ENCRYPTION_KEY|_SIGNING_KEY)$/.test(key)
).map(([, value]) => value);
const totals = { files: 0, scripts: 0, firebase: 0, tokens: 0, violations: 0 };
function visit(file) {
  const stat = fs.lstatSync(file);
  if (stat.isSymbolicLink()) throw new Error('Unexpected link under a public build directory');
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(file)) visit(path.join(file, name));
    return;
  }
  const { findings, firebase, tokens } = credentialScan(fs.readFileSync(file, 'utf8'), process.env.NEXT_PUBLIC_FIREBASE_API_KEY, secrets);
  totals.files++;
  if (file.endsWith('.js') && file.startsWith('.next')) totals.scripts++;
  totals.firebase += firebase;
  totals.tokens += tokens;
  if (findings.length) {
    totals.violations++;
    console.error(file, findings.join(', '));
  }
}
if (!fs.existsSync('.next/BUILD_ID')) throw new Error('Build the application before scanning.');
visit('.next/static');
visit('public');
for (const directory of ['dist', 'build', 'out']) if (fs.existsSync(directory)) visit(directory);
if (!totals.scripts) throw new Error('No browser scripts found in the production output.');
console.log('Public artifact inventory', totals);
if (totals.violations) process.exitCode = 1;
