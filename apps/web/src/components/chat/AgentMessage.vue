<script setup lang="ts">
import { computed } from 'vue';
import { Markdown } from '@comark/vue';
import { Message, MessageContent } from '@/components/ui/message';
import { Trace } from '@/components/ui/trace';
import type { ChatMessage } from '@/composables/useAgentChat';
import ToolCallLine from './ToolCallLine.vue';

/** One agent message: the tool calls it made, then its reply as markdown. */
const props = defineProps<{
  message: ChatMessage;
  toolResults: Map<string | undefined, ChatMessage>;
  busy: boolean;
  /** True only for the reply that is still streaming in. */
  streaming: boolean;
}>();

// The plan has its own panel, so plan updates are not shown as tool calls.
const toolCalls = computed(() => (props.message.tool_calls ?? []).filter((call) => call.name !== 'write_todos'));
</script>

<template>
  <Message>
    <MessageContent class="gap-2">
      <Trace v-if="toolCalls.length">
        <ToolCallLine
          v-for="call in toolCalls"
          :key="call.id"
          :call="call"
          :result="toolResults.get(call.id)"
          :busy="busy"
        />
      </Trace>
      <!-- Markdown renders asynchronously, so it needs a Suspense boundary. -->
      <Suspense v-if="message.content">
        <Markdown class="prose prose-sm max-w-none" :value="message.content" :streaming="streaming" />
      </Suspense>
    </MessageContent>
  </Message>
</template>
