<script setup>
import { ref, onMounted, onUnmounted, computed, watch } from 'vue'
import { useData } from 'vitepress'

const { page } = useData()
const activeId = ref('')
const headers = computed(() => page.value.headers?.filter(h => h.level === 2 || h.level === 3) || [])

let observer = null

function observeHeaders() {
  if (observer) observer.disconnect()
  if (typeof window === 'undefined') return

  const elements = headers.value
    .map(h => document.getElementById(h.slug))
    .filter(Boolean)

  if (!elements.length) return

  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          activeId.value = entry.target.id
          break
        }
      }
    },
    { rootMargin: '-80px 0px -70% 0px', threshold: 0 }
  )

  elements.forEach(el => observer.observe(el))
}

onMounted(() => {
  setTimeout(observeHeaders, 200)
})

watch(() => page.value.relativePath, () => {
  setTimeout(observeHeaders, 200)
})

onUnmounted(() => {
  if (observer) observer.disconnect()
})

function scrollTo(slug) {
  const el = document.getElementById(slug)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    activeId.value = slug
  }
}
</script>

<template>
  <div class="gb-toc" v-show="headers.length">
    <div class="gb-toc-title">On this page</div>
    <ul class="gb-toc-list">
      <li
        v-for="header in headers"
        :key="header.slug"
        class="gb-toc-item"
        :class="{
          active: activeId === header.slug,
          nested: header.level === 3
        }"
      >
        <a
          :href="`#${header.slug}`"
          class="gb-toc-link"
          :class="{ active: activeId === header.slug }"
          @click.prevent="scrollTo(header.slug)"
        >
          {{ header.title }}
        </a>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.gb-toc {
  position: fixed;
  top: calc(var(--gb-header-height) + 32px);
  right: 24px;
  width: var(--gb-toc-width);
  max-height: calc(100vh - var(--gb-header-height) - 64px);
  overflow-y: auto;
}

@media (max-width: 1200px) {
  .gb-toc {
    display: none;
  }
}

.gb-toc-title {
  font-size: var(--gb-font-size-xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--gb-text-tertiary);
  padding: 0 0 10px;
  margin-bottom: 4px;
}

.gb-toc-list {
  list-style: none;
  padding: 0;
  margin: 0;
  border-left: 1px solid var(--gb-border-light);
}

.gb-toc-item {
  margin: 0;
}

.gb-toc-item.nested {
  padding-left: 12px;
}

.gb-toc-link {
  display: block;
  padding: 4px 12px;
  font-size: var(--gb-font-size-xs);
  line-height: 1.5;
  color: var(--gb-text-tertiary);
  text-decoration: none;
  border-left: 2px solid transparent;
  margin-left: -1px;
  transition: all var(--gb-transition-fast);
}

.gb-toc-link:hover {
  color: var(--gb-text-secondary);
}

.gb-toc-link.active {
  color: var(--gb-text-primary);
  border-left-color: var(--gb-accent-indicator);
}
</style>
