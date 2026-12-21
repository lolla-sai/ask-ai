import { ChatOpenAI } from '@langchain/openai';
import type { LangfuseClient } from '@langfuse/client';
import { z } from 'zod';
import type { AgentRunOutput } from './agent-task';
import { JUDGE_PROMPT, type Turn } from './datasets';

const Verdict = z.object({
  score: z.number().min(0).max(1).describe('0 to 1, per the rubric'),
  reasoning: z.string().describe('Two or three sentences: what was right, what was missing or wrong'),
});
export type Verdict = z.infer<typeof Verdict>;

/**
 * LLM-as-judge with the prompt kept in Langfuse.
 * Same Azure credentials as the agent; JUDGE_DEPLOYMENT picks a different (cheap) deployment.
 */
export function createJudge(langfuse: LangfuseClient) {
  const model = new ChatOpenAI({
    // Same Azure OpenAI v1 endpoint as the agent; JUDGE_DEPLOYMENT picks a cheaper deployment.
    model: process.env.JUDGE_DEPLOYMENT ?? process.env.AZURE_OPENAI_API_DEPLOYMENT_NAME,
    apiKey: process.env.AZURE_OPENAI_API_KEY,
    configuration: { baseURL: new URL('openai/v1', process.env.AZURE_OPENAI_ENDPOINT).href },
  }).withStructuredOutput(Verdict, { name: 'verdict' });

  const show = (value: unknown) => (value == null ? '(none)' : JSON.stringify(value, null, 2));

  return async function judge(turns: Turn[], output: AgentRunOutput, expected: unknown, notes: unknown) {
    const prompt = await langfuse.prompt.get(JUDGE_PROMPT, { type: 'chat' });
    const messages = prompt.compile({
      turns: turns.map((t, i) => `${i + 1}. ${typeof t === 'string' ? t : 'approve' in t ? '[approves]' : '[rejects]'}`).join('\n'),
      actions: output.actions.map((a) => `- ${a.action} → ${a.ok ? 'ok' : 'error'}: ${a.result}`).join('\n') || '(none)',
      paused: output.paused.join(', ') || '(none)',
      replies: output.replies.map((r, i) => `After turn ${i + 1}:\n${r || '(no text)'}`).join('\n\n'),
      expected: show(expected),
      notes: show(notes),
    });
    return model.invoke(messages);
  };
}
