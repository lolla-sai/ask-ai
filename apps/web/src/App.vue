<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api } from './api';
import type { ActionSummary, HealthResponse } from '@ask-ai/contracts';

const count = ref(0);
const ctx = ref<{ health: null | HealthResponse; actions: ActionSummary[] }>({
  health: null,
  actions: []
});

function increment(e: PointerEvent): void {
  count.value++;
}

onMounted(async () => {
  [ctx.value.health, ctx.value.actions] = await Promise.all([api.health(), api.actions()]);
});
</script>

<template>
  <main>
    <h1>Hello World!</h1>
    <p>This is the count: {{ count }}</p>
    <button type="button" @click="increment">Increase Count!</button>

    <hr />
    <h2>Health</h2>
    <pre>{{ ctx.health }}</pre>
    <hr />
    <h2>Actions</h2>
    <pre>{{ ctx.actions }}</pre>
    
  </main>
</template>