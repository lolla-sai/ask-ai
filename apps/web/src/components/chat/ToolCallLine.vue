<script setup lang="ts">
import { computed } from 'vue';
import { CodeBlock, CodeBlockContent } from '@/components/ui/code-block';
import {
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/trace';
import type { ChatMessage, ToolCall } from '@/composables/useAgentChat';
import { describeToolCall, formatToolOutput } from '@/lib/tools';

/**
 * One tool call (the Tool pattern): a plain line while it waits or runs,
 * a collapsible line with its output once the result arrives.
 */
const props = defineProps<{
  call: ToolCall;
  /** The tool's result message, once it has run. */
  result?: ChatMessage;
  /** Whether the agent is still working. */
  busy: boolean;
}>();

const tool = computed(() => describeToolCall(props.call.name, props.call.args));
// Failed or rejected calls come back as tool messages with status "error".
const failed = computed(() => props.result?.status === 'error');
const output = computed(() => formatToolOutput(props.result?.content ?? ''));
</script>

<template>
  <TraceCollapsible v-if="result">
    <TraceCollapsibleTrigger>
      <TraceLine :status="failed ? 'error' : undefined">
        <TraceIcon><component :is="tool.icon" /></TraceIcon>
        <TraceTitle>{{ failed ? 'Did not run' : 'Ran' }} {{ tool.label }}</TraceTitle>
      </TraceLine>
    </TraceCollapsibleTrigger>
    <TraceCollapsibleContent>
      <CodeBlock size="sm">
        <CodeBlockContent wrap class="max-h-64">{{ output }}</CodeBlockContent>
      </CodeBlock>
    </TraceCollapsibleContent>
  </TraceCollapsible>

  <TraceLine v-else :status="busy ? 'running' : 'pending'">
    <TraceIcon><component :is="tool.icon" /></TraceIcon>
    <TraceTitle>{{ busy ? 'Running' : 'Waiting to run' }} {{ tool.label }}</TraceTitle>
  </TraceLine>
</template>
