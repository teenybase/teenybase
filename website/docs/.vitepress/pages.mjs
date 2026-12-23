// Every docs page, written once: the sidebar, and each page's search-result
// title and description. Read by config.ts (sidebar, <title>, meta tags, JSON-LD)
// and by scripts/postbuild.mjs (llms.txt, llms-full.txt, the .md copies, the
// sitemap, the OG cards and the checks). Plain JS so the node scripts can import it.
//
// A page with no META entry fails the build: add one when you add a page.
//   title        the <title> (the build appends " | teenybase docs"); keep it under 44 characters
//   description  the meta description: one specific sentence, 155 characters at most, no
//                straight double quotes (VitePress writes it into the HTML unescaped)
// Routes are the VitePress routes without the /docs base ('/' is the docs home).

export const ORIGIN = 'https://teenybase.com'
export const DOCS_BASE = '/docs/'
export const TITLE_SUFFIX = ' | teenybase docs'

export const SIDEBAR = [
  {
    text: 'Getting Started',
    items: [
      { text: 'Introduction', link: '/' },
      { text: 'Quickstart', link: '/getting-started/quickstart' },
      { text: 'Quickstart (agent)', link: '/getting-started/quickstart-agent' },
      { text: 'Add to Existing Project', link: '/getting-started/existing-project' },
    ],
  },
  {
    text: 'Core Guides',
    items: [
      { text: 'Connect Your Frontend', link: '/guides/frontend' },
      { text: 'Google Sign In (Custom)', link: '/guides/google-oauth-custom' },
      { text: 'Google One Tap / SPA', link: '/guides/google-oauth-onetap' },
      { text: 'Row-Level Security (RLS)', link: '/guides/rls' },
      { text: 'Actions', link: '/guides/actions' },
      { text: 'File Uploads', link: '/guides/file-uploads' },
      { text: 'Email Verification & Password Reset', link: '/guides/email-flows' },
    ],
  },
  {
    text: 'Recipes',
    collapsed: true,
    items: [
      { text: 'Full CRUD App', link: '/recipes/full-app' },
      { text: 'Counter / View Tracker', link: '/recipes/counter' },
      { text: 'Multi-Table Blog', link: '/recipes/blog' },
      { text: 'Full-Text Search', link: '/recipes/full-text-search' },
      { text: 'File Upload Gallery', link: '/recipes/file-gallery' },
      { text: 'Soft Delete', link: '/recipes/soft-delete' },
      { text: 'Upsert / Key-Value', link: '/recipes/upsert' },
      { text: 'Key-Value Store', link: '/recipes/key-value-store' },
      { text: 'Aggregation Dashboard', link: '/recipes/aggregation' },
      { text: 'Leaderboard', link: '/recipes/leaderboard' },
      { text: 'Cascading Delete', link: '/recipes/cascading-delete' },
      { text: 'Email Verification Flow', link: '/recipes/email-verification' },
      { text: 'Rate Limiting', link: '/recipes/rate-limiting' },
      { text: 'Scheduled Cleanup', link: '/recipes/scheduled-cleanup' },
    ],
  },
  {
    text: 'Reference',
    items: [
      { text: 'Config Reference', link: '/reference/config-reference' },
      { text: 'API Endpoints', link: '/reference/api-endpoints' },
      { text: 'CLI Reference', link: '/reference/cli' },
      { text: 'Auth Flow Overview', link: '/reference/auth-flows' },
      { text: 'Actions Guide', link: '/reference/actions-guide' },
      { text: 'Integrate into Existing Worker', link: '/reference/integrate-existing-worker' },
      { text: 'Cost Breakdown', link: '/reference/cost-breakdown' },
      { text: 'Troubleshooting', link: '/reference/troubleshooting' },
      { text: 'Security', link: '/reference/security' },
    ],
  },
]

// Pages that are not in the sidebar but are linked from other pages (and
// listed in the sitemap and llms.txt). `section` is their breadcrumb parent.
export const MORE = [
  { text: 'Getting Started (full guide)', link: '/getting-started', section: 'Getting Started' },
  { text: 'Why teenybase', link: '/why-teenybase', section: 'Getting Started' },
  { text: 'Deployment Checklist', link: '/deployment-checklist', section: 'Core Guides' },
  { text: 'Frontend Guide (full)', link: '/frontend-guide', section: 'Core Guides' },
  { text: 'Existing Hono Project', link: '/existing-hono-project', section: 'Core Guides' },
  { text: 'Google Sign In: pick a flow', link: '/google-oauth', section: 'Core Guides' },
  { text: 'OAuth & Google Login', link: '/oauth-guide', section: 'Core Guides' },
  { text: 'Recipes & Patterns (one page)', link: '/guides/recipes', section: 'Recipes' },
  { text: 'Config cheat sheet', link: '/config', section: 'Reference' },
  { text: 'API cheat sheet', link: '/api', section: 'Reference' },
]

export const META = {
  '/': {
    title: 'What is teenybase?',
    description: 'teenybase turns one TypeScript file into a REST API, auth, access rules, migrations and an admin panel on Cloudflare Workers and D1, in your own account.',
  },
  '/getting-started/quickstart': {
    title: 'Quickstart',
    description: 'Create a teenybase project, run it locally with no Cloudflare account, add a table, call the API with curl, then deploy it to your own Cloudflare account.',
  },
  '/getting-started/quickstart-agent': {
    title: 'Agent Quickstart',
    description: 'One page to paste into Claude Code, Cursor or Codex: how to run the teenybase CLI, set up a project, write teenybase.ts, test locally and deploy.',
  },
  '/getting-started/existing-project': {
    title: 'Add teenybase to an Existing Project',
    description: 'Add a teenybase backend to an app you already have: npx teenybase create backend scaffolds a self-contained backend folder you run and deploy on its own.',
  },
  '/getting-started': {
    title: 'Getting Started (full guide)',
    description: 'From an empty folder to a local teenybase API you can call with curl, then a deploy to your Cloudflare account, for a new or an existing project.',
  },
  '/why-teenybase': {
    title: 'Why teenybase',
    description: 'What teenybase replaces, who it is for, when not to use it, and how it compares with Supabase, Firebase and PocketBase.',
  },
  '/guides/frontend': {
    title: 'Connect Your Frontend',
    description: 'A drop-in fetch client for a teenybase API with token refresh, plus copy-paste sign-up, login, protected request and CRUD examples.',
  },
  '/frontend-guide': {
    title: 'Frontend Guide (full)',
    description: 'Call a teenybase REST API from React, Vue, Svelte, plain JS or mobile: base URL, auth flow, CRUD, file uploads, query parameters, errors, CORS and OAuth.',
  },
  '/guides/google-oauth-custom': {
    title: 'Google Sign In (Custom Frontend)',
    description: 'Add a “Continue with Google” button with the OAuth redirect flow: Google Cloud credentials, secrets, authProviders config and the auth cookie.',
  },
  '/guides/google-oauth-onetap': {
    title: 'Google One Tap / SPA',
    description: 'Add Google One Tap or SPA sign-in to teenybase: Google gives the browser a credential and your frontend sends it to teenybase to sign the user in.',
  },
  '/google-oauth': {
    title: 'Google Sign In: Pick a Flow',
    description: 'Compare teenybase\'s two Google sign-in flows, OAuth redirect and One Tap / SPA, then follow the shared Google Cloud, secrets and config setup.',
  },
  '/oauth-guide': {
    title: 'OAuth & Google Login',
    description: 'Configure Google One Tap, the OAuth2 redirect flow (Google, GitHub, Discord, LinkedIn) and bearer token login in teenybase, with cookie-based auth.',
  },
  '/guides/rls': {
    title: 'Row-Level Security (RLS)',
    description: 'teenybase rules are row-level security: expressions like auth.uid == owner_id that compile to SQL WHERE clauses, with patterns for common access cases.',
  },
  '/guides/actions': {
    title: 'Actions',
    description: 'Define server-side actions in teenybase.ts and call them at POST /api/v1/action/{name}: counters, transactions, aggregations, in SQL or steps mode.',
  },
  '/guides/file-uploads': {
    title: 'File Uploads',
    description: 'Store images, PDFs and other files in Cloudflare R2 from teenybase records: the file field, the R2 binding, and uploads from the browser and curl.',
  },
  '/guides/email-flows': {
    title: 'Email Verification & Password Reset',
    description: 'Set up outgoing email for teenybase auth and test password reset and email verification end to end, locally with mock email and after deploy.',
  },
  '/deployment-checklist': {
    title: 'Deployment Checklist',
    description: 'The steps from a working local teenybase app to production on your Cloudflare account: wrangler login, secrets, first deploy, appUrl, pre-launch checks.',
  },
  '/existing-hono-project': {
    title: 'Add teenybase to a Hono + Workers Project',
    description: 'Integrate teenybase into an existing Hono app on Cloudflare Workers by hand: install, D1 binding, config, path alias and the worker entry point.',
  },
  '/recipes/full-app': {
    title: 'Recipe: Full CRUD App with Auth',
    description: 'A complete teenybase.ts and SSR worker: sign-up and login, public and private items, full-text search, file uploads, actions, email and OAuth.',
  },
  '/recipes/counter': {
    title: 'Recipe: Counter / View Tracker',
    description: 'Count page views or clicks in teenybase: mark the counter field noUpdate so CRUD cannot change it, and increment it through an action.',
  },
  '/recipes/blog': {
    title: 'Recipe: Multi-Table Blog',
    description: 'A teenybase blog schema with posts, comments and tags: relations, indexes, cascading deletes, and rules that show published posts and keep drafts private.',
  },
  '/recipes/full-text-search': {
    title: 'Recipe: Full-Text Search',
    description: 'Add full-text search to a teenybase table with SQLite FTS5: configure the indexed fields, then query with the @@ operator.',
  },
  '/recipes/file-gallery': {
    title: 'Recipe: File Upload Gallery',
    description: 'An image gallery on teenybase: upload images with metadata to R2, serve them back, and delete the files when the record is deleted.',
  },
  '/recipes/soft-delete': {
    title: 'Recipe: Soft Delete',
    description: 'Mark teenybase records as deleted instead of removing them, for audit trails, undo or retention, and hide them from normal reads with rules.',
  },
  '/recipes/upsert': {
    title: 'Recipe: User Preferences (Upsert)',
    description: 'Store per-user settings in teenybase with upsert: the edit/:id endpoint with or: \'INSERT\' creates the row if it is missing and updates it if it exists.',
  },
  '/recipes/key-value-store': {
    title: 'Recipe: Key-Value Store',
    description: 'A settings or feature-flag table in teenybase with manual IDs, where the key is the record id.',
  },
  '/recipes/aggregation': {
    title: 'Recipe: Aggregation Dashboard',
    description: 'Run aggregate SQL in teenybase actions, such as monthly signups, daily counts and totals, which the CRUD endpoints cannot do.',
  },
  '/recipes/leaderboard': {
    title: 'Recipe: Leaderboard with Ranking',
    description: 'Top N users by score with rank numbers in teenybase, using a ROW_NUMBER() window function in a raw SQL action.',
  },
  '/recipes/cascading-delete': {
    title: 'Recipe: Cascading Delete',
    description: 'Delete a user and their posts, comments and files in teenybase with onDelete: \'CASCADE\' foreign keys.',
  },
  '/recipes/email-verification': {
    title: 'Recipe: Email Verification Flow',
    description: 'Sign up, verify the email address and log in with teenybase\'s built-in auth extension and an email provider.',
  },
  '/recipes/rate-limiting': {
    title: 'Recipe: Rate Limiting (Manual)',
    description: 'teenybase has no built-in rate limiting yet. This workaround splits a public endpoint into a check action and a work action.',
  },
  '/recipes/scheduled-cleanup': {
    title: 'Recipe: Scheduled Cleanup',
    description: 'Delete expired teenybase records on a schedule by calling an action from an external cron: GitHub Actions, cron-job.org or a Workers Cron Trigger.',
  },
  '/guides/recipes': {
    title: 'Recipes & Patterns',
    description: 'Copy-paste teenybase configs and API calls for common patterns: counters, soft delete, RBAC, blogs, uploads, upsert, search, leaderboards and more.',
  },
  '/reference/config-reference': {
    title: 'Configuration Reference',
    description: 'Every option in teenybase.ts: DatabaseSettings, tables, field types, the auth and rules extensions, scaffolds, indexes, triggers, email and actions.',
  },
  '/config': {
    title: 'Config Cheat Sheet',
    description: 'A one-page summary of teenybase.ts: top-level settings, tables, fields, the auth and rules extensions, auth providers, email and actions.',
  },
  '/reference/api-endpoints': {
    title: 'API Endpoints',
    description: 'Every teenybase REST endpoint under /api/v1: database-level routes, table CRUD (select, list, view, insert, update, edit, delete) and auth routes.',
  },
  '/api': {
    title: 'API Cheat Sheet',
    description: 'teenybase API requests on one page: CRUD, sign-up, login, refresh, password reset, email verification, OAuth, files and actions, with curl examples.',
  },
  '/reference/cli': {
    title: 'CLI Reference',
    description: 'Every teenybase CLI command and flag: create, init, generate, deploy (local, remote, temporary), dev, exec, backup, secrets, logs, docs and skills.',
  },
  '/reference/auth-flows': {
    title: 'Auth Flow Overview',
    description: 'Which teenybase auth flow to use: email and password, OAuth redirect, Google One Tap or login-token, and cookie auth versus bearer tokens.',
  },
  '/reference/actions-guide': {
    title: 'Actions Reference',
    description: 'Full reference for teenybase actions: SQL mode, steps mode, typed parameters, access control, sensitive field filtering and the action API.',
  },
  '/reference/integrate-existing-worker': {
    title: 'Integrate into an Existing Worker',
    description: 'Mount teenybase inside an existing Cloudflare Worker (usually a Hono app): init, wiring, D1 and R2 bindings, sub-path mounting and deploy.',
  },
  '/reference/cost-breakdown': {
    title: 'Cost Breakdown',
    description: 'What a teenybase app costs on your Cloudflare bill, with the math for three sizes: the free plan, about 1,000 daily users and about 10,000.',
  },
  '/reference/troubleshooting': {
    title: 'Troubleshooting',
    description: 'Fixes for common teenybase errors: connection, email verification, deploy failures, local development, versions, config, CRUD and rule errors.',
  },
  '/reference/security': {
    title: 'Security Policy',
    description: 'How to report a teenybase vulnerability, which versions get fixes, how auth and rules are designed, the known limitations, and deployment best practices.',
  },
}

// Route -> { text, section } for every page, sidebar first.
export function allPages() {
  const out = []
  for (const g of SIDEBAR) for (const i of g.items) out.push({ text: i.text, link: i.link, section: g.text })
  for (const m of MORE) out.push(m)
  return out
}
