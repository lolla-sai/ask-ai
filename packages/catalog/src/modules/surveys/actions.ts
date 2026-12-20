import { z } from 'zod';
import { ActionError, defineAction, ok } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, conflict, mustGet, now } from '../../shared/kit';
import { lookup } from '../../shared/refs';
import { questionSchema, questionTypeSchema, responseSchema, responsesOf, surveySchema, surveysOf, type Question, type Survey } from './entity';

const base = { noun: 'survey', rows: surveysOf, schema: surveySchema, label: (s: Survey) => s.name, idKey: 'surveyId' };
const editable = (s: Survey) => check(s.status === 'draft', `${s.name} is ${s.status}; questions can only change while it is a draft`);
const questionOf = (s: Survey, id: string) => {
  const q = s.questions.find((x) => x.id === id);
  check(q, `${s.name} has no question ${id}`, { questions: s.questions.map((x) => `${x.id}: ${x.text}`) });
  return q;
};
const optionsFor = (type: Question['type'], options: string[]) => (type === 'yes_no' ? ['yes', 'no'] : type === 'rating' ? ['1', '2', '3', '4', '5'] : options);

export const createSurvey = defineAction({
  id: 'surveys.create',
  ref: 'M19.A01',
  title: 'Create survey',
  description: 'Create a draft feedback survey, optionally with its first questions. Add more with surveys.addQuestion; publish to collect responses.',
  kind: 'create',
  input: z.object({ name: z.string().trim().min(1), questions: z.array(z.object({ text: z.string().trim().min(1), type: questionTypeSchema, options: z.array(z.string()).default([]), required: z.boolean().default(true) })).default([]) }),
  output: surveySchema,
  example: { name: 'Onboarding feedback', questions: [{ text: 'How easy was setup?', type: 'rating' }] },
  handler({ name, questions }, ctx) {
    if (surveysOf(ctx).all().some((s) => s.name.toLowerCase() === name.toLowerCase())) conflict(`Survey "${name}" already exists`);
    const at = now(ctx);
    const s = surveysOf(ctx).insert({
      id: ctx.ids.next('srv'), name, status: 'draft', publishedAt: null, closedAt: null, createdAt: at, updatedAt: at,
      questions: questions.map((q) => ({ id: ctx.ids.next('sq'), text: q.text, type: q.type, required: q.required, options: optionsFor(q.type, q.options), branching: [] })),
    });
    return ok(s, `Created survey ${s.name} with ${s.questions.length} questions`, [{ type: 'survey', id: s.id, op: 'create' }]);
  },
});

export const getSurvey = getAction({ ...base, id: 'surveys.get', ref: 'M19.A02', title: 'Get survey definition', description: 'Fetch a survey with its questions, options and branching rules.', example: 'srv_0001' });

export const listSurveys = searchAction({
  ...base,
  id: 'surveys.list',
  ref: 'M19.A03',
  title: 'List surveys',
  description: 'List surveys by name and status.',
  text: (s) => [s.name],
  filters: { status: z.enum(['draft', 'published', 'closed']).optional() },
  match: (s, f) => !f.status || s.status === f.status,
});

export const addSurveyQuestion = updateAction({
  ...base,
  id: 'surveys.addQuestion',
  ref: 'M19.A04',
  title: 'Add survey question',
  description: 'Add a question (rating 1–5, choice, yes_no or text) to the end of a draft survey.',
  fields: { text: z.string().trim().min(1), type: questionTypeSchema, options: z.array(z.string()).default([]), required: z.boolean().default(true) },
  example: { surveyId: 'srv_0002', text: 'Would you recommend us?', type: 'yes_no' },
  apply(s, q, ctx) {
    editable(s);
    check(q.type !== 'choice' || q.options.length >= 2, 'A choice question needs at least two options');
    return { questions: [...s.questions, { id: ctx.ids.next('sq'), text: q.text, type: q.type, required: q.required, options: optionsFor(q.type, q.options), branching: [] }] };
  },
  summary: (s) => `${s.name} has ${s.questions.length} questions`,
});

export const updateSurveyQuestion = updateAction({
  ...base,
  id: 'surveys.updateQuestion',
  ref: 'M19.A05',
  title: 'Update survey question',
  description: "Change a draft question's text, options or required flag.",
  fields: { questionId: z.string(), text: z.string().trim().min(1).optional(), options: z.array(z.string()).optional(), required: z.boolean().optional() },
  example: { surveyId: 'srv_0002', questionId: 'sq_0004', text: 'How satisfied are you overall?' },
  apply(s, { questionId, ...patch }) {
    editable(s);
    const q = questionOf(s, questionId);
    const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    return { questions: s.questions.map((x) => (x === q ? { ...x, ...set } : x)) };
  },
  summary: (s) => `Updated a question in ${s.name}`,
});

export const setQuestionBranching = updateAction({
  ...base,
  id: 'surveys.setBranching',
  ref: 'M19.A06',
  title: 'Set question branching rules',
  description: 'Skip logic for a question: when the answer equals a value, jump to a later question or "end". Replaces its rules.',
  fields: { questionId: z.string(), rules: z.array(z.object({ whenAnswer: z.string(), goTo: z.string() })) },
  example: { surveyId: 'srv_0002', questionId: 'sq_0004', rules: [{ whenAnswer: '5', goTo: 'end' }] },
  apply(s, { questionId, rules }) {
    editable(s);
    const q = questionOf(s, questionId);
    const index = s.questions.indexOf(q);
    for (const r of rules) {
      check(q.type === 'text' || q.options.includes(r.whenAnswer), `"${r.whenAnswer}" is not an answer to "${q.text}"`, { options: q.options });
      if (r.goTo !== 'end') check(s.questions.findIndex((x) => x.id === r.goTo) > index, `goTo ${r.goTo} must be a later question or "end"`);
    }
    return { questions: s.questions.map((x) => (x === q ? { ...x, branching: rules } : x)) };
  },
  summary: (s) => `Updated branching in ${s.name}`,
});

export const publishSurvey = transitionAction({
  ...base,
  id: 'surveys.publish',
  ref: 'M19.A07',
  title: 'Publish survey',
  description: 'Open a draft survey for responses (shareable with customers).',
  risk: { external: true },
  from: ['draft'],
  to: 'published',
  example: { surveyId: 'srv_0002' },
  guard: (s) => check(s.questions.length > 0, `${s.name} has no questions`),
  extra: (_s, _i, ctx) => ({ publishedAt: now(ctx) }),
  summary: (s) => `Published survey ${s.name}`,
});

export const closeSurvey = transitionAction({
  ...base,
  id: 'surveys.close',
  ref: 'M19.A08',
  title: 'Close survey',
  description: 'Stop accepting responses. Results stay available.',
  from: ['published'],
  to: 'closed',
  example: { surveyId: 'srv_0001' },
  extra: (_s, _i, ctx) => ({ closedAt: now(ctx) }),
  summary: (s) => `Closed survey ${s.name}`,
});

/** Walk the questions following branching; returns the ids the respondent should have seen. */
function path(s: Survey, answers: Record<string, string | number>): string[] {
  const seen: string[] = [];
  let i = 0;
  while (i < s.questions.length) {
    const q = s.questions[i]!;
    seen.push(q.id);
    const rule = q.branching.find((r) => answers[q.id] !== undefined && String(answers[q.id]) === r.whenAnswer);
    if (!rule) i++;
    else if (rule.goTo === 'end') break;
    else i = s.questions.findIndex((x) => x.id === rule.goTo);
  }
  return seen;
}

export const submitSurveyResponse = defineAction({
  id: 'surveys.submit',
  ref: 'M19.A09',
  title: 'Submit simulated survey response',
  description: 'Simulate a respondent answering a published survey (answers keyed by question id). Branching decides which questions are required.',
  kind: 'create',
  input: z.object({ surveyId: z.string(), contactId: z.string().optional(), answers: z.record(z.string(), z.union([z.string(), z.number()])) }),
  output: responseSchema,
  example: { surveyId: 'srv_0001', contactId: 'con_0002', answers: { sq_0001: 4, sq_0002: 'yes', sq_0003: 'Great onboarding call' } },
  async handler({ surveyId, contactId, answers }, ctx) {
    const s = mustGet(surveysOf(ctx), surveyId, 'survey');
    check(s.status === 'published', `${s.name} is ${s.status}`);
    if (contactId) await lookup(ctx, 'contacts.get', { contactId });
    const errors: string[] = [];
    const shown = path(s, answers);
    for (const id of shown) {
      const q = questionOf(s, id);
      const a = answers[id];
      if (a === undefined || a === '') { if (q.required) errors.push(`"${q.text}" is required`); continue; }
      if (q.type !== 'text' && !q.options.includes(String(a))) errors.push(`"${q.text}" must be one of ${q.options.join(', ')}`);
    }
    for (const id of Object.keys(answers)) if (!s.questions.some((q) => q.id === id)) errors.push(`Unknown question ${id}`);
    if (errors.length) throw new ActionError('VALIDATION', errors.join('; '), { errors });
    const r = responsesOf(ctx).insert({ id: ctx.ids.next('srp'), surveyId, contactId: contactId ?? null, answers, submittedAt: now(ctx) });
    return ok(r, `Recorded response to ${s.name}`, [{ type: 'survey_response', id: r.id, op: 'create' }]);
  },
});

export const surveyResponseSummary = defineAction({
  id: 'surveys.responseSummary',
  ref: 'M19.A10',
  title: 'Get survey response summary',
  description: 'Results per question: response count, average for ratings, counts per option for choice/yes-no, and recent text answers.',
  kind: 'read',
  input: z.object({ surveyId: z.string() }),
  output: z.object({
    survey: z.string(),
    responses: z.number().int(),
    questions: z.array(z.object({ questionId: z.string(), text: z.string(), type: questionTypeSchema, answered: z.number().int(), average: z.number().nullable(), counts: z.record(z.string(), z.number().int()), samples: z.array(z.string()) })),
  }),
  example: { surveyId: 'srv_0001' },
  handler({ surveyId }, ctx) {
    const s = mustGet(surveysOf(ctx), surveyId, 'survey');
    const rs = responsesOf(ctx).all().filter((r) => r.surveyId === surveyId);
    const questions = s.questions.map((q) => {
      const answers = rs.map((r) => r.answers[q.id]).filter((a): a is string | number => a !== undefined && a !== '');
      const counts: Record<string, number> = {};
      if (q.type !== 'text') for (const a of answers) counts[String(a)] = (counts[String(a)] ?? 0) + 1;
      const average = q.type === 'rating' && answers.length ? Math.round((answers.reduce<number>((t, a) => t + Number(a), 0) / answers.length) * 100) / 100 : null;
      return { questionId: q.id, text: q.text, type: q.type, answered: answers.length, average, counts, samples: q.type === 'text' ? answers.slice(-5).map(String) : [] };
    });
    const headline = questions.filter((q) => q.average !== null).map((q) => `${q.text} avg ${q.average}`).join('; ');
    return ok({ survey: s.name, responses: rs.length, questions }, `${s.name}: ${rs.length} responses${headline ? `; ${headline}` : ''}`);
  },
});

export { questionSchema };
