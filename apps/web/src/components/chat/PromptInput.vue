<script setup lang="ts">
import { computed, ref } from 'vue';
import { ArrowUpIcon, SquareIcon } from '@lucide/vue';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group';

/** The message field (the Prompt Input pattern). Enter sends, Shift+Enter adds a line. */
const props = defineProps<{ busy: boolean; disabled: boolean }>();
const emit = defineEmits<{ send: [text: string]; stop: [] }>();

const text = ref('');
const canSend = computed(() => !props.busy && !props.disabled && text.value.trim().length > 0);

function submit() {
  if (!canSend.value) return;
  emit('send', text.value);
  text.value = '';
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    submit();
  }
}
</script>

<template>
  <form @submit.prevent="submit">
    <InputGroup>
      <InputGroupTextarea
        v-model="text"
        :disabled="disabled"
        :placeholder="disabled ? 'Answer the approval above to continue…' : 'Ask the agent…'"
        class="p-3"
        @keydown="onKeydown"
      />
      <InputGroupAddon align="block-end">
        <InputGroupButton
          v-if="busy"
          size="icon-sm"
          variant="outline"
          class="ml-auto rounded-full"
          aria-label="Stop"
          @click="emit('stop')"
        >
          <SquareIcon />
        </InputGroupButton>
        <InputGroupButton
          v-else
          type="submit"
          size="icon-sm"
          variant="default"
          class="ml-auto rounded-full"
          :disabled="!canSend"
          aria-label="Send"
        >
          <ArrowUpIcon />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  </form>
</template>
