// @vitest-environment node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { it, expect } from 'vitest';
import { credentialScan } from '../scripts/lib/credential-scan.mjs';

const key = 'AIza' + 'a'.repeat(35);
const token = (role: string) => 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.sample';

it('distinguishes the configured Web key and an anonymous JWT from privileged values', () => {
  expect(credentialScan(key + ' ' + token('anon'), key)).toEqual({ findings: [], firebase: 1, tokens: 1 });
  expect(credentialScan(key + ' ' + token('service_role'), key)).toMatchObject({ findings: ['privileged JWT'], tokens: 1 });
});
it.each([key, 'sk-or-v1-' + 'd'.repeat(32), 'AKIA' + 'X'.repeat(16), 're_' + 'e'.repeat(28),
  '{"private_key":"data"}', 'dangerouslyAllowBrowser:!0', token('admin'), token('anon').split('.')[0], 'server-fixture-key'])('flags credentials without echoing values', value => {
  const result = credentialScan(value, '', ['server-fixture-key']);
  expect(result.findings.length).toBeGreaterThan(0);
  expect(JSON.stringify(result)).not.toContain(value);
});

it('rejects a configured B2 application key in a browser chunk without printing it', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'shark-public-scan-'));
  const value = 'synthetic-storage-credential';
  try {
    fs.mkdirSync(path.join(cwd, '.next/static'), { recursive: true });
    fs.mkdirSync(path.join(cwd, 'public'));
    fs.writeFileSync(path.join(cwd, '.next/BUILD_ID'), 'fixture');
    fs.writeFileSync(path.join(cwd, '.next/static/app.js'), JSON.stringify(value));
    const result = spawnSync(process.execPath, [path.resolve('scripts/scan-public-build.mjs')], {
      cwd, encoding: 'utf8', env: { NODE_ENV: 'test', B2_APPLICATION_KEY: value }, timeout: 10_000,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('configured server credential');
    expect(result.stdout + result.stderr).not.toContain(value);
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
