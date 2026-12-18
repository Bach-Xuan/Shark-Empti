// @vitest-environment node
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
