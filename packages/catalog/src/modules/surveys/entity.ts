import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const questionTypeSchema = z.enum(['rating', 'choice', 'yes_no', 'text']);

export const questionSchema = z.object({
  id: z.string(),
  text: z.string(),
  type: questionTypeSchema,
  required: z.boolean(),
  options: z.array(z.string()),
  /** "If the answer is X, go to question Y (or end)". Without a match, go to the next question. */
  branching: z.array(z.object({ whenAnswer: z.string(), goTo: z.string().describe('Question id or "end"') })),
});
export type Question = z.infer<typeof questionSchema>;

export const surveySchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(['draft', 'published', 'closed']),
  questions: z.array(questionSchema),
  publishedAt: isoDate.nullable(),
  closedAt: isoDate.nullable(),
  ...timestamps,
});
export type Survey = z.infer<typeof surveySchema>;

export const responseSchema = z.object({
  id: z.string(),
  surveyId: z.string(),
  contactId: z.string().nullable(),
  answers: z.record(z.string(), z.union([z.string(), z.number()])),
  submittedAt: isoDate,
});
export type SurveyResponse = z.infer<typeof responseSchema>;

export const surveysOf = table<Survey>('surveys');
export const responsesOf = table<SurveyResponse>('survey_responses');
