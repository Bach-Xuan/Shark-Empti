import { defineRequest } from '../request-builder';
import { fitsLearningRecord, jsonBytes } from '@/lib/learning-payload';
import { LEARNING_LIMITS } from '@/lib/data-limits';
import { quizTypeSchema } from '@/lib/quiz-config';
import 'server-only';

/**
 * @fileOverview This file implements a flow to generate academic quiz questions with LaTeX rendering.
 */

import { QUESTION_RULES, QUIZ_SCOPE_RULE, SHARK_GURU_ROLE } from '@/ai/config/prompts';
import { generationCount, questionContentSchema, questionMetadata } from '@/ai/question-schema';
import { z } from 'zod';

export const GenerateQuestionsInputSchema = z.object({
  subject: z.string().trim().min(1).max(100).optional(),
  grade: z.string().trim().min(1).max(100).optional(),
  topic: z.string().trim().min(1).max(LEARNING_LIMITS.label),
  excludeNotes: z.string().max(LEARNING_LIMITS.text).optional().describe('Concepts or sub-topics to exclude from the generation.'),
  type: quizTypeSchema,
  difficulty: questionMetadata.difficulty,
  numQuestions: generationCount,
  language: z.enum(['en', 'vi']),
  arenaMode: z.boolean().optional(),
});
export type GenerateQuestionsInput = z.infer<typeof GenerateQuestionsInputSchema>;

const QuestionSchema = questionContentSchema.safeExtend({
  section: questionMetadata.section.describe('The specific section or sub-topic within the main topic that this question belongs to (e.g., for "Physics", a section could be "Kinematics").'),
  difficulty: questionMetadata.difficulty.describe('The difficulty level.'),
});

export const GenerateQuestionsOutputSchema = z.object({
  questions: z.array(QuestionSchema).min(1).max(50),
});
export type GenerateQuestionsOutput = z.infer<typeof GenerateQuestionsOutputSchema>;

// Only trusted level names and validated counts enter the system message.
const levelGuides = {
  Recognition: 'Recall a fact, term or rule directly.',
  Comprehension: 'Interpret an example, explain a relationship or distinguish related ideas.',
  Application: 'Use a familiar method in a concrete situation.',
  'Advanced Application': 'Choose and combine steps to solve an unfamiliar problem.',
  Master: 'Synthesize ideas, evaluate competing approaches or test a boundary case within the grade and topic.',
};

type Level = keyof typeof levelGuides;

// Give each new slot to the level furthest below its target share.
// Stable tie order favours Application and the gentler side of the curve.
function mixedCounts(count: number) {
  const weights = { Application: 36, Comprehension: 26, Recognition: 16, 'Advanced Application': 16, Master: 6 };
  const levels = Object.keys(weights) as Level[];
  const counts = new Map<Level, number>(levels.map(level => [level, 0]));
  for (let size = 1; size <= count; size++) {
    const deficit = (level: Level) => size * weights[level] - 100 * counts.get(level)!;
    let next = levels.reduce((best, level) => deficit(level) > deficit(best) ? level : best);
    if (next === 'Comprehension' && counts.get(next)! + 1 === counts.get('Application')) next = 'Application';
    counts.set(next, counts.get(next)! + 1);
  }
  return counts;
}

function difficultyGuide(difficulty: string, counts?: Map<Level, number>) {
  if (counts) {
    const plan = Array.from(counts, ([level, items]) => `- ${level} (${items}): ${levelGuides[level]}`);
    return `Use these item counts exactly. Label each item with its actual level, never Mixed. Check the counts before returning.\n${plan.join('\n')}`;
  }
  if (Object.hasOwn(levelGuides, difficulty)) {
    const level = difficulty as keyof typeof levelGuides;
    return `Use ${level} for every item and its difficulty field. ${levelGuides[level]}`;
  }
  return 'For legacy difficulty labels, keep the requested level and vary the reasoning required within it.';
}

const SYSTEM_PROMPT = `${SHARK_GURU_ROLE}\n\nCreate exactly numQuestions distinct items. Respect excludeNotes, question type and cognitive level independently. Keep section labels short. Increase difficulty through reasoning.
${QUIZ_SCOPE_RULE}
Use familiar Vietnamese curriculum terms where relevant and international IUPAC names in chemistry. For English as a subject, write stems and options in English. Use the requested language otherwise.
True/False has two options, exactly ["Đúng", "Sai"] in Vietnamese. In a Mixed format, choose formats that suit the topic. Use numeric tasks only when meaningful.
${QUESTION_RULES}`;

export const buildGenerateQuestionsRequest = defineRequest('generate-questions', GenerateQuestionsInputSchema, GenerateQuestionsOutputSchema, data => {
  const counts = data.difficulty === 'Mixed' ? mixedCounts(data.numQuestions) : undefined;
  return {
    system: `${SYSTEM_PROMPT}\n\nCognitive level:\n${difficultyGuide(data.difficulty, counts)}`,
    prompt: JSON.stringify(data),
    schema: GenerateQuestionsOutputSchema.extend({ questions: z.array(QuestionSchema).length(data.numQuestions) }).superRefine((output, context) => {
      if (!fitsLearningRecord(output.questions, jsonBytes(data))) {
        context.addIssue({ code: 'custom', path: ['questions'], message: 'Quiz exceeds archive capacity.' });
      }
      if (counts) {
        const actual = new Map<string, number>();
        for (const { difficulty } of output.questions) {
          actual.set(difficulty, (actual.get(difficulty) ?? 0) + 1);
        }
        for (const [level, expected] of counts) {
          if ((actual.get(level) ?? 0) !== expected) {
            context.addIssue({ code: 'custom', path: ['questions'], message: 'Unexpected mixed difficulty distribution.' });
            break;
          }
        }
      }
      output.questions.forEach((question, index) => {
        if (!counts && question.difficulty !== data.difficulty) {
          context.addIssue({ code: 'custom', path: ['questions', index, 'difficulty'], message: 'Unexpected difficulty.' });
        }
        if (data.type !== 'Mixed' && question.type !== data.type) {
          context.addIssue({ code: 'custom', path: ['questions', index, 'type'], message: 'Unexpected question type.' });
        }
        if (data.language === 'vi' && data.subject?.toLowerCase() !== 'english' && question.type === 'True/False' && (question.options?.[0] !== 'Đúng' || question.options?.[1] !== 'Sai')) {
          context.addIssue({ code: 'custom', path: ['questions', index, 'options'], message: 'Vietnamese true/false options must be Đúng and Sai.' });
        }
      });
    }),
  };
});
