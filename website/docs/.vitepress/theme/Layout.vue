<script setup>
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { useData, useRoute } from 'vitepress'
import { Content } from 'vitepress'
import Header from './components/Header.vue'
import Sidebar from './components/Sidebar.vue'
import TableOfContents from './components/TableOfContents.vue'
import PageNav from './components/PageNav.vue'
import SearchModal from './components/SearchModal.vue'

const { page } = useData()
const route = useRoute()

const sidebarOpen = ref(false)
const searchOpen = ref(false)
const isMounted = ref(false)

function toggleSidebar() {
  sidebarOpen.value = !sidebarOpen.value
}

function handleSearchToggle() {
  searchOpen.value = !searchOpen.value
}

function onKeydown(e) {
  if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
    e.preventDefault()
    searchOpen.value = !searchOpen.value
  }
}

onMounted(() => {
  isMounted.value = true
  window.addEventListener('keydown', onKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
})

function goHome() {
  window.location.href = '/'
}

// Scroll to top on page change
watch(() => route.path, () => {
  sidebarOpen.value = false
  if (typeof window !== 'undefined') {
    window.scrollTo({ top: 0 })
  }
})
</script>

<template>
  <div class="gb-layout">
    <Header
      @toggle-sidebar="toggleSidebar"
      @open-search="handleSearchToggle"
    />

    <Sidebar :open="sidebarOpen" @close="sidebarOpen = false" />

    <main class="gb-main">
      <article class="gb-article" :key="route.path" v-if="!page.isNotFound">
        <div class="gb-content">
          <Content />
        </div>
        <PageNav />
      </article>
      <article class="gb-article gb-not-found" v-else>
        <div class="gb-content">
          <h1>Page not found</h1>
          <p>The page you're looking for doesn't exist or has been moved.</p>
          <a href="/" class="gb-back-link" @click.prevent="goHome">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <polyline points="15 18 9 12 15 6"/>
            </svg>
            Back to home
          </a>
        </div>
      </article>
    </main>

<!--		see --gb-toc-width-->
<!--    <TableOfContents :key="route.path" v-show="!page.isNotFound" />-->

    <div v-show="isMounted">
      <SearchModal :open="searchOpen" @close="searchOpen = false" />
    </div>
  </div>
</template>

<style scoped>
.gb-layout {
  min-height: 100vh;
}

.gb-main {
  margin-left: var(--gb-sidebar-width);
  margin-top: var(--gb-header-height);
  min-height: calc(100vh - var(--gb-header-height));
  display: flex;
  justify-content: center;
}

@media (max-width: 768px) {
  .gb-main {
    margin-left: 0;
  }
}

.gb-article {
  width: 100%;
  max-width: var(--gb-content-max-width);
  padding: 40px var(--gb-page-padding) 80px;
}

@media (max-width: 768px) {
  .gb-article {
    padding: 24px 20px 64px;
  }
}

@media (min-width: 1200px) {
  .gb-article {
    margin-right: var(--gb-toc-width);
  }
}

.gb-not-found {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: calc(100vh - var(--gb-header-height) - 160px);
  text-align: center;
}

.gb-not-found h1 {
  font-size: 48px;
  font-weight: 700;
  margin-bottom: 8px;
  letter-spacing: -0.02em;
}

.gb-not-found p {
  color: var(--gb-text-secondary);
  margin-bottom: 24px;
}

.gb-back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 10px 20px;
  background: var(--gb-accent);
  color: var(--gb-text-inverse);
  border-radius: var(--gb-radius-md);
  text-decoration: none;
  font-size: 14px;
  font-weight: 500;
  transition: background var(--gb-transition-fast);
}

.gb-back-link:hover {
  background: var(--gb-accent-hover);
}
</style>
