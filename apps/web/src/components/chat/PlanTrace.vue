<script setup lang="ts">
import { computed } from 'vue';
import { CircleCheckIcon, CircleDotIcon, CircleIcon, RouteIcon } from '@lucide/vue';
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/trace';
import type { Todo } from '@/composables/useAgentChat';

/** The agent's plan (the Plan pattern): its steps and how far it has got. */
const props = defineProps<{ todos: Todo[]; busy: boolean }>();

const done = computed(() => props.todos.filter((todo) => todo.status === 'completed').length);

const ICON = { completed: CircleCheckIcon, in_progress: CircleDotIcon, pending: CircleIcon } as const;

/** Animate the current step only while the agent is working. */
function lineStatus(todo: Todo) {
  if (todo.status === 'pending') return 'pending';
  if (todo.status === 'in_progress' && props.busy) return 'running';
  return undefined;
}
</script>

<template>
  <Trace>
    <TraceCollapsible default-open>
      <TraceCollapsibleTrigger>
        <TraceLine :status="busy && done < todos.length ? 'running' : undefined">
          <TraceIcon><RouteIcon /></TraceIcon>
          <TraceTitle>Plan</TraceTitle>
          <TraceDescription>{{ done }} of {{ todos.length }} done</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <Trace>
          <TraceLine v-for="todo in todos" :key="todo.content" :status="lineStatus(todo)">
            <TraceIcon><component :is="ICON[todo.status]" /></TraceIcon>
            <TraceTitle>{{ todo.content }}</TraceTitle>
          </TraceLine>
        </Trace>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  </Trace>
</template>
