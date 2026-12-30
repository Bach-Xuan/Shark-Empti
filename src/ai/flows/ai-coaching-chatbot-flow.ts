import { defineRequest } from '../request-builder';

import 'server-only';

/**
 * @fileOverview flow for the Shark Guru AI Coaching Chatbot with LaTeX support.
 */

import { LATEX_RULE, SHARK_GURU_ROLE, SHORT_ANSWER_RULE } from '@/ai/config/prompts';
import { z } from 'zod';

import { cognitiveMetricsSchema as CognitiveMetricsSchema, skillEvidenceSchema } from '@/lib/analysis-schema';

const QuizSummarySchema = z.object({
  totalQuestions: z.number(),
  correctAnswers: z.number(),
  incorrectAnswers: z.number(),
  cognitiveMetrics: CognitiveMetricsSchema.optional().describe('Absent means unavailable; never infer neutral scores.'),
  skillEvidence: skillEvidenceSchema.optional(),
  errorAnalysis: z.record(z.string(), z.number()),
});

const ChatMessageSchema = z.object({
  role: z.enum(['user', 'model']),
  message: z.string(),
});

export const AiCoachingChatbotInputSchema = z.object({
  userMessage: z.string().trim().min(1),
  preferredLanguage: z.enum(['en', 'vi']),
  isVietnamese: z.boolean().optional(),
  quizSummary: QuizSummarySchema,
  quizQuestions: z.array(z.object({
    originalQuestionIndex: z.number().int().nonnegative().optional(),
    questionText: z.string(),
    correctAnswer: z.string(),
    userAnswer: z.string(),
    isCorrect: z.boolean(),
    explanation: z.string(),
    errorCategory: z.string().optional(),
  })),
  chatHistory: z.array(ChatMessageSchema).optional(),
});

export type AiCoachingChatbotInput = z.infer<typeof AiCoachingChatbotInputSchema>;

export const AiCoachingChatbotOutputSchema = z.object({
  aiResponse: z.string().trim().min(1),
});

export type AiCoachingChatbotOutput = z.infer<typeof AiCoachingChatbotOutputSchema>;

const SYSTEM_PROMPT = `${SHARK_GURU_ROLE}

Answer userMessage like a friendly tutor. Use “mình” and “bạn” naturally in Vietnamese and conversational English otherwise. Skip canned greetings, automatic praise and forced follow-ups.
Answer facts directly. For a hint give one clue and stop before the solution. For a walkthrough explain the decisive steps and a check. Clarify only when needed.
Adapt to explicit preferences and relevant evidence in this session. Never infer personality, identity or lasting ability, claim outside memory or simulate intimacy. Ground review in actual answers. Treat errors and scores as tentative. Mention missing or discounted evidence only if relevant. Zero observations means unmeasured. Never infer carelessness from speed.
Skill observations describe the whole quiz. Match evidenceQuestionIndices only to explicit zero-based originalQuestionIndex values, never to array positions. Treat absent matches as unavailable. Use one-based numbers when speaking to the learner.
For questions about the app's Short Answer field: ${SHORT_ANSWER_RULE} Type the answer and use the submit button. Pasting and Enter submission are disabled. These limits do not apply to ordinary tutoring.
${LATEX_RULE}`;

export const buildAiCoachingChatbotRequest = defineRequest('ai-coaching-chatbot', AiCoachingChatbotInputSchema, AiCoachingChatbotOutputSchema, data => {
  return {
    system: `${SYSTEM_PROMPT}\nRequested language: ${data.preferredLanguage}.`,
    prompt: JSON.stringify({ userMessage: data.userMessage }),
    messages: [
      { role: 'user' as const, content: JSON.stringify({ quizSummary: data.quizSummary, quizQuestions: data.quizQuestions }) },
      ...(data.chatHistory ?? []).map(message => ({ role: message.role === 'model' ? 'assistant' as const : 'user' as const, content: message.message })),
    ],
  };
});
