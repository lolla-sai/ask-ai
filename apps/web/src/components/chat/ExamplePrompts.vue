<script setup lang="ts">
import { Button } from '@/components/ui/button';

/** Starter prompts on an empty chat. Clicking one sends it right away. */
defineProps<{ disabled: boolean }>();
const emit = defineEmits<{ send: [text: string] }>();

const examples = [
  { label: 'Direct', text: 'Which invoices are overdue?' },
  { label: 'Indirect', text: 'Who is still waiting on us to get back to them?' },
  { label: 'Multi-step', text: "Find new leads who haven't booked an appointment and create follow-up tasks." },
  { label: 'Ambiguous', text: 'Send Sarah a reminder about her invoice.' },
];
</script>

<template>
  <div class="flex flex-col items-center gap-6 py-16">
    <div class="text-center">
      <h2 class="text-lg font-semibold">What can I help with?</h2>
      <p class="text-muted-foreground text-sm">Ask about contacts, deals, invoices, bookings and more, or try one of these.</p>
    </div>
    <div class="grid w-full gap-3 sm:grid-cols-2">
      <Button
        v-for="example in examples"
        :key="example.text"
        variant="outline"
        class="h-auto flex-col items-start justify-start gap-1 whitespace-normal p-4 text-left"
        :disabled="disabled"
        @click="emit('send', example.text)"
      >
        <span class="text-muted-foreground text-xs font-medium">{{ example.label }}</span>
        <span class="font-normal">{{ example.text }}</span>
      </Button>
    </div>
  </div>
</template>
