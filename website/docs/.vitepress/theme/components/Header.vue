<script setup>
import { inject } from 'vue'
import { useData } from 'vitepress'

const { site, isDark } = useData()
const toggleAppearance = inject('toggle-appearance', () => {
  isDark.value = !isDark.value
})

defineEmits(['toggle-sidebar', 'open-search'])

function goHome() {
  window.location.href = '/'
}
</script>

<template>
  <header class="gb-header">
    <div class="gb-header-left">
      <button class="gb-menu-toggle" @click="$emit('toggle-sidebar')" aria-label="Toggle sidebar">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>
      <a href="/" class="gb-header-logo" @click.prevent="goHome">
        <span class="gb-logo-text">teenybase</span>
        <span class="gb-logo-docs">docs</span>
      </a>
    </div>

    <button class="gb-search-trigger" @click="$emit('open-search')">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <span class="gb-search-text">Search</span>
      <span class="gb-search-shortcut">
        <kbd>⌘</kbd><kbd>K</kbd>
      </span>
    </button>

    <div class="gb-header-right">
      <button class="gb-theme-toggle" @click="toggleAppearance" aria-label="Toggle color mode" title="Toggle color mode">
        <svg class="gb-theme-icon gb-theme-icon-moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
        </svg>
        <svg class="gb-theme-icon gb-theme-icon-sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle cx="12" cy="12" r="5"/>
          <line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>
          <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
          <line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>
          <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
        </svg>
      </button>
      <a
        v-for="item in (site.themeConfig?.nav || [])"
        :key="item.text"
        :href="item.link"
        class="gb-header-link"
        target="_blank"
        rel="noopener"
      >
        {{ item.text }}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
          <polyline points="15 3 21 3 21 9"/>
          <line x1="10" y1="14" x2="21" y2="3"/>
        </svg>
      </a>
    </div>
  </header>
</template>

<style scoped>
.gb-header {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: var(--gb-header-height);
  border-bottom: 1px solid var(--gb-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  z-index: 100;
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  background: color-mix(in srgb, var(--gb-bg-primary) 20%, transparent);
}

.gb-header-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 200px;
}

.gb-menu-toggle {
  display: none;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border: none;
  background: none;
  border-radius: var(--gb-radius-sm);
  color: var(--gb-text-secondary);
  cursor: pointer;
  transition: all var(--gb-transition-fast);
}

.gb-menu-toggle:hover {
  background: var(--gb-bg-hover);
  color: var(--gb-text-primary);
}

@media (max-width: 768px) {
  .gb-menu-toggle {
    display: flex;
  }
}

.gb-header-logo {
  display: flex;
  align-items: baseline;
  gap: 6px;
  text-decoration: none;
  color: var(--gb-text-primary);
}

.gb-logo-text {
  font-size: 17px;
  font-weight: 200;
  letter-spacing: -0.01em;
  white-space: nowrap;
}

.gb-logo-docs {
  font-size: 12px;
  font-weight: 400;
  color: var(--gb-text-tertiary);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

/* Search trigger — styled like landing page install-command */
.gb-search-trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 14px;
  background: transparent;
  border: 1px solid var(--gb-border);
  border-radius: 0;
  color: var(--gb-text-tertiary);
  cursor: pointer;
  font-size: var(--gb-font-size-sm);
  font-family: var(--gb-font-mono);
  min-width: 240px;
  transition: all var(--gb-transition);
}

.gb-search-trigger:hover {
  border-color: var(--gb-sidebar-link-border-hover);
  color: var(--gb-text-secondary);
}

.gb-search-text {
  flex: 1;
  text-align: left;
}

.gb-search-shortcut {
  display: flex;
  gap: 3px;
}

.gb-search-shortcut kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 4px;
  background: var(--gb-bg-primary);
  border: 1px solid var(--gb-border);
  border-radius: 0;
  font-size: 11px;
  font-family: var(--gb-font-body);
  color: var(--gb-text-tertiary);
}

@media (max-width: 600px) {
  .gb-search-trigger {
    min-width: auto;
    padding: 7px 10px;
  }
  .gb-search-text,
  .gb-search-shortcut {
    display: none;
  }
}

/* Right side */
.gb-header-right {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 200px;
  justify-content: flex-end;
}

.gb-theme-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  width: 34px;
  height: 34px;
  border: none;
  background: none;
  border-radius: var(--gb-radius-sm);
  color: var(--gb-text-secondary);
  cursor: pointer;
  transition: all var(--gb-transition-fast);
}

.gb-theme-toggle:hover {
  background: var(--gb-bg-hover);
  color: var(--gb-text-primary);
}

.gb-theme-icon {
  position: absolute;
  transition: opacity var(--gb-transition-fast);
}

.gb-theme-icon-sun {
  opacity: 0;
}

.dark .gb-theme-icon-moon {
  opacity: 0;
}

.dark .gb-theme-icon-sun {
  opacity: 1;
}

.gb-header-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  font-size: var(--gb-font-size-sm);
  color: var(--gb-text-secondary);
  text-decoration: none;
  border-radius: var(--gb-radius-sm);
  transition: all var(--gb-transition-fast);
}

.gb-header-link:hover {
  color: var(--gb-text-primary);
  background: var(--gb-bg-hover);
}

@media (max-width: 600px) {
  .gb-header-link {
    display: none;
  }
}
</style>
