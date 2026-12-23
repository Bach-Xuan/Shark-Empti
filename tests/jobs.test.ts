// @vitest-environment node
import { createHmac, createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { encryptArtifact, decryptArtifact, receiptFor, replayReceiptFor, matchesReceipt, digest } from '@/lib/jobs/crypto';
import { requireJobs } from '@/lib/jobs/config';
import { verifyJobSignature } from '@/lib/jobs/queue';
import { indexedArchive } from '@/lib/jobs/archive-subjects';
import { retainedRecord } from '@/lib/jobs/restored-record';
import { redactExport } from '@/lib/jobs/catalog';
import { jobIdFor } from '@/lib/jobs/store';
import { parsePreferences } from '@/lib/preferences';

beforeEach(() => {
  for (const [key, value] of Object.entries({ ACCOUNT_JOBS_ENABLED: 'true', JOB_ENVIRONMENT: 'staging', JOBS_BASE_URL: 'https://staging.example.invalid',
    QSTASH_TOKEN: 'test', QSTASH_CURRENT_SIGNING_KEY: 'current-test-signing-key', QSTASH_NEXT_SIGNING_KEY: 'next-test-signing-key',
    B2_KEY_ID: 'test', B2_APPLICATION_KEY: 'test', B2_BUCKET_ID: 'bucket', JOB_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64') })) vi.stubEnv(key, value);
});
afterEach(() => vi.unstubAllEnvs());

it('authenticates encrypted artifact contents and their filename; detects tampering', () => {
  const source = Buffer.from('{"text":"Tiếng Việt — dữ liệu riêng"}');
  const first = encryptArtifact(source, 'part-a'), second = encryptArtifact(source, 'part-a');
  expect(first.equals(second)).toBe(false);
  expect(decryptArtifact(first, 'part-a').equals(source)).toBe(true);
  expect(() => decryptArtifact(first, 'part-b')).toThrow();
  first[first.length - 1] ^= 1;
  expect(() => decryptArtifact(first, 'part-a')).toThrow();
});
it('scopes minimal receipts and stable request IDs to their owner without exposing UID', () => {
  const id = jobIdFor('user-one:request');
  expect(id).toMatch(/^[a-f0-9-]{36}$/);
  expect(jobIdFor('user-two:request')).not.toBe(id);
  const receipt = receiptFor(id, 'user-one');
  expect(matchesReceipt(receipt, digest(receipt))).toBe(true);
  expect(matchesReceipt(receiptFor(id, 'user-two'), digest(receipt))).toBe(false);
});
it('verifies QStash raw body, destination, expiration and either signing key', async () => {
  const body = JSON.stringify({ jobId: jobIdFor('test'), environment: 'staging' });
  const sign = (key: string, sub = requireJobs().workerUrl, exp = Math.floor(Date.now() / 1000) + 30) => {
    const head = Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url');
    const claims = Buffer.from(JSON.stringify({ iss: 'Upstash', sub, exp, nbf: Math.floor(Date.now() / 1000) - 5, body: createHash('sha256').update(body).digest('base64url') })).toString('base64url');
    return head + '.' + claims + '.' + createHmac('sha256', key).update(head + '.' + claims).digest('base64url');
  };
  await expect(verifyJobSignature(body, sign('current-test-signing-key'))).resolves.toBeUndefined();
  await expect(verifyJobSignature(body, sign('next-test-signing-key'))).resolves.toBeUndefined();
  const retentionSignature = sign('current-test-signing-key');
  vi.stubEnv('ACCOUNT_JOBS_ENABLED', 'false'); vi.stubEnv('RETENTION_ENABLED', 'true'); vi.stubEnv('B2_APPLICATION_KEY', '');
  await expect(verifyJobSignature(body, retentionSignature)).resolves.toBeUndefined();
  await expect(verifyJobSignature(body, null)).rejects.toMatchObject({ status: 403 });
  vi.stubEnv('ACCOUNT_JOBS_ENABLED', 'true'); vi.stubEnv('B2_APPLICATION_KEY', 'test');
  await expect(verifyJobSignature(body + ' ', sign('current-test-signing-key'))).rejects.toMatchObject({ status: 403 });
  await expect(verifyJobSignature(body, sign('current-test-signing-key', 'https://other.invalid'))).rejects.toMatchObject({ status: 403 });
  await expect(verifyJobSignature(body, sign('current-test-signing-key', undefined, 1))).rejects.toMatchObject({ status: 403 });
});
it('fails closed when disabled, keys are invalid, or a worker origin includes credentials/path', () => {
  expect(requireJobs().storageBytes).toBe(1_000_000_000);
  vi.stubEnv('JOBS_BASE_URL', 'https://user:secret@staging.example.invalid/path');
  expect(() => requireJobs()).toThrow();
  vi.stubEnv('ACCOUNT_JOBS_ENABLED', 'false');
  expect(() => requireJobs()).toThrow();
});
it('does not export other members IDs, reaction membership or credentials', () => {
  expect(redactExport({ authorId: 'owner', likedBy: ['owner', 'other'], refreshToken: 'secret', nested: { reporterId: 'other', text: 'Own writing' } }, 'owner'))
    .toEqual({ authorId: 'owner', likedBy: ['owner'], nested: { text: 'Own writing' } });
});
it('rejects malformed preference cookies including trailing or additional segments', () => {
  expect(parsePreferences('v1.vi.dark')).toEqual({ lang: 'vi', theme: 'dark' });
  for (const value of ['v1.en.light.', 'v1.en.light..extra', 'v2.vi.dark', 'v1.fr.dark']) expect(parsePreferences(value)).toBeNull();
});

it('derives private subject keys on restore, strips them on export and falls back for oversized snapshots', () => {
  const snapshot = { authorId: 'owner', comments: [{ userId: 'removed', likedBy: ['removed', 'remaining'] }] };
  const data = indexedArchive({ snapshot, hiddenBy: 'moderator', deletionSubjectsV1: ['v1', 'stale'] });
  expect(data.deletionSubjectsV1).toEqual(['v1', ...['owner', 'removed', 'remaining', 'moderator'].map(digest).sort()]);
  const restored = retainedRecord('_moderationArchives/a', data, new Set(['removed']), new Set(), 'restore')!;
  expect(restored.data).toMatchObject({
    deletionSubjectsV1: ['v1', ...['owner', 'moderator', '__deleted__', 'remaining'].map(digest).sort()],
  });
  expect(redactExport(restored.data, 'owner')).toEqual({ snapshot: { authorId: 'owner' } });
  for (const large of [{ snapshot: { text: 'x'.repeat(850_000) } }, { legacy: 'x'.repeat(850_000) }]) {
    expect(indexedArchive({ ...data, ...large })).not.toHaveProperty('deletionSubjectsV1');
  }
});

it('preserves old artifacts and exact receipt replays across key separation and rotation', () => {
  const key = (n: number) => Buffer.alloc(32, n).toString('base64');
  const id = 'job', owner = 'owner', data = Buffer.from('test');
  const legacy = receiptFor(id, owner);
  expect(() => replayReceiptFor(id, owner, undefined)).toThrow('digest');
  const old = encryptArtifact(data, 'a');
  vi.stubEnv('JOB_RECEIPT_SIGNING_KEY', key(8));
  const separate = receiptFor(id, owner);
  expect(separate).not.toBe(legacy);
  vi.stubEnv('JOB_PREVIOUS_ENCRYPTION_KEY', key(7));
  vi.stubEnv('JOB_ENCRYPTION_KEY', key(9));
  vi.stubEnv('JOB_PREVIOUS_RECEIPT_SIGNING_KEY', key(8));
  vi.stubEnv('JOB_RECEIPT_SIGNING_KEY', key(10));
  expect(replayReceiptFor(id, owner, digest(legacy))).toBe(legacy);
  expect(replayReceiptFor(id, owner, digest(separate))).toBe(separate);
  expect(receiptFor(id, owner)).not.toBe(separate);
  expect(decryptArtifact(old, 'a')).toEqual(data);
  expect(() => decryptArtifact(old, 'b')).toThrow();
  const current = encryptArtifact(data, 'a');
  vi.stubEnv('JOB_PREVIOUS_ENCRYPTION_KEY', '');
  expect(decryptArtifact(current, 'a')).toEqual(data);
  expect(() => decryptArtifact(old, 'a')).toThrow();
  expect(() => replayReceiptFor(id, owner, digest(legacy))).toThrow();
  vi.stubEnv('JOB_RECEIPT_SIGNING_KEY', key(9));
  expect(() => requireJobs()).toThrow();
});
