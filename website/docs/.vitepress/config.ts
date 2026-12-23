import { defineConfig, type HeadConfig } from 'vitepress'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SIDEBAR, META, ORIGIN, DOCS_BASE, TITLE_SUFFIX, allPages } from './pages.mjs'
import { OG_WIDTH, OG_HEIGHT, cardHash, ogFile } from '../../scripts/og-card.mjs'
import { pageDates } from '../../scripts/lastmod.mjs'

const DOCS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const OG_MANIFEST_FILE = join(DOCS_DIR, '..', 'public', 'og', 'manifest.json')
const ogManifest: Record<string, string> = existsSync(OG_MANIFEST_FILE) ? JSON.parse(readFileSync(OG_MANIFEST_FILE, 'utf8')) : {}
const SECTION = new Map(allPages().map((p) => [p.link, p.link === '/' ? 'Introduction' : p.section]))

// 'index.md' -> '/', 'guides/rls.md' -> '/guides/rls'
const routeOf = (relativePath: string) => '/' + relativePath.replace(/\.md$/, '').replace(/(^|\/)index$/, '')
const urlOf = (route: string) => ORIGIN + DOCS_BASE.slice(0, -1) + (route === '/' ? '/' : route)
// the page's markdown copy, written by scripts/postbuild.mjs
const mdUrlOf = (route: string) => DOCS_BASE + (route === '/' ? 'index' : route.slice(1)) + '.md'

// The page's own social card while it matches the page's title and description
// (scripts/og-images.mjs renders them), else the generic docs card.
function ogImageOf(route: string, title: string, description: string) {
  const path = '/docs' + (route === '/' ? '/' : route)
  const fresh = ogManifest[path] === cardHash({ title, description, section: SECTION.get(route), path })
  return { url: `${ORIGIN}/${fresh ? ogFile(route) : 'og/docs.png'}`, fresh }
}

export default defineConfig({
  title: 'teenybase docs',
  titleTemplate: ':title' + TITLE_SUFFIX,
  description: 'Guides, recipes and reference for teenybase, a backend on Cloudflare Workers and D1 defined in one TypeScript file.',
  lang: 'en',
  base: DOCS_BASE,
  cleanUrls: true,
  // included into getting-started/quickstart-agent.md; not a page of its own
  srcExclude: ['_agent-content.md'],
  head: [
    ['link', { rel: 'icon', href: '/favicon.ico', sizes: '48x48' }],
    ['link', { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' }],
    ['link', { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' }],
    // Inter is self-hosted with the landing page (public/fonts, served at /fonts/); the @font-face is in theme/styles/vars.css
    ['link', { rel: 'preload', href: '/fonts/Inter.woff2', as: 'font', type: 'font/woff2', crossorigin: '' }],
    ['link', { rel: 'describedby', href: '/llms.txt' }],
    ['meta', { property: 'og:site_name', content: 'teenybase' }],
    ['meta', { property: 'og:locale', content: 'en_US' }],
    ['meta', { name: 'twitter:site', content: '@teenybase' }],
  ],

  // Every page's title and description come from pages.mjs (frontmatter wins).
  transformPageData(pageData) {
    if (pageData.isNotFound || pageData.relativePath === '404.md') return
    const route = routeOf(pageData.relativePath)
    const meta = META[route]
    if (!meta) throw new Error(`docs/${pageData.relativePath}: no META entry for '${route}' in docs/.vitepress/pages.mjs`)
    if (meta.description.includes('"')) throw new Error(`pages.mjs '${route}': the description has a double quote, which VitePress does not escape in <meta>`)
    pageData.frontmatter.title ??= meta.title
    pageData.frontmatter.description ??= meta.description
    pageData.title = pageData.frontmatter.title
    pageData.description = pageData.frontmatter.description
  },

  // Canonical URL, Open Graph / Twitter cards, the markdown alternate and
  // TechArticle + BreadcrumbList JSON-LD for each page.
  transformHead({ pageData }) {
    if (pageData.isNotFound || pageData.relativePath === '404.md') return [['meta', { name: 'robots', content: 'noindex' }]]
    const route = routeOf(pageData.relativePath)
    const url = urlOf(route)
    const title = pageData.title
    const description = pageData.description
    const fullTitle = title + TITLE_SUFFIX
    const image = ogImageOf(route, title, description)
    if (!image.fresh) console.warn(`docs${route}: its social card is missing or stale, so og:image is the generic og/docs.png; run \`npm run og\``)
    const imageAlt = `teenybase docs: ${title}`
    const dates = pageDates(join(DOCS_DIR, pageData.relativePath))

    const article = {
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: title,
      description,
      url,
      mainEntityOfPage: url,
      inLanguage: 'en',
      image: image.url,
      ...(dates.published ? { datePublished: dates.published } : {}),
      dateModified: dates.modified,
      author: { '@type': 'Organization', '@id': `${ORIGIN}/#organization`, name: 'teenybase', url: `${ORIGIN}/` },
      publisher: { '@type': 'Organization', '@id': `${ORIGIN}/#organization`, name: 'teenybase', url: `${ORIGIN}/`, logo: { '@type': 'ImageObject', url: `${ORIGIN}/icon.png` } },
      about: { '@type': 'SoftwareApplication', '@id': `${ORIGIN}/#software`, name: 'teenybase' },
      isPartOf: { '@type': 'WebSite', '@id': `${ORIGIN}/#website`, name: 'teenybase', url: `${ORIGIN}/` },
    }
    const crumbs = [
      { name: 'teenybase', item: `${ORIGIN}/` },
      { name: 'Docs', item: urlOf('/') },
      ...(route === '/' ? [] : [{ name: title, item: url }]),
    ]
    const breadcrumbs = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.item })),
    }

    const head: HeadConfig[] = [
      ['link', { rel: 'canonical', href: url }],
      ['link', { rel: 'alternate', type: 'text/markdown', href: mdUrlOf(route), title: 'This page as Markdown' }],
      ['meta', { property: 'og:type', content: 'article' }],
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:title', content: fullTitle }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:image', content: image.url }],
      ['meta', { property: 'og:image:type', content: 'image/png' }],
      ['meta', { property: 'og:image:width', content: String(OG_WIDTH) }],
      ['meta', { property: 'og:image:height', content: String(OG_HEIGHT) }],
      ['meta', { property: 'og:image:alt', content: image.fresh ? imageAlt : 'teenybase documentation' }],
      ['meta', { property: 'article:modified_time', content: dates.modified }],
      ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
      ['meta', { name: 'twitter:title', content: fullTitle }],
      ['meta', { name: 'twitter:description', content: description }],
      ['meta', { name: 'twitter:image', content: image.url }],
      ['meta', { name: 'twitter:image:alt', content: image.fresh ? imageAlt : 'teenybase documentation' }],
      ['script', { type: 'application/ld+json' }, JSON.stringify(article)],
      ['script', { type: 'application/ld+json' }, JSON.stringify(breadcrumbs)],
    ]
    return head
  },

  themeConfig: {
    nav: [],
    sidebar: SIDEBAR,
  },
})
