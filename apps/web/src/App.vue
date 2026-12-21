<script setup lang="ts">
import { onMounted } from 'vue';
import { PlusIcon } from '@lucide/vue';
import { Button } from '@/components/ui/button';
import ApprovalPrompt from '@/components/chat/ApprovalPrompt.vue';
import ChatThread from '@/components/chat/ChatThread.vue';
import PlanTrace from '@/components/chat/PlanTrace.vue';
import PromptInput from '@/components/chat/PromptInput.vue';
import { useAgentChat } from '@/composables/useAgentChat';

// Keep the conversation across reloads by remembering its thread id.
const THREAD_KEY = 'ask-ai.threadId';
const savedThread = localStorage.getItem(THREAD_KEY) ?? crypto.randomUUID();
localStorage.setItem(THREAD_KEY, savedThread);

const chat = useAgentChat(savedThread);
const { messages, toolResults, todos, approval, busy, error } = chat;

function newThread() {
  const id = crypto.randomUUID();
  localStorage.setItem(THREAD_KEY, id);
  void chat.load(id);
}

onMounted(() => chat.load());
</script>

<template>
  <div class="flex h-dvh flex-col">
    <header class="flex items-center justify-between border-b px-4 py-2">
      <h1 class="font-semibold">Ask AI</h1>
      <Button variant="ghost" size="sm" :disabled="busy" @click="newThread">
        <PlusIcon /> New chat
      </Button>
    </header>

    <main class="min-h-0 flex-1">
      <ChatThread :messages="messages" :tool-results="toolResults" :busy="busy" @send="chat.send" />
    </main>

    <footer class="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 pb-4">
      <PlanTrace v-if="todos.length" :todos="todos" :busy="busy" />
      <ApprovalPrompt
        v-if="approval"
        :request="approval"
        :disabled="busy"
        @approve="chat.respond({ type: 'approve' })"
        @deny="chat.respond({ type: 'reject', message: 'The user denied this tool call.' })"
      />
      <p v-if="error" class="text-destructive text-sm">{{ error }}</p>
      <PromptInput :busy="busy" :disabled="!!approval" @send="chat.send" @stop="chat.stop" />
    </footer>
  </div>
</template>
