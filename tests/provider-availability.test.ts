import { expect, it } from 'vitest';
import { createProviderAvailability } from '@/ai/provider-availability';

it('opens only after sustained provider outages, ignores late completions and recovers', () => {
  const guard = createProviderAvailability();
  const outage = { ok: false, failure: { kind: 'provider', code: 'AI-PROVIDER-503', httpStatus: 503 } } as const;
  for (let i = 0; i < 4; i++) guard.record(outage, 1);
  guard.record({ ok: false, failure: { kind: 'transport', code: 'AI-CLIENT-DISCONNECTED' } }, 1);
  expect(guard.available(1)).toBe(true);
  guard.record(outage, 2);
  guard.record({ ok: true, data: {} }, 5);
  expect(guard.available(15_001)).toBe(false);
  expect(guard.available(15_002)).toBe(true);
  for (let i = 0; i < 8; i++) guard.record({ ok: false, failure: { kind: 'invalid_schema', code: 'AI-INVALID-RESPONSE' } }, 16_000);
  expect(guard.available(16_001)).toBe(true);
});
