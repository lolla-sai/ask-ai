<script setup lang="ts">
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller';
import type { ChatMessage } from '@/composables/useAgentChat';
import AgentMessage from './AgentMessage.vue';
import ExamplePrompts from './ExamplePrompts.vue';
import UserMessage from './UserMessage.vue';

/** The conversation (the Chat pattern). Tool results are shown on the call that produced them. */
const props = defineProps<{
  messages: ChatMessage[];
  toolResults: Map<string | undefined, ChatMessage>;
  busy: boolean;
}>();
const emit = defineEmits<{ send: [text: string] }>();

/** Skip tool messages and AI messages with nothing to show (e.g. a plan update only). */
function isShown(message: ChatMessage): boolean {
  if (message.type === 'human') return true;
  if (message.type !== 'ai') return false;
  return Boolean(message.content) || (message.tool_calls ?? []).some((call) => call.name !== 'write_todos');
}

function isStreaming(message: ChatMessage): boolean {
  return props.busy && message === props.messages.at(-1);
}
</script>

<template>
  <MessageScrollerProvider auto-scroll>
    <MessageScroller class="h-full">
      <MessageScrollerViewport>
        <MessageScrollerContent class="mx-auto max-w-3xl gap-6 px-4 py-6" :aria-busy="busy">
          <ExamplePrompts v-if="!messages.length" :disabled="busy" @send="emit('send', $event)" />
          <template v-for="message in messages" :key="message.id">
            <MessageScrollerItem
              v-if="isShown(message)"
              :message-id="message.id"
              :scroll-anchor="message.type === 'human'"
            >
              <UserMessage v-if="message.type === 'human'" :text="message.content" />
              <AgentMessage
                v-else
                :message="message"
                :tool-results="toolResults"
                :busy="busy"
                :streaming="isStreaming(message)"
              />
            </MessageScrollerItem>
          </template>
        </MessageScrollerContent>
      </MessageScrollerViewport>
      <MessageScrollerButton />
    </MessageScroller>
  </MessageScrollerProvider>
</template>
