<script setup lang="ts">
import { ref } from 'vue'

const props = defineProps<{ prompt: string }>()
const copied = ref(false)
const showModal = ref(false)

function copy() {
  navigator.clipboard.writeText(props.prompt).then(() => {
    copied.value = true
    setTimeout(() => copied.value = false, 2000)
  })
}
</script>

<template>
  <div class="agent-prompt-wrapper">
    <div class="agent-prompt-label">Using a coding agent?</div>
    <div class="agent-prompt-buttons">
      <button class="copy-page-btn" @click="showModal = true">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
          <circle cx="12" cy="12" r="3"/>
        </svg>
        Show Prompt
      </button>
      <button class="copy-page-btn" @click="copy">
        <svg v-if="!copied" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
        </svg>
        <svg v-else xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="20 6 9 17 4 12"/>
        </svg>
        {{ copied ? 'Copied!' : 'Copy Prompt' }}
      </button>
    </div>
  </div>

  <Teleport to="body">
    <div v-if="showModal" class="agent-modal-overlay" @click.self="showModal = false">
      <div class="agent-modal">
        <div class="agent-modal-header">
          <span class="agent-modal-title">Agent Prompt</span>
          <button class="agent-modal-close" @click="showModal = false">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
        <pre class="agent-modal-code"><code>{{ prompt }}</code></pre>
        <div class="agent-modal-footer">
          <button class="copy-page-btn" @click="copy">
            <svg v-if="!copied" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
            </svg>
            <svg v-else xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
            {{ copied ? 'Copied!' : 'Copy Prompt' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.agent-prompt-wrapper {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 16px 0;
  padding: 12px 16px;
  border: 1px solid var(--gb-border);
  border-radius: var(--gb-radius-sm);
  background: var(--gb-bg-hover);
}
.agent-prompt-label {
  font-size: 14px;
  font-family: var(--gb-font-body);
  color: var(--gb-text-secondary);
  white-space: nowrap;
}
.agent-prompt-buttons {
  display: flex;
  gap: 8px;
  margin-left: auto;
}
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

.agent-modal-overlay {
  position: fixed;
  inset: 0;
  background: var(--gb-bg-overlay);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
}
.agent-modal {
  background: var(--gb-bg-primary);
  border: 1px solid var(--gb-border);
  border-radius: var(--gb-radius-sm);
  width: min(640px, 90vw);
  max-height: 80vh;
  display: flex;
  flex-direction: column;
}
.agent-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid var(--gb-border);
}
.agent-modal-title {
  font-size: 14px;
  font-weight: 600;
  font-family: var(--gb-font-body);
  color: var(--gb-text-primary);
}
.agent-modal-close {
  background: none;
  border: none;
  color: var(--gb-text-secondary);
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  border-radius: 4px;
  transition: all var(--gb-transition-fast);
}
.agent-modal-close:hover {
  color: var(--gb-text-primary);
  background: var(--gb-bg-hover);
}
.agent-modal-code {
  margin: 0;
  padding: 16px;
  overflow: auto;
  flex: 1;
  font-size: 13px;
  line-height: 1.6;
  font-family: var(--gb-font-mono);
  background: var(--gb-bg-code-block);
  color: var(--gb-text-primary);
  white-space: pre-wrap;
  word-break: break-word;
}
.agent-modal-footer {
  display: flex;
  justify-content: flex-end;
  padding: 12px 16px;
  border-top: 1px solid var(--gb-border);
}
</style>
