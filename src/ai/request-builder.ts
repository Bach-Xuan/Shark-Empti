import type { z } from 'zod';
import type { AiOperation } from './protocol';

export type AiMessage = { role: 'user' | 'assistant'; content: string };
export type BuiltAiRequest<Output = unknown> = {
  system: string;
  prompt: string;
  messages?: AiMessage[];
  schema: z.ZodType<Output>;
};

export type Prompt<Output> = Omit<BuiltAiRequest<Output>, 'schema'> & { schema?: z.ZodType<Output> };

// Both entry points validate once. A persisted input is still untrusted even
// when it passed admission in an earlier HTTP request.
export function defineRequest<K extends AiOperation, I extends z.ZodType, O extends z.ZodType,
  R extends Prompt<z.output<NoInfer<O>>>>(
  operation: K, inputSchema: I, outputSchema: O, format: (data: z.output<I>) => R,
) {
  function build(raw: unknown) {
    return format(inputSchema.parse(raw));
  }
  function fromUnknown(raw: unknown): BuiltAiRequest<z.output<O>> {
    const request = build(raw);
    return { ...request, schema: request.schema ?? outputSchema };
  }
  return Object.assign((input: z.output<I>) => build(input), { operation, inputSchema, outputSchema, fromUnknown });
}
