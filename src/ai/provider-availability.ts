import type { SingleAttemptResult } from './openrouter';

/** Per-process load shedding only. Firestore remains authoritative for admission and replay. */
export function createProviderAvailability() {
  let failures = 0;
  let reopenAt = 0;
  return {
    available(now = Date.now()) { return now >= reopenAt; },
    record(result: SingleAttemptResult<unknown>, now = Date.now()) {
      if (now < reopenAt) return; // Late in-flight responses cannot shorten a cooling period.
      if (result.ok) { failures = 0; return; }
      const failure = result.failure;
      if (failure.code === 'AI-CLIENT-DISCONNECTED') return;
      const outage = ['dns', 'tls', 'timeout', 'reset', 'transport'].includes(failure.kind)
        || (failure.kind === 'provider' && (failure.httpStatus ?? 0) >= 500);
      if (!outage) { failures = 0; return; }
      if (++failures >= 5) {
        reopenAt = now + 15_000;
        failures = 0;
      }
    },
  };
}

export const providerAvailability = createProviderAvailability();
