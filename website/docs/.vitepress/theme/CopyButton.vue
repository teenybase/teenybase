<script setup lang="ts">
import { ref } from 'vue'

const props = defineProps<{ content: string }>()
const copied = ref(false)

function copy() {
  navigator.clipboard.writeText(props.content).then(() => {
    copied.value = true
    setTimeout(() => copied.value = false, 2000)
  })
}
</script>

<template>
  <button class="copy-page-btn" @click="copy" :title="copied ? 'Copied!' : 'Copy to clipboard'">
    <svg v-if="!copied" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
    </svg>
    <svg v-else xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="20 6 9 17 4 12"/>
    </svg>
    {{ copied ? 'Copied!' : 'Copy page' }}
  </button>
</template>

<style scoped>
.copy-page-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid var(--gb-border);
  border-radius: var(--gb-radius-sm);
  background: var(--gb-bg-hover);
  color: var(--gb-text-secondary);
  font-size: 13px;
  font-family: var(--gb-font-body);
  cursor: pointer;
  transition: all var(--gb-transition-fast);
}
.copy-page-btn:hover {
  color: var(--gb-text-primary);
  border-color: var(--gb-accent);
  background: var(--gb-bg-active);
}
</style>
