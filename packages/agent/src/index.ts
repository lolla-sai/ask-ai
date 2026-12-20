import { createDeepAgent } from "deepagents";
import { todoListMiddleware, tool } from "langchain";
import { TavilySearch } from "@langchain/tavily";
import { AzureChatOpenAI } from "@langchain/openai";
import { MemorySaver, type BaseCheckpointSaver } from "@langchain/langgraph";
import { z } from "zod";

const internetSearch = tool(
  async ({
    query,
    maxResults = 5,
    topic = "general",
    includeRawContent = false,
  }: {
    query: string;
    maxResults?: number;
    topic?: "general" | "news" | "finance";
    includeRawContent?: boolean;
  }) => {
    const tavilySearch = new TavilySearch({
      maxResults,
      tavilyApiKey: process.env.TAVILY_API_KEY,
      includeRawContent,
      topic,
    });
    return await tavilySearch._call({ query });
  },
  {
    name: "internet_search",
    description: "Run a web search",
    schema: z.object({
      query: z.string().describe("The search query"),
      maxResults: z
        .number()
        .optional()
        .default(5)
        .describe("Maximum number of results to return"),
      topic: z
        .enum(["general", "news", "finance"])
        .optional()
        .default("general")
        .describe("Search topic category"),
      includeRawContent: z
        .boolean()
        .optional()
        .default(false)
        .describe("Whether to include raw content"),
    }),
  },
);

// System prompt to steer the agent to be an expert researcher
const researchInstructions = `You are an expert researcher. Your job is to conduct thorough research and then write a polished report.

You have access to an internet search tool as your primary means of gathering information.

## \`internet_search\`

Use this to run an internet search for a given query. You can specify the max number of results to return, the topic, and whether raw content should be included.
`;

export interface ResearchAgentOptions {
  /** Where thread state is saved. Defaults to in-memory, which is lost on restart. */
  checkpointer?: BaseCheckpointSaver;
  /** Tool names that pause for human approval before they run. */
  approveTools?: string[];
}

/**
 * Builds the research agent. Reads AZURE_OPENAI_API_KEY, AZURE_OPENAI_ENDPOINT,
 * AZURE_OPENAI_API_DEPLOYMENT_NAME (and optionally AZURE_OPENAI_API_VERSION)
 * from the environment.
 */
export function createResearchAgent(options: ResearchAgentOptions = {}) {
  const model = new AzureChatOpenAI({
    azureOpenAIApiVersion: process.env.AZURE_OPENAI_API_VERSION ?? "2025-04-01-preview",
  });

  return createDeepAgent({
    model,
    tools: [internetSearch],
    systemPrompt: researchInstructions,
    middleware: [todoListMiddleware()],
    checkpointer: options.checkpointer ?? new MemorySaver(),
    interruptOn: Object.fromEntries((options.approveTools ?? []).map((name) => [name, true])),
  });
}

export type ResearchAgent = ReturnType<typeof createResearchAgent>;
