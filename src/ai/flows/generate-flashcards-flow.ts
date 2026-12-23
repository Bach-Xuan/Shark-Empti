import { defineRequest } from '../request-builder';
import 'server-only';
import { jsonBytes } from '@/lib/learning-payload';

/**
 * @fileOverview AI flow to generate conceptual flashcards.
 */

import { randomInt } from 'node:crypto';
import { LATEX_RULE, SHARK_GURU_ROLE } from '@/ai/config/prompts';
import { generationCount } from '@/ai/question-schema';
import { z } from 'zod';
import { LEARNING_LIMITS } from '@/lib/data-limits';

export const GenerateFlashcardsInputSchema = z.object({
  topic: z.string().trim().min(1).max(LEARNING_LIMITS.label),
  numCards: generationCount,
  language: z.enum(['en', 'vi']),
});
export type GenerateFlashcardsInput = z.infer<typeof GenerateFlashcardsInputSchema>;

const FlashcardSchema = z.object({
  front: z.string().trim().min(1).max(LEARNING_LIMITS.text).describe('Short question, cue, or concept prompt. Use LaTeX for math/science.'),
  back: z.string().trim().min(1).max(LEARNING_LIMITS.text).describe('Concise explanation or answer. Use LaTeX for math/science.'),
});

export const GenerateFlashcardsOutputSchema = z.object({
  cards: z.array(FlashcardSchema).min(1).max(LEARNING_LIMITS.items),
});
export type GenerateFlashcardsOutput = z.infer<typeof GenerateFlashcardsOutputSchema>;

// Form labels are used only while preparing the deck. Saved cards retain the front/back contract.
const ProviderCard = FlashcardSchema.extend({
  form: z.enum(['definition', 'reverse-recall', 'condition', 'comparison', 'application', 'misconception']),
});
const maxRun = 3;

function prepareDeck(cards: z.infer<typeof ProviderCard>[], context: z.RefinementCtx) {
  const remaining = [...cards];
  const deck: z.infer<typeof ProviderCard>[] = [];
  while (remaining.length) {
    const counts = new Map<string, number>();
    for (const { form } of remaining) counts.set(form, (counts.get(form) ?? 0) + 1);
    // Reserve enough separators for the most frequent form before drawing at random.
    const required = [...counts].find(([, n]) => n > maxRun * (remaining.length - n))?.[0];
    const recent = deck.slice(-maxRun);
    const choices = remaining.filter(({ form }) =>
      (!required || form === required) && (recent.length < maxRun || recent.some(card => card.form !== form)));
    if (!choices.length) {
      context.addIssue({ code: 'custom', message: 'Cannot satisfy the consecutive recall form limit.' });
      return z.NEVER;
    }
    const card = choices[randomInt(choices.length)];
    deck.push(card);
    remaining.splice(remaining.indexOf(card), 1);
  }
  return deck.map(({ front, back }) => ({ front, back }));
}

const SYSTEM_PROMPT = `${SHARK_GURU_ROLE}\n\nCreate exactly numCards independent active-recall cards. Test one distinct idea per card. Use a self-contained cue on the front and a concise answer, with a reason if useful, on the back.
Choose the form that describes the actual retrieval task. Mix relevant forms randomly, at most ${maxRun} times in a row per form. A form can recur after another. Avoid answer clues, trivia, duplicates and dependencies between cards.
${LATEX_RULE}`;

export const buildGenerateFlashcardsRequest = defineRequest('generate-flashcards', GenerateFlashcardsInputSchema, GenerateFlashcardsOutputSchema, data => {
  return {
    system: SYSTEM_PROMPT,
    prompt: JSON.stringify(data),
    schema: GenerateFlashcardsOutputSchema.extend({ cards: z.array(ProviderCard).length(data.numCards).transform(prepareDeck).refine(cards => jsonBytes({ cards, sourceType: "weak_point", sourceValue: data.topic }) <= LEARNING_LIMITS.recordBytes) }),
  };
});
