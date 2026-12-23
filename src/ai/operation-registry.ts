import 'server-only';
import { AI_IO_LIMITS } from './config/limits';
import { buildAcademicValidationRequest } from './flows/academic-validation-flow';
import { buildAiCoachingChatbotRequest } from './flows/ai-coaching-chatbot-flow';
import { buildGenerateFlashcardsRequest } from './flows/generate-flashcards-flow';
import { buildGeneratePracticeRequest } from './flows/generate-practice-flow';
import { buildGenerateQuestionsRequest } from './flows/generate-questions-flow';
import { buildPersonalizedQuizFeedbackRequest } from './flows/personalized-quiz-feedback-flow';
import { buildShortAnswerAnalysisRequest } from './flows/short-answer-analysis-flow';
import type { AiOperation } from './protocol';
import type { BuiltAiRequest, Prompt } from './request-builder';
import type { z } from 'zod';
export type { AiMessage, BuiltAiRequest } from './request-builder';

function register<K extends AiOperation, I extends z.ZodType, O extends z.ZodType, R extends Prompt<z.output<O>>>(
  builder: { operation: K; inputSchema: I; outputSchema: O; fromUnknown: (raw: unknown) => BuiltAiRequest<z.output<O>> }
    & ((input: z.output<I>) => R),
  costWeight: number, maxSerializedBytes: number,
) {
  return {
    operation: builder.operation, inputSchema: builder.inputSchema, outputSchema: builder.outputSchema,
    buildRequest: builder, costWeight, inputLimits: { maxSerializedBytes },
  };
}

const registry = {
  'academic-validation': register(buildAcademicValidationRequest, 1, 8_192),
  'generate-questions': register(buildGenerateQuestionsRequest, 3, AI_IO_LIMITS.questionInputBytes),
  'generate-flashcards': register(buildGenerateFlashcardsRequest, 2, 16_384),
  'generate-practice': register(buildGeneratePracticeRequest, 2, 16_384),
  'short-answer-analysis': register(buildShortAnswerAnalysisRequest, 1, 16_384),
  'personalized-quiz-feedback': register(buildPersonalizedQuizFeedbackRequest, 4, AI_IO_LIMITS.feedbackInputBytes),
  'ai-coaching-chatbot': register(buildAiCoachingChatbotRequest, 3, AI_IO_LIMITS.coachingInputBytes),
} satisfies { [K in AiOperation]: { operation: K } };

export type AiOperationDefinition<K extends AiOperation = AiOperation> = (typeof registry)[K];

// Input-dependent schemas may enrich the provider result (e.g. mistake counts).
export type OperationOutput<K extends AiOperation> =
  ReturnType<AiOperationDefinition<K>['buildRequest']> extends { schema: infer S extends z.ZodType }
    ? z.output<S> : z.output<AiOperationDefinition<K>['outputSchema']>;

export function getAiOperationDefinition<K extends AiOperation>(operation: K): AiOperationDefinition<K> {
  return registry[operation];
}

export function buildAiRequest<K extends AiOperation>(operation: K, input: unknown): BuiltAiRequest<OperationOutput<K>>;
export function buildAiRequest(operation: AiOperation, input: unknown): BuiltAiRequest {
  return registry[operation].buildRequest.fromUnknown(input);
}
