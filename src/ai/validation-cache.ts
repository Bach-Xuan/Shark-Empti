import 'server-only';
import { createHash } from 'node:crypto';
import { OPENROUTER_MODEL, REASONING_EFFORT } from './config/model';
import type { SingleAttemptResult } from './openrouter';
import type { BuiltAiRequest } from './request-builder';

type Result = SingleAttemptResult<unknown>;
type Flight = { controller: AbortController; pending: Promise<Result>; users: number };
type Reuse = 'validation_hit' | 'validation_join';
const disconnected: Result = { ok: false, failure: { kind: 'transport', code: 'AI-CLIENT-DISCONNECTED' } };

/** Process-local only. Each caller already owns a separate authorized, quota-charged lease. */
export function createValidationCache(capacity = 128) {
  const accepted = new Map<string, { until: number; emptyReason: boolean }>();
  const flights = new Map<string, Flight>();
  const cacheKey = (uid: string, request: BuiltAiRequest) => createHash('sha256').update(JSON.stringify([
    'academic-validation-v1', OPENROUTER_MODEL, REASONING_EFFORT, uid, request.system, request.prompt,
  ])).digest('hex');

  // Firestore can replay a claim transaction. A peek must not mutate LRU state,
  // emit events or start a flight. Capture the approved result at admission.
  function peek(uid: string, request: BuiltAiRequest) {
    const entry = accepted.get(cacheKey(uid, request));
    if (entry && entry.until > Date.now()) return { isValid: true as const, ...(entry.emptyReason ? { reason: '' } : {}) };
  }

  async function validate(uid: string, request: BuiltAiRequest, signal: AbortSignal,
    dispatch: (signal: AbortSignal) => Promise<Result>, onReuse: (stage: Reuse) => void): Promise<Result> {
    if (signal.aborted) return disconnected;
    const key = cacheKey(uid, request);
    const expiry = accepted.get(key);
    if (expiry !== undefined) {
      accepted.delete(key);
      if (expiry.until > Date.now()) {
        accepted.set(key, expiry);
        onReuse('validation_hit');
        return { ok: true, data: { isValid: true, ...(expiry.emptyReason ? { reason: '' } : {}) } };
      }
    }
    let flight = flights.get(key);
    if (!flight) {
      if (flights.size >= capacity) return dispatch(signal);
      const controller = new AbortController();
      const pending = dispatch(controller.signal).then(result => {
        // The provider adapter has already validated the result. Retain only
        // a positive bit with no free text, never the topic or a rejection.
        if (!controller.signal.aborted && result.ok && result.data && typeof result.data === 'object'
          && 'isValid' in result.data && result.data.isValid === true && (!('reason' in result.data) || result.data.reason === '')) {
          const oldest = accepted.keys().next();
          if (accepted.size >= capacity && !oldest.done) accepted.delete(oldest.value);
          accepted.set(key, { until: Date.now() + 30 * 60_000, emptyReason: 'reason' in result.data });
        }
        return result;
      }).finally(() => {
        if (flights.get(key)?.controller === controller) flights.delete(key);
      });
      flight = { controller, pending, users: 0 };
      flights.set(key, flight);
    } else onReuse('validation_join');

    flight.users++;
    let cancel!: () => void;
    const cancelled = new Promise<Result>(resolve => { cancel = () => resolve(disconnected); });
    signal.addEventListener('abort', cancel, { once: true });
    try {
      return signal.aborted ? disconnected : await Promise.race([flight.pending, cancelled]);
    } finally {
      signal.removeEventListener('abort', cancel);
      if (--flight.users === 0 && flights.get(key) === flight) {
        flights.delete(key);
        flight.controller.abort();
      }
    }
  }
  return Object.assign(validate, { peek });
}

export const validateOnce = createValidationCache();
