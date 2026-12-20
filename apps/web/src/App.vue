<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useAgentChat } from './useAgentChat';

const THREAD_KEY = 'ask-ai.threadId';
const savedThread = localStorage.getItem(THREAD_KEY) ?? crypto.randomUUID();
localStorage.setItem(THREAD_KEY, savedThread);

const { threadId, messages, todos, approval, activity, busy, error, send, respond, stop, load } =
  useAgentChat(savedThread);
const draft = ref('');

function submit() {
  const text = draft.value;
  draft.value = '';
  void send(text);
}

function newThread() {
  const id = crypto.randomUUID();
  localStorage.setItem(THREAD_KEY, id);
  void load(id);
}

onMounted(() => load());
</script>

<template>
  <main>
    <h1>Ask AI</h1>
    <p>
      Thread <code>{{ threadId }}</code>
      <button type="button" :disabled="busy" @click="newThread">New thread</button>
    </p>

    <section v-if="todos.length">
      <h2>Plan</h2>
      <ol>
        <li v-for="todo in todos" :key="todo.content">[{{ todo.status }}] {{ todo.content }}</li>
      </ol>
    </section>

    <section>
      <h2>Messages</h2>
      <div v-for="m in messages" :key="m.id">
        <template v-if="m.type === 'tool'">
          <details>
            <summary>tool result: {{ m.name }}</summary>
            <pre>{{ m.content }}</pre>
          </details>
        </template>
        <template v-else>
          <p v-if="m.content"><strong>{{ m.type === 'human' ? 'You' : 'Agent' }}:</strong> {{ m.content }}</p>
          <p v-for="call in m.tool_calls ?? []" :key="call.id">
            → calls <code>{{ call.name }}</code> <code>{{ JSON.stringify(call.args) }}</code>
          </p>
        </template>
      </div>
      <p v-if="busy"><em>Agent is working…</em> <button type="button" @click="stop">Stop</button></p>
      <p v-if="error"><strong>Error:</strong> {{ error }}</p>
    </section>

    <section v-if="approval">
      <h2>Approval needed</h2>
      <div v-for="(action, i) in approval.actionRequests" :key="i">
        <p><code>{{ action.name }}</code></p>
        <pre>{{ JSON.stringify(action.args, null, 2) }}</pre>
      </div>
      <button type="button" :disabled="busy" @click="respond({ type: 'approve' })">Approve</button>
      <button type="button" :disabled="busy" @click="respond({ type: 'reject', message: 'The user rejected this action.' })">
        Reject
      </button>
    </section>

    <form @submit.prevent="submit">
      <input v-model="draft" :disabled="busy || !!approval" placeholder="Ask something…" size="60" />
      <button type="submit" :disabled="busy || !!approval || !draft.trim()">Send</button>
    </form>

    <details v-if="activity.length">
      <summary>Sub-agent activity ({{ activity.length }})</summary>
      <div v-for="(line, i) in activity" :key="i">{{ line }}</div>
    </details>
  </main>
</template>
