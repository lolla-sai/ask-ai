import { BotIcon, SearchIcon, WrenchIcon } from '@lucide/vue';
import type { Component } from 'vue';

/** How a tool call reads in the UI: "Ran {label}", "Run {label}?". */
export function describeToolCall(name: string, args: Record<string, unknown>): { label: string; icon: Component } {
  switch (name) {
    case 'internet_search':
      return { label: `search “${args.query}”`, icon: SearchIcon };
    case 'task':
      return { label: `sub-agent: ${args.description}`, icon: BotIcon };
    default:
      return { label: name, icon: WrenchIcon };
  }
}

/** Pretty-print JSON tool output; leave anything else as it is. */
export function formatToolOutput(content: string): string {
  try {
    return JSON.stringify(JSON.parse(content), null, 2);
  } catch {
    return content;
  }
}
