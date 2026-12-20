<script setup lang="ts">
import { computed } from 'vue';
import { ShieldQuestionIcon } from '@lucide/vue';
import { Button } from '@/components/ui/button';
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item';
import type { ApprovalRequest } from '@/composables/useAgentChat';
import { describeToolCall } from '@/lib/tools';

/** Asks to approve the tool calls the agent paused on (the Confirmation pattern). */
const props = defineProps<{ request: ApprovalRequest; disabled: boolean }>();
const emit = defineEmits<{ approve: []; deny: [] }>();

const labels = computed(() => props.request.actionRequests.map((action) => describeToolCall(action.name, action.args).label));
const title = computed(() => (labels.value.length === 1 ? `Run ${labels.value[0]}?` : `Run ${labels.value.length} tool calls?`));
</script>

<template>
  <Item variant="outline" size="sm">
    <ItemMedia variant="icon"><ShieldQuestionIcon /></ItemMedia>
    <ItemContent>
      <ItemTitle>{{ title }}</ItemTitle>
      <ItemDescription v-if="labels.length > 1">{{ labels.join(' · ') }}</ItemDescription>
    </ItemContent>
    <ItemActions>
      <Button size="sm" variant="outline" :disabled="disabled" @click="emit('deny')">Deny</Button>
      <Button size="sm" :disabled="disabled" @click="emit('approve')">Approve</Button>
    </ItemActions>
  </Item>
</template>
