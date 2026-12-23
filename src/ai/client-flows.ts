'use client';
import type { AiOperation } from './protocol';
import type { AiOperationDefinition, OperationOutput } from './operation-registry';
import type { z } from 'zod';
import { feedbackInput } from '@/lib/learning-payload';
import { runAiOperation, type RunOptions } from './client';
import type { AcademicValidationInput,AcademicValidationOutput } from './flows/academic-validation-flow';
import type { AiCoachingChatbotInput,AiCoachingChatbotOutput } from './flows/ai-coaching-chatbot-flow';
import type { GenerateFlashcardsInput,GenerateFlashcardsOutput } from './flows/generate-flashcards-flow';
import type { GeneratePracticeInput,GeneratePracticeOutput } from './flows/generate-practice-flow';
import type { GenerateQuestionsInput,GenerateQuestionsOutput } from './flows/generate-questions-flow';
import type { PersonalizedQuizFeedbackInput,PersonalizedQuizFeedbackOutput } from './flows/personalized-quiz-feedback-flow';
import type { ShortAnswerAnalysisInput,ShortAnswerAnalysisOutput } from './flows/short-answer-analysis-flow';

function request<K extends AiOperation>(operation: K, input: z.input<AiOperationDefinition<NoInfer<K>>['inputSchema']>, options?: RunOptions) {
  return runAiOperation<OperationOutput<K>>(operation, input, options);
}

export const validateAcademicTopic = (input: AcademicValidationInput, options?: RunOptions) => request('academic-validation', input, options);
export const generateQuestions = (input: GenerateQuestionsInput, options?: RunOptions) => request('generate-questions', input, options);
export const generateFlashcards = (input: GenerateFlashcardsInput, options?: RunOptions) => request('generate-flashcards', input, options);
export const generatePractice = (input: GeneratePracticeInput, options?: RunOptions) => request('generate-practice', input, options);
export const shortAnswerAnalysis = (input: ShortAnswerAnalysisInput, options?: RunOptions) => request('short-answer-analysis', input, options);
export const personalizedQuizPerformanceFeedback = (input: PersonalizedQuizFeedbackInput, options?: RunOptions) => request('personalized-quiz-feedback', feedbackInput(input), options);
export const aiCoachingChatbotForQuizReview = (input: AiCoachingChatbotInput, options?: RunOptions) => request('ai-coaching-chatbot', input, options);

export type { AcademicValidationInput,AcademicValidationOutput,AiCoachingChatbotInput,AiCoachingChatbotOutput,GenerateFlashcardsInput,GenerateFlashcardsOutput,GeneratePracticeInput,GeneratePracticeOutput,GenerateQuestionsInput,GenerateQuestionsOutput,PersonalizedQuizFeedbackInput,PersonalizedQuizFeedbackOutput,ShortAnswerAnalysisInput,ShortAnswerAnalysisOutput };
