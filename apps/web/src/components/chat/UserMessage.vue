<script setup lang="ts">
import { Bubble, BubbleContent } from '@/components/ui/bubble';
import { Message, MessageContent } from '@/components/ui/message';

defineProps<{ text: string }>();
</script>

<template>
  <Message align="end">
    <MessageContent>
      <Bubble align="end" variant="muted">
        <BubbleContent>{{ text }}</BubbleContent>
      </Bubble>
    </MessageContent>
  </Message>
</template>
