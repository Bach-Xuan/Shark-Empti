import 'server-only';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { ApiError } from '../server-api';
import { jobKeys, JOB_LIMITS } from './config';

const MAGIC = Buffer.from('SHARK-JOB-1\n');
export const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
function signReceipt(id: string, uid: string, key: Buffer) {
  return createHmac('sha256', key)
    .update(JSON.stringify(['deletion-receipt', id, uid])).digest('base64url');
}

export function receiptFor(id: string, uid: string) {
  const keys = jobKeys();
  return signReceipt(id, uid, keys.signing ?? keys.encryption);
}

export function replayReceiptFor(id: string, uid: string, expectedHash: string | undefined) {
  if (!expectedHash) throw new ApiError('ACCOUNT-JOBS-UNAVAILABLE', 503, 'The original receipt digest is unavailable.');
  const keys = jobKeys();
  // A retry must reproduce the original receipt, including pre-separation jobs.
  for (const key of [keys.signing, keys.previousSigning, keys.encryption, keys.previousEncryption]) {
    if (!key) continue;
    const candidate = signReceipt(id, uid, key);
    if (matchesReceipt(candidate, expectedHash)) return candidate;
  }
  throw new ApiError('ACCOUNT-JOBS-UNAVAILABLE', 503, 'The original receipt key is unavailable.');
}
export function matchesReceipt(value: string, expectedHash: string) {
  const actual = Buffer.from(digest(value));
  const expected = Buffer.from(expectedHash);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Filename is authenticated too: ciphertext cannot be moved between jobs/parts. */
export function encryptArtifact(data: Buffer, name: string): Buffer {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', jobKeys().encryption, nonce);
  cipher.setAAD(Buffer.from(name));
  const ciphertext = Buffer.concat([cipher.update(gzipSync(data)), cipher.final()]);
  return Buffer.concat([MAGIC, nonce, cipher.getAuthTag(), ciphertext]);
}
export function decryptArtifact(data: Buffer, name: string): Buffer {
  if (!data.subarray(0, MAGIC.length).equals(MAGIC) || data.length < MAGIC.length + 28) throw new Error('Invalid encrypted artifact');
  const offset = MAGIC.length;
  const { encryption, previousEncryption } = jobKeys();
  function authenticate(key: Buffer) {
    const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(offset, offset + 12));
    cipher.setAAD(Buffer.from(name));
    cipher.setAuthTag(data.subarray(offset + 12, offset + 28));
    return Buffer.concat([cipher.update(data.subarray(offset + 28)), cipher.final()]);
  }
  let compressed: Buffer;
  try { compressed = authenticate(encryption); }
  catch (cause) {
    if (!previousEncryption) throw cause;
    compressed = authenticate(previousEncryption);
  }
  return gunzipSync(compressed, { maxOutputLength: JOB_LIMITS.objectBytes });
}
