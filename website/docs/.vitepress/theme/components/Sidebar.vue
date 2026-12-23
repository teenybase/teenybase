<script setup>
import { ref, computed, watch } from 'vue'
import { useData, useRoute, withBase } from 'vitepress'

const { site } = useData()
const route = useRoute()

const props = defineProps({
  open: Boolean
})

const emit = defineEmits(['close'])

const sidebar = computed(() => site.value.themeConfig?.sidebar || [])

const collapsedGroups = ref({})

function toggleGroup(idx) {
  collapsedGroups.value[idx] = !collapsedGroups.value[idx]
}

function resolveLink(link) {
  return withBase(link)
}

function isActive(link) {
  const routePath = route.path.replace(/\.html$/, '').replace(/\/$/, '') || '/'
  const linkPath = withBase(link).replace(/\.html$/, '').replace(/\/$/, '') || '/'
  return routePath === linkPath
}

function isGroupActive(group) {
  return group.items?.some(item => isActive(item.link))
}

// Close sidebar on route change (mobile)
watch(() => route.path, () => {
  emit('close')
})
</script>

<template>
  <div class="gb-sidebar-wrapper">
  <div class="gb-sidebar-overlay" :class="{ visible: open }" @click="$emit('close')" />
  <aside class="gb-sidebar" :class="{ open }">
    <nav class="gb-sidebar-nav">
      <div
        v-for="(group, idx) in sidebar"
        :key="idx"
        class="gb-sidebar-group"
      >
        <button
          v-if="group.text"
          class="gb-sidebar-group-title"
          :class="{ active: isGroupActive(group) }"
          @click="toggleGroup(idx)"
        >
          <span>{{ group.text }}</span>
          <svg
            class="gb-chevron"
            :class="{ collapsed: collapsedGroups[idx] }"
            width="14" height="14" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
          >
            <polyline points="6 9 12 15 18 9"/>
          </svg>
        </button>

        <ul class="gb-sidebar-items" :class="{ collapsed: collapsedGroups[idx] }">
          <li v-for="item in group.items" :key="item.link" class="gb-sidebar-item">
            <a
              :href="resolveLink(item.link)"
              class="gb-sidebar-link"
              :class="{ active: isActive(item.link) }"
            >
              <span class="gb-sidebar-indicator" />
              <span class="gb-sidebar-link-text">{{ item.text }}</span>
            </a>
          </li>
        </ul>
      </div>
    </nav>

    <div class="gb-sidebar-footer">
      <div class="gb-powered-by">
        Powered by
        <a href="https://vitepress.dev" target="_blank" rel="noopener">VitePress</a>
      </div>
    </div>
  </aside>
  </div>
</template>

<style scoped>
.gb-sidebar-overlay {
  display: none;
  position: fixed;
  inset: 0;
  background: var(--gb-bg-overlay);
  z-index: 90;
  opacity: 0;
  transition: opacity var(--gb-transition);
}

.gb-sidebar-overlay.visible {
  display: block;
  opacity: 1;
}

.gb-sidebar {
  position: fixed;
  top: var(--gb-header-height);
  left: 0;
  bottom: 0;
  width: var(--gb-sidebar-width);
  background: var(--gb-bg-sidebar);
  border-right: 1px solid var(--gb-border-sidebar);
  overflow-y: auto;
  overflow-x: hidden;
  display: flex;
  flex-direction: column;
  z-index: 95;
  transition: transform var(--gb-transition);
}

@media (max-width: 768px) {
  .gb-sidebar {
    transform: translateX(-100%);
  }
  .gb-sidebar.open {
    transform: translateX(0);
  }
}

.gb-sidebar-nav {
  flex: 1;
  padding: 16px 12px;
}

.gb-sidebar-group {
  margin-bottom: 4px;
}

.gb-sidebar-group-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 8px 12px;
  border: none;
  background: none;
  font-size: var(--gb-font-size-xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--gb-text-tertiary);
  cursor: pointer;
  border-radius: 0;
  transition: color var(--gb-transition-fast);
  font-family: var(--gb-font-body);
}

.gb-sidebar-group-title.active {
  color: var(--gb-text-secondary);
}

.gb-sidebar-group-title:hover {
  color: var(--gb-text-primary);
}

.gb-chevron {
  transition: transform var(--gb-transition);
  flex-shrink: 0;
}

.gb-chevron.collapsed {
  transform: rotate(-90deg);
}

.gb-sidebar-items {
  list-style: none;
  padding: 0;
  margin: 0 0 8px;
  overflow: hidden;
  max-height: 500px;
  transition: max-height 0.3s ease, opacity 0.2s ease;
}

.gb-sidebar-items.collapsed {
  max-height: 0;
  opacity: 0;
  margin-bottom: 0;
}

.gb-sidebar-item {
  margin: 1px 0;
}

.gb-sidebar-link {
  display: flex;
  align-items: center;
  gap: 0;
  padding: 7px 12px;
  font-size: var(--gb-font-size-sm);
  color: var(--gb-text-sidebar);
  text-decoration: none;
  border-radius: 0;
  border: 1px solid transparent;
  transition: all var(--gb-transition-fast);
  position: relative;
}

.gb-sidebar-link:hover {
  color: var(--gb-text-sidebar-active);
  border-color: var(--gb-border);
}

.gb-sidebar-link.active {
  color: var(--gb-text-sidebar-active);
  border-color: var(--gb-sidebar-link-border-hover);
  background: var(--gb-bg-active);
}

.gb-sidebar-indicator {
  width: 3px;
  height: 18px;
  border-radius: 0;
  margin-right: 10px;
  flex-shrink: 0;
  transition: background var(--gb-transition-fast);
}

.gb-sidebar-link.active .gb-sidebar-indicator {
  background: var(--gb-accent-indicator);
}

.gb-sidebar-link-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Footer */
.gb-sidebar-footer {
  padding: 16px 20px;
  border-top: 1px solid var(--gb-border-sidebar);
}

.gb-powered-by {
  font-size: 11px;
  color: var(--gb-text-tertiary);
}

.gb-powered-by a {
  color: var(--gb-text-secondary);
  text-decoration: none;
}

.gb-powered-by a:hover {
  color: var(--gb-text-link);
}
</style>
