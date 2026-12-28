import 'server-only';
import { createHash } from 'node:crypto';
import type { AiGenerationState,AiOperation } from './protocol';
import type { AiFailureKind } from './openrouter';

export type AiStage = 'create_started' | 'create_succeeded' | 'create_failed' | 'read_failed' | 'cancel_succeeded' | 'cancel_failed'
  | 'claim_started' | 'claim_accepted' | 'claim_observed' | 'claim_failed'
  | 'provider_usage' | 'validation_hit' | 'validation_join'
  | 'attempt_failed' | 'generation_failed' | 'validation_join_failed' | 'client_disconnected'
  | 'provider_succeeded' | 'provider_aborted' | 'provider_dispatch' | 'provider_received' | 'provider_failed' | 'parse_started' | 'parse_succeeded'
  | 'provider_body_received' | 'provider_body_failed' | 'envelope_parse_started' | 'envelope_parse_succeeded' | 'envelope_parse_failed' | 'envelope_validation_failed'
  | 'parse_failed' | 'validation_started' | 'validation_succeeded' | 'validation_failed'
  | 'finalize_started' | 'finalize_succeeded' | 'finalize_failed' | 'lease_recovered';

/** Content-free operational event. Never log inputs, outputs, credentials or provider bodies. Only allowlisted numeric usage leaves this module. */
export function recordAiEvent(event: {
  generationId: string;
  operation?: AiOperation;
  state?: AiGenerationState;
  stage?: AiStage;
  durationMs?: number;
  usage?: unknown;
  outcome?: string;
  failureKind?: AiFailureKind;
}) {
  const correlationId = createHash('sha256').update(event.generationId).digest('hex').slice(0, 16);
  console.info(JSON.stringify({ event: 'ai_generation', correlationId,
    ...(event.stage === 'provider_usage' ? { usage: usageMetrics(event.usage) } : {}),
    ...(event.operation ? { operation: event.operation } : {}),
    ...(event.state ? { state: event.state } : {}),
    ...(event.stage ? { stage: event.stage } : {}),
    ...(event.durationMs === undefined ? {} : { durationMs: event.durationMs }),
    ...(event.outcome ? { outcome: event.outcome } : {}),
    ...(event.failureKind ? { failureKind: event.failureKind } : {}),
  }));
}

/** Ignore missing, malformed or extended billing fields without affecting generation. */
export function usageMetrics(raw: unknown) {
  if (!raw || typeof raw !== 'object') return;
  const usage = raw as Record<string, unknown>;
  const details = usage.prompt_tokens_details;
  const prompt = details && typeof details === 'object' ? details as Record<string, unknown> : {};
  const counts = {
    promptTokens: usage.prompt_tokens, completionTokens: usage.completion_tokens,
    cachedTokens: prompt.cached_tokens, cacheWriteTokens: prompt.cache_write_tokens,
  };
  const metrics: Record<string, number> = {};
  for (const [name, value] of Object.entries(counts)) {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) metrics[name] = value;
  }
  if (typeof usage.cost === 'number' && Number.isFinite(usage.cost) && usage.cost >= 0) metrics.cost = usage.cost;
  if (Object.keys(metrics).length) return metrics;
}
