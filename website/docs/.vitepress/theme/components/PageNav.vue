<script setup>
import { computed } from 'vue'
import { useData, useRoute, withBase } from 'vitepress'

const { site } = useData()
const route = useRoute()

const flatLinks = computed(() => {
  const sidebar = site.value.themeConfig?.sidebar || []
  const links = []
  for (const group of sidebar) {
    if (group.items) {
      for (const item of group.items) {
        links.push(item)
      }
    }
  }
  return links
})

const currentIndex = computed(() => {
  const routePath = route.path.replace(/\.html$/, '').replace(/\/$/, '') || '/'
  return flatLinks.value.findIndex(item => {
    const linkPath = withBase(item.link).replace(/\.html$/, '').replace(/\/$/, '') || '/'
    return routePath === linkPath
  })
})

const prevLink = computed(() => {
  if (currentIndex.value > 0) return flatLinks.value[currentIndex.value - 1]
  return null
})

const nextLink = computed(() => {
  if (currentIndex.value >= 0 && currentIndex.value < flatLinks.value.length - 1) {
    return flatLinks.value[currentIndex.value + 1]
  }
  return null
})
</script>

<template>
  <nav class="gb-page-nav" v-if="prevLink || nextLink">
    <a v-if="prevLink" :href="withBase(prevLink.link)" class="gb-page-nav-link gb-page-nav-prev">
      <span class="gb-page-nav-dir">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <polyline points="15 18 9 12 15 6"/>
        </svg>
        Previous
      </span>
      <span class="gb-page-nav-title">{{ prevLink.text }}</span>
    </a>
    <span v-else />
    <a v-if="nextLink" :href="withBase(nextLink.link)" class="gb-page-nav-link gb-page-nav-next">
      <span class="gb-page-nav-dir">
        Next
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <polyline points="9 18 15 12 9 6"/>
        </svg>
      </span>
      <span class="gb-page-nav-title">{{ nextLink.text }}</span>
    </a>
  </nav>
</template>

<style scoped>
.gb-page-nav {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  margin-top: 48px;
  padding-top: 24px;
  border-top: 1px solid var(--gb-border);
}

.gb-page-nav-link {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 16px;
  border: 1px solid var(--gb-border);
  border-radius: var(--gb-radius-md);
  text-decoration: none;
  transition: all var(--gb-transition);
  max-width: 50%;
  min-width: 0;
}

.gb-page-nav-link:hover {
  border-color: var(--gb-accent);
  background: var(--gb-bg-hover);
}

.gb-page-nav-prev {
  align-items: flex-start;
}

.gb-page-nav-next {
  align-items: flex-end;
  margin-left: auto;
}

.gb-page-nav-dir {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--gb-font-size-xs);
  color: var(--gb-text-tertiary);
  font-weight: 500;
}

.gb-page-nav-title {
  font-size: var(--gb-font-size-sm);
  font-weight: 500;
  color: var(--gb-accent);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
