import { validateOnce } from '@/ai/validation-cache';
import { providerAvailability } from '@/ai/provider-availability';
import { requireDocumentId } from '@/lib/forum-deletion';
import { buildAiRequest } from '@/ai/operation-registry';
import { claimGeneration,finalizeGeneration } from '@/ai/generation-store';
import { requestStructuredOnce } from '@/ai/openrouter';
import { classifyAiFailure } from '@/ai/error-classifier';
import { protocolJson, aiApiFailure } from '@/ai/route-utils';
import { recordAiEvent, type AiStage } from '@/ai/telemetry';
import type { AiOperation } from '@/ai/protocol';
import { admitTraffic } from '@/lib/request-budget';

export const runtime = 'nodejs';
type Context = { params: Promise<{ generationId: string }> };

export async function POST(request: Request, { params }: Context) {
  let generationId: string | undefined;
  let operation: AiOperation | undefined;
  let stage: 'claim' | 'attempt' | 'finalize' = 'claim';
  const checkpoint = (value: AiStage) => {
    if (generationId) recordAiEvent({ generationId, operation, stage: value });
  };
  try {
    const uid = await admitTraffic(request, 'ai-traffic');
    generationId = (await params).generationId;
    requireDocumentId(generationId);
    checkpoint('claim_started');
    const claim = await claimGeneration(generationId, uid);
    if (claim.kind === 'response') { checkpoint('claim_observed'); return protocolJson(claim.value); }
    operation = claim.record.operation;
    checkpoint('claim_accepted');
    const built = buildAiRequest(claim.record.operation, claim.record.validatedInput);
    const startedAt = Date.now();
    stage = 'attempt';
    const dispatch = async (signal: AbortSignal) => {
      // The breaker may open while Firestore commits the lease.
      if (!providerAvailability.available()) return { ok: false as const, failure: {
        kind: 'provider' as const, blockedBeforeDispatch: true as const, code: 'AI-PROVIDER-UNAVAILABLE', httpStatus: 503,
      } };
      const result = await requestStructuredOnce({ operation: claim.record.operation, ...built, signal, checkpoint,
        onUsage: usage => {
          if (generationId) recordAiEvent({ generationId, operation, stage: 'provider_usage', usage });
        },
      });
      providerAvailability.record(result);
      return result;
    };
    let joined = false;
    const reuse = (value: 'validation_hit' | 'validation_join') => {
      joined = value === 'validation_join';
      checkpoint(value);
    };
    const resolveAttempt = async () => {
      if (claim.cached && !request.signal.aborted) {
        checkpoint('validation_hit');
        return { ok: true as const, data: claim.cached };
      }
      return operation === 'academic-validation'
        ? validateOnce(uid, built, request.signal, dispatch, reuse)
        : dispatch(request.signal);
    };
    const result = await resolveAttempt();
    const durationMs = Date.now() - startedAt;
    const outcome = result.ok ? { data: result.data } : { failure: result.failure, ...classifyAiFailure(result.failure) };
    if (!result.ok) {
      if (result.failure.code === 'AI-CLIENT-DISCONNECTED') checkpoint('client_disconnected');
      else if (joined) checkpoint('validation_join_failed');
    }
    stage = 'finalize';
    checkpoint('finalize_started');
    const finalized = await finalizeGeneration(generationId, uid, claim.leaseId, claim.attempt, durationMs, outcome);
    if (finalized.state === 'failed') checkpoint('generation_failed');
    recordAiEvent({ generationId, operation, stage: 'finalize_succeeded', state: finalized.state, durationMs,
      outcome: result.ok ? finalized.error?.code ?? finalized.state : result.failure.code,
      ...(!result.ok ? { failureKind: result.failure.kind } : {}),
    });
    return protocolJson(finalized);
  } catch (error) {
    return aiApiFailure(error, { generationId, stage: `${stage}_failed`, persistence: stage !== 'attempt' });
  }
}
