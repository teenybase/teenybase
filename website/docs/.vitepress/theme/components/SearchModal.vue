<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import { useData, useRouter, withBase } from 'vitepress'

const props = defineProps({ open: Boolean })
const emit = defineEmits(['close'])

const { site } = useData()
const router = useRouter()

const query = ref('')
const inputRef = ref(null)

const allPages = computed(() => {
  const sidebar = site.value.themeConfig?.sidebar || []
  const pages = []
  for (const group of sidebar) {
    if (group.items) {
      for (const item of group.items) {
        pages.push({ ...item, group: group.text })
      }
    }
  }
  return pages
})

const results = computed(() => {
  if (!query.value.trim()) return allPages.value
  const q = query.value.toLowerCase()
  return allPages.value.filter(p =>
    p.text.toLowerCase().includes(q) ||
    p.group?.toLowerCase().includes(q)
  )
})

watch(() => props.open, async (val) => {
  if (val) {
    query.value = ''
    await nextTick()
    inputRef.value?.focus()
  }
})

function navigate(link) {
  router.go(withBase(link))
  emit('close')
}

function onKeydown(e) {
  if (e.key === 'Escape') {
    emit('close')
  }
}

</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="gb-search-overlay" @click.self="$emit('close')">
      <div class="gb-search-modal" @keydown="onKeydown">
        <div class="gb-search-input-wrap">
          <svg class="gb-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            ref="inputRef"
            v-model="query"
            class="gb-search-input"
            placeholder="Search documentation..."
            @keydown.escape="$emit('close')"
          />
          <kbd class="gb-search-esc" @click="$emit('close')">Esc</kbd>
        </div>
        <div class="gb-search-results" v-if="results.length">
          <button
            v-for="item in results"
            :key="item.link"
            class="gb-search-result"
            @click="navigate(item.link)"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
              <line x1="16" y1="13" x2="8" y2="13"/>
              <line x1="16" y1="17" x2="8" y2="17"/>
            </svg>
            <div class="gb-search-result-content">
              <span class="gb-search-result-title">{{ item.text }}</span>
              <span class="gb-search-result-group">{{ item.group }}</span>
            </div>
            <svg class="gb-search-result-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </button>
        </div>
        <div class="gb-search-empty" v-else>
          <span>No results for "{{ query }}"</span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.gb-search-overlay {
  position: fixed;
  inset: 0;
  background: var(--gb-bg-overlay);
  z-index: 200;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 10vh;
}

.gb-search-modal {
  width: 560px;
  max-width: calc(100vw - 32px);
  max-height: 70vh;
  background: var(--gb-bg-primary);
  border-radius: var(--gb-radius-lg);
  box-shadow: var(--gb-shadow-search);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--gb-border);
}

.gb-search-input-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--gb-border);
}

.gb-search-icon {
  color: var(--gb-text-tertiary);
  flex-shrink: 0;
}

.gb-search-input {
  flex: 1;
  border: none;
  background: none;
  font-size: var(--gb-font-size-base);
  color: var(--gb-text-primary);
  outline: none;
  font-family: var(--gb-font-body);
}

.gb-search-input::placeholder {
  color: var(--gb-text-tertiary);
}

.gb-search-esc {
  padding: 3px 8px;
  border: 1px solid var(--gb-border);
  border-radius: 0;
  font-size: 11px;
  color: var(--gb-text-tertiary);
  cursor: pointer;
  font-family: var(--gb-font-body);
  background: var(--gb-bg-hover);
}

.gb-search-results {
  overflow-y: auto;
  padding: 8px;
}

.gb-search-result {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 12px;
  border: none;
  background: none;
  border-radius: var(--gb-radius-sm);
  cursor: pointer;
  text-align: left;
  color: var(--gb-text-primary);
  font-family: var(--gb-font-body);
  transition: background var(--gb-transition-fast);
}

.gb-search-result:hover {
  background: var(--gb-bg-hover);
}

.gb-search-result svg:first-child {
  color: var(--gb-text-tertiary);
  flex-shrink: 0;
}

.gb-search-result-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.gb-search-result-title {
  font-size: var(--gb-font-size-sm);
  font-weight: 500;
  color: var(--gb-text-primary);
}

.gb-search-result-group {
  font-size: var(--gb-font-size-xs);
  color: var(--gb-text-tertiary);
}

.gb-search-result-arrow {
  color: var(--gb-text-tertiary);
  flex-shrink: 0;
  opacity: 0;
  transition: opacity var(--gb-transition-fast);
}

.gb-search-result:hover .gb-search-result-arrow {
  opacity: 1;
}

.gb-search-empty {
  padding: 32px;
  text-align: center;
  color: var(--gb-text-tertiary);
  font-size: var(--gb-font-size-sm);
}

/* Transitions */
</style>
