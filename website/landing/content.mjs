// The words and data the landing page is built from. build.mjs turns them into
// HTML (and the FAQ into JSON-LD as well), so each fact is written once.

export const HEADLINES = {
  1: "One file in. A backend on <em>your</em> Cloudflare.",
  2: "A <em>tiny</em> backend for your next app.",
  3: "Describe your tables. Get a <em>backend</em>.",
}
// The headline the page ships with (the design switcher's default, and the one
// on the home social card, scripts/og-card.mjs).
export const DEFAULT_HEADLINE = "1"

// The paragraph under the headline (also on the home social card).
export const LEDE_TEXT = "teenybase turns one TypeScript file into a REST API with auth, access rules, migrations, OpenAPI docs and an admin panel, deployed to your own Cloudflare account. Open source, Apache-2.0."

// The quick-start recording on the page (public/media/quickstart.mp4, poster quickstart.png).
export const QUICKSTART_ALT = "A terminal recording of the quick start: npx teenybase create my-app --yes scaffolds the project, npx teenybase deploy --local --yes applies the migration and npx teenybase dev starts the server. Then curl signs up a user, lists users with the returned token (one row) and lists them without a token (no rows)."

// What search results and link previews show for the landing page.
// title <= 60 characters, description <= 155 (the build checks both).
export const SEO = {
  title: "teenybase: a teeny tiny Supabase for your Cloudflare account",
  description: "Open-source backend framework for Cloudflare Workers and D1: schema, auth and access rules in one TypeScript file become a REST API and an admin panel.",
  ogDescription: "Schema, auth, access rules, REST API and admin panel in one TypeScript file. Deploys to your own Cloudflare account (Workers + D1). Apache-2.0.",
  ogImageAlt: "teenybase: One file in. A backend on your Cloudflare. One TypeScript file becomes a REST API with auth, access rules, migrations, OpenAPI docs and an admin panel.",
}

// The ways to start, shown as tabs in Quick start (and, in the "split"
// layout, in the card beside the headline). \`cmd\` is copied as is; \`shell\`
// marks a terminal command (shown after a "$ " prompt).
export const TRY = [
  {
    id: "local",
    label: "local",
    shell: true,
    cmd: "npx teenybase create my-app --yes",
    hint: "Then <code>cd my-app</code>, <code>npx teenybase deploy --local --yes</code> and <code>npx teenybase dev</code>. Runs on your machine, no account.",
  },
  {
    id: "cloudflare",
    label: "your cloudflare",
    shell: true,
    cmd: "npx wrangler login && npx teenybase deploy --remote --yes",
    hint: "In your project. Creates the D1 database, uploads secrets and deploys the Worker to your account.",
  },
  {
    id: "temporary",
    label: "no account",
    isNew: true,
    shell: true,
    cmd: "npx teenybase deploy --temporary --yes",
    hint: "In your project. Deploys to a temporary Cloudflare account and prints a claim link: claim it within 60 minutes or it is deleted.",
  },
  {
    id: "prompt",
    label: "prompt",
    cmd: "Use the teenybase CLI (run `npx teenybase docs`) to add a backend to this project.",
    hint: "Paste into Claude Code, Codex, Cursor or any coding agent.",
  },
]

// Short prompts for the hero's prompt picker (the "cta=prompts" design option). They point the agent
// at `npx teenybase docs`; the step-by-step versions in "Copy a prompt for your AI" were run end to end.
export const HERO_PROMPTS = [
  { id: "notes", label: "Notes app", text: "Use teenybase (run `npx teenybase docs` first) to build the backend for a notes app in this folder: people sign up with email and password, write notes, and only see their own. Run it locally and show me it working." },
  { id: "dashboard", label: "Dashboard", text: "Use teenybase (run `npx teenybase docs` first) to add a backend to my dashboard: a posts table where anyone can read published posts and only the author can edit or delete theirs. Run it locally and show me it working." },
  { id: "memory", label: "Agent memory", text: "Use teenybase (run `npx teenybase docs` first) to give my AI agents a memory store: each agent signs up, saves key/value memories, and can only read its own. Run it locally and show me it working." },
]

// Each prompt was run step by step against the packed CLI (scaffold, edit
// teenybase.ts, deploy --local, dev, curl) before it went on the page; the
// captures in public/media/apps/ come from those runs.
export const PROMPTS = [
  {
    id: "notes",
    label: "Notes app with login",
    text: `Set up the backend for a notes app with teenybase, in this folder.

1. Run \`npx teenybase create notes-app --yes\`, then \`cd notes-app\`.
2. Run \`npx teenybase docs\` and read config-reference.md (the rules section) and recipe-full-app.md in the folder it prints.
3. Edit teenybase.ts: keep the users table (email and password sign-up) and add a notes table with owner_id (a relation to users.id), title, content and is_public. Rules: anyone can list and view public notes; a signed-in user can create notes owned by themselves and list, view, update and delete only their own.
4. Run \`npx teenybase deploy --local --yes\`, then start \`npx teenybase dev\` in the background.
5. Check it with curl against http://localhost:8787/api/v1: sign up a user (include passwordConfirm), create one private and one public note with the token, then list notes with and without the token. Show me the results and the Swagger UI and admin panel URLs.`,
  },
  {
    id: "posts",
    label: "Dashboard: posts, public read",
    text: `Add a backend for a small publishing dashboard with teenybase, in this folder.

1. Run \`npx teenybase create dashboard-api --yes\`, then \`cd dashboard-api\`.
2. Run \`npx teenybase docs\` and read config-reference.md (the rules section) in the folder it prints.
3. Edit teenybase.ts: keep the users table and add a posts table with author_id (a relation to users.id), title, body, status ('draft' or 'published', default 'draft') and published_at. Rules: anyone, signed in or not, can list and view published posts; authors also see their own drafts; only the author can create, update and delete their posts.
4. Run \`npx teenybase deploy --local --yes\`, then start \`npx teenybase dev\` in the background.
5. Check it with curl against http://localhost:8787/api/v1: sign up an author (include passwordConfirm), create a published post and a draft, then list posts without a token (only the published one), with the author's token (both) and as a second user (only the published one). Show me the results and the Swagger UI URL.`,
  },
  {
    id: "memory",
    label: "Agent memory store",
    text: `Build a memory store for my AI agents with teenybase, in this folder.

1. Run \`npx teenybase create agent-memory --yes\`, then \`cd agent-memory\`.
2. Run \`npx teenybase docs\` and read config-reference.md (rules, indexes and the json field type) in the folder it prints.
3. Edit teenybase.ts: use the users table for agents (each agent signs up with its own email and password and gets a token). Add a memories table with agent_id (a relation to users.id), key, value (json) and tags, and a unique index on (agent_id, key). Rules: an agent can list, view, create, update and delete only its own memories.
4. Run \`npx teenybase deploy --local --yes\`, then start \`npx teenybase dev\` in the background.
5. Check it with curl against http://localhost:8787/api/v1: sign up two agents, write a memory as each, and show that each agent's list returns only its own rows and that one agent gets a 404 reading the other's memory by id. Show me the results and the Swagger UI URL.`,
  },
]

// Fig 3: real compiler output (see the sidenote under it on the page).
// Captured with a local script: queryToSqlQuery →
// literalToQuery → logSQLQuery, as in test/utils/jsepToSql.test.ts.
export const RULES = [
  {
    where: "teenybase.ts · users table (the with-auth template)",
    rule: "listRule: 'auth.uid == id'",
    signedIn: { q: "({:fdxu9ko6l} IS ([users].[id]))", p: '{"fdxu9ko6l": "u_7Hq2xK"}' },
    anonymous: "(NULL IS ([users].[id]))",
    note: "Signed out, <code>auth.uid</code> is NULL and no row's id is NULL, so the list is empty: the last line of the quick-start run above.",
  },
  {
    where: "teenybase.ts · notes table (prompt 1)",
    rule: "listRule: 'is_public == true | auth.uid == owner_id'",
    signedIn: { q: "((([notes].[is_public]) IS 1) OR ({:fsah7kb48} IS ([notes].[owner_id])))", p: '{"fsah7kb48": "u_7Hq2xK"}' },
    anonymous: "((([notes].[is_public]) IS 1) OR (NULL IS ([notes].[owner_id])))",
    note: "Signed out, only public notes match.",
  },
]

// Real apps. Every picture is a capture from a real local run (see build.mjs).
export const APPS = [
  {
    wide: true,
    tint: "var(--accent)",
    href: "/api/v1/pocket/#/tables?collection=posts",
    demo: true,
    img: "/media/apps/live-demo.png", w: 1400, h: 640,
    alt: "The live demo's admin panel: a posts table with five sample posts (One file, a whole backend; Rules are SQL, not middleware; Drafts stay private; Notes for the next release; Running locally first), and users and posts in the sidebar.",
    title: "Live admin panel demo",
    text: "A demo backend on Cloudflare Workers and D1 with the admin panel at <code>/api/v1/pocket/</code>. Opens with a read-only viewer login.",
    small: "The admin panel is a fork of the PocketBase admin UI.",
  },
  {
    tint: "#64748b",
    href: "/docs/getting-started/quickstart",
    img: "/media/apps/template-swagger.png", w: 1200, h: 500,
    alt: "Swagger UI for a new project: the users table auth routes, from refresh-token and sign-up to password reset and email verification.",
    title: "The with-auth template",
    text: "<code>npx teenybase create my-app --yes</code>: a users table with sign-up, login and rules, ready to deploy.",
    small: "Captured from a fresh project on the current CLI.",
  },
  {
    tint: "#0f9d76",
    href: "#prompt",
    prompt: "notes",
    img: "/media/apps/notes.png", w: 1400, h: 640,
    alt: "The admin panel showing a notes table with six notes from three users.",
    title: "Notes app with login",
    text: "Public notes for everyone, private ones for their owner. Built by following prompt 1.",
    small: "users + notes · 2 migrations · rules checked with curl",
  },
  {
    tint: "#8a3ffc",
    href: "#prompt",
    prompt: "posts",
    img: "/media/apps/posts.png", w: 1400, h: 640,
    alt: "The admin panel showing a posts table with a published post and a draft.",
    title: "Publishing dashboard",
    text: "Published posts are public; drafts are visible only to their author. Built by following prompt 2.",
    small: "users + posts · anonymous list returns the published post only",
  },
  {
    tint: "#d9534f",
    href: "#prompt",
    prompt: "memory",
    img: "/media/apps/memories.png", w: 1400, h: 640,
    alt: "The admin panel showing a memories table with one row per agent.",
    title: "Agent memory store",
    text: "Each agent signs in with its own token and reads and writes only its own rows. Built by following prompt 3.",
    small: "users + memories · unique (agent_id, key) · cross-agent read is a 404",
  },
]

// From the site-copy lane's approved FAQ. "Realtime" is written as "live
// subscriptions" here so the page never reads as a realtime claim.
export const FAQ = [
  ["What is teenybase?", "Teenybase is an open-source (Apache-2.0) backend framework for Cloudflare Workers and D1: a teeny tiny Supabase for your own Cloudflare account. You define tables, auth, access rules and actions in one TypeScript file (teenybase.ts); teenybase turns it into a REST API with OpenAPI docs, generated SQL migrations, auth endpoints and an admin panel."],
  ["How do I try it?", "Run npx teenybase create my-app --yes, then cd my-app, npx teenybase deploy --local --yes and npx teenybase dev. The API runs at http://localhost:8787/api/v1 with no account. To deploy to your own Cloudflare account, run npx wrangler login, then npx teenybase deploy --remote --yes. New: npx teenybase deploy --temporary --yes deploys to a temporary Cloudflare account without a login and prints a claim link; claim it within 60 minutes or it is deleted."],
  ["Where does my data live?", "In a Cloudflare D1 database (SQLite) in your own Cloudflare account. npx teenybase backup exports the schema and data as standard SQL (remote export is blocked for databases with FTS5 tables, a Cloudflare limitation)."],
  ["How much does teenybase cost?", "Teenybase is free and open source. It runs on your Cloudflare account, so you pay Cloudflare directly for Workers, D1 and R2 usage; the Workers free plan is enough to start."],
  ["Is teenybase good for AI coding agents?", "Your whole backend is one typed TypeScript file that an agent can read and change, and the CLI ships its docs and skills (npx teenybase docs, npx teenybase skills) so the agent can look up auth, OAuth, uploads and rules itself."],
  ["How does teenybase compare to Supabase?", "Supabase is a Postgres platform (hosted or self-hosted); access control is written as SQL policies, and schema is usually managed in its dashboard or SQL migrations. Teenybase keeps schema, auth and rules in a TypeScript file in your repo and runs on your Cloudflare account. Supabase is the better fit for Postgres features, live subscriptions and a larger ecosystem."],
  ["How does teenybase compare to Firebase?", "Firebase is a proprietary Google Cloud service with a document database. Teenybase is open source and relational (SQLite), and your data can be exported as SQL. Firebase is the better fit for live sync and mobile SDKs."],
  ["How does teenybase compare to PocketBase?", "Both put schema, auth and rules in one place and have an admin UI (teenybase's is a fork of PocketBase's). PocketBase is a single Go binary you host yourself, manages schema in its admin UI and has live subscriptions. Teenybase is config-as-code in TypeScript and runs on Cloudflare Workers with no server to manage. PocketBase is more mature."],
  ["What are the limits?", "Teenybase runs on Cloudflare Workers and D1 only today. A D1 database is capped at 10 GB (500 MB on the free plan) and has a single primary location. There are no live subscriptions: the API is REST only. Teenybase is early (v0.1), and APIs may change before 1.0."],
]

const SITE = "https://teenybase.com/"
export const SOFTWARE_LD = {
  "@context": "https://schema.org",
  // SoftwareSourceCode too, for codeRepository / programmingLanguage / runtimePlatform.
  "@type": ["SoftwareApplication", "SoftwareSourceCode"],
  "@id": `${SITE}#software`,
  name: "teenybase",
  description: "Teenybase is an open-source (Apache-2.0) backend framework for Cloudflare Workers and D1. Schema, auth, access rules, REST API, OpenAPI docs and an admin panel, defined in one TypeScript file and deployed to your own Cloudflare account.",
  url: SITE,
  image: `${SITE}og/home.png`,
  applicationCategory: "DeveloperApplication",
  applicationSubCategory: "Backend framework",
  operatingSystem: "Cloudflare Workers",
  softwareRequirements: "Node.js 22 or newer (for the CLI)",
  programmingLanguage: "TypeScript",
  runtimePlatform: "Cloudflare Workers",
  license: "https://www.apache.org/licenses/LICENSE-2.0",
  isAccessibleForFree: true,
  codeRepository: "https://github.com/teenybase/teenybase",
  downloadUrl: "https://www.npmjs.com/package/teenybase",
  softwareHelp: { "@type": "CreativeWork", url: `${SITE}docs/` },
  publisher: { "@id": `${SITE}#organization` },
  sameAs: ["https://github.com/teenybase/teenybase", "https://www.npmjs.com/package/teenybase", "https://x.com/teenybase"],
  featureList: [
    "One TypeScript config file (teenybase.ts) for schema, auth, access rules and actions",
    "REST API with an OpenAPI 3.1 spec and Swagger UI",
    "SQL migrations generated by diffing the config",
    "Access rules compiled to parameterized SQL",
    "Email/password and OAuth auth with JWT and refresh tokens",
    "File uploads to Cloudflare R2",
    "Admin panel (a fork of the PocketBase admin UI)",
    "Runs on your own Cloudflare account: Workers + D1 (SQLite)",
    "Local development with wrangler, no Cloudflare account needed",
    "CLI with built-in docs and skills for coding agents",
  ],
}

// Google reads the site name in search results from WebSite.name.
export const WEBSITE_LD = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${SITE}#website`,
  name: "teenybase",
  alternateName: "Teenybase",
  url: SITE,
  inLanguage: "en",
  publisher: { "@id": `${SITE}#organization` },
}

export const ORG_LD = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": `${SITE}#organization`,
  name: "teenybase",
  url: SITE,
  logo: `${SITE}icon.png`,
  sameAs: ["https://github.com/teenybase/teenybase", "https://x.com/teenybase", "https://www.npmjs.com/package/teenybase"],
}
