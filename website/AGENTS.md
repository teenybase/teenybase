# teenybase.com

The site's code: the landing page and the docs site, built from this repo's `docs/`. Not part of the npm package (`files` in the root `package.json` leaves it out).

## Project structure

- `landing/` — the landing page (static HTML, no framework), built by `landing/build.mjs` into `dist/index.html` + `dist/assets/`:
  - `page.html` (the page, with `<!--SLOT-->`s), `content.mjs` (headlines, prompts, Fig 3 SQL, app gallery, FAQ + JSON-LD), `site.js` (tabs, copy, contents column, hero mounting), `switcher.js` (the design switcher), `serve.mjs` (static server for `dist/`).
  - `heroes/` — the Fig 1 variants (B1–B5), written by `import-heroes.mjs` from the anatomy-kit sketches (`<variant>/page.html`, kept outside this repo): each variant's CSS scoped under `.hv-<id>`, its script as `mount(root)`, and its orange accent rewritten to `var(--accent)`. Re-run `npm run import-heroes -- <path to site-sketches>` after a variant is rebuilt; never hand-edit `heroes/`.
- `public/` — copied into `dist/` as is: fonts (Inter + Newsreader Italic subsets, OFL), `media/` (README images and real captures; `quickstart.mp4` is the H.264 version of `quickstart.gif` the page plays), `og/` (social cards, generated: see below), favicons, robots.txt, `_headers` (cache, content-type and X-Robots-Tag rules for the static assets; Cloudflare reads it, it is not served).
- `scripts/` — `sync-docs.mjs` (below); `og-images.mjs` (social cards); `postbuild.mjs` (llms.txt, llms-full.txt, the docs pages as `.md`, sitemap.xml); `check-dist.mjs` (checks dist/ the way a crawler sees it); `og-card.mjs`, `lastmod.mjs` (shared helpers); `llms-intro.md` (the hand-written top of llms.txt).
- `docs/` — VitePress documentation site, built to `dist/docs` (served at `/docs/`).
- `docs/.vitepress/theme/` — Custom gitbook-style theme (not the default VitePress theme).
- `worker/index.ts` — the Worker in front of the static assets (redirects, `/api/v1/*` proxy for the admin demo). Config: `wrangler.jsonc` (`not_found_handling: "404-page"` serves `dist/404.html` or `dist/docs/404.html`). The Worker runs only for paths with no asset; assets never reach it.

## Search, social previews and agents

- **Every docs page needs an entry in `docs/.vitepress/pages.mjs`** (`META`: title ≤ 44 characters, description ≤ 155, no straight double quotes): the build fails without one. The sidebar lives there too (`SIDEBAR`; `MORE` lists linked pages that are not in the sidebar). `config.ts` turns them into `<title>`, meta description, canonical, Open Graph/Twitter tags, the markdown alternate and TechArticle + BreadcrumbList JSON-LD.
- The landing page's title, description and JSON-LD are in `landing/content.mjs` (`SEO`, `SOFTWARE_LD`, `WEBSITE_LD`, `ORG_LD`, FAQ). Its canonical is `https://teenybase.com/`, so `?design=1&…` URLs are not duplicates.
- **Social cards** (1200×630 PNG, `public/og/`) are rendered locally with Chromium by `npm run og` and committed; it re-renders only cards whose title/description changed (`public/og/manifest.json`). A page whose card is stale falls back to `og/docs.png` and the build warns. Run `npm run og` after changing a page title or description, the default headline or the lede.
- `npm run build` ends with `postbuild.mjs` (writes `dist/llms.txt` from `scripts/llms-intro.md` + `pages.mjs`, `dist/llms-full.txt`, `dist/docs/<page>.md` for every page, `dist/sitemap.xml` with lastmod from git) and `check-dist.mjs` (title/description/canonical/OG/one h1 on every page, unique titles and descriptions, OG images exist and are 1200×630 < 300 KB, every internal link and anchor resolves, JSON-LD parses, sitemap = pages). `npm run check:site` prints the per-page table. Don't hand-edit llms.txt or sitemap.xml: they are generated.

## Running locally

```bash
npm run dev           # builds the page with the design switcher always shown, serves dist/ on 0.0.0.0:5541, rebuilds on change
npm run build         # landing (switcher on ?design=1) + docs into dist/
npm run build:final   # landing with only the chosen design (the defaults in landing/build.mjs) + docs
npm run preview       # serve dist/ on 0.0.0.0:5542
npm run docs:dev      # VitePress dev server for the docs alone
```

The design switcher's choices are URL parameters: `?design=1&hero=b2&accent=blue&layout=toc&h=1&mode=mono` (`mode` is B5's mono/colour; `layout` is one of `toc`, `nav`, `split`, `rail`, `bands`, `cards`). `node landing/build.mjs --final --hero=b2 --accent=orange …` bakes one combination in.

Deploy after a release, so the docs match the published version. The deploy scripts (`cf-deploy`, `cf-deploy-main`) ship `npm run build`, the switcher build: visitors see the defaults from `landing/build.mjs` and `?design=1` opens the switcher on the live site. Once a design is chosen, set the defaults and point both scripts at `build:final`.

## Syncing docs

Most reference and guide pages are copies of the package docs in the repo's `docs/` (the source of truth), produced by `scripts/sync-docs.mjs`, which `npm run build`, `dev` and `docs:dev` run first. The copies are gitignored (`website/.gitignore` lists them): a docs change reaches the site at its next build. The script copies each mapped file to its site path (mapping is the `MAP` table at the top of the script, e.g. `cli.md` -> `docs/reference/cli.md`, `recipe-full-app.md` -> `docs/recipes/full-app.md`), rewrites links between package docs into site routes (`cli.md#logs-name` -> `/reference/cli#logs-name`), turns links to other repo files (`../README.md`, `../SECURITY.md`, unmapped docs) into `https://github.com/teenybase/teenybase/blob/main/...` URLs, inserts the page's "Using a coding agent?" prompt, and escapes prose `{{ }}` for Vue. Synced pages start with a `Synced from` comment: never hand-edit them; fix the package doc. Every other page under `website/docs/` is site-only and edited by hand. A new synced page needs a `MAP` entry and a line in `.gitignore`.

```bash
npm run sync-docs                                  # from ../docs
node scripts/sync-docs.mjs /path/to/teenybase/docs # from another checkout, e.g. a release tag
```

After syncing, run `npx vitepress build docs` (it fails on dead links).

## Documentation writing rules

All docs in `docs/` must follow these rules:

1. **Lead with the answer, not the reasoning.** Put the takeaway first, details after.
2. **Tables over paragraphs for numbers.** Any comparison or data with 3+ rows goes in a table.
3. **One concept per section.** Short headers, no walls of text.
4. **Copy-pasteable where possible.** Commands in code blocks, exact numbers, no vague "it depends."
5. **No marketing language.** State facts, let the numbers sell. No "blazing fast" or "revolutionary." If something is cheaper, show the number.
6. **Acknowledge trade-offs.** Where competitors win, say so in one sentence — builds credibility.
7. **Use "you" not "users" or "developers."** Direct address.
8. **Keep sections scannable.** Reader should get the gist from headers + bold text without reading full paragraphs.
9. **Link back to relevant docs** (quickstart, config, etc.) rather than re-explaining.
10. **Maturity disclaimer** where relevant: "Early (v0.1): APIs may change before 1.0." Honest about maturity without being apologetic.

### Additional conventions

- Every guide page (except reference pages and the introduction) should have a "Using a coding agent?" prompt right after the intro paragraph: `<AgentPrompt prompt="..." />` (use `&#10;` for line breaks inside the attribute). For synced pages it lives in the `agentPrompt` field of the script's `MAP`.
- Write commands as `npx teenybase <command>` (or `teeny <command>`, noting it needs `npm i -g teenybase`). Never write `npx teeny`: it downloads an unrelated npm package named `teeny`.
- The local workflow is `npx teenybase deploy --local --yes` (generates and applies migrations) then `npx teenybase dev`.
- Deploying goes to the user's own Cloudflare account: `npx wrangler login`, then `npx teenybase deploy --remote --yes`. There is no hosted teenybase service: no `register`/`login` flows, no hosted URLs, no teenybase pricing.
- For production URLs, point to the URL `deploy --remote` prints (saved as `apiRoute` in `infra.jsonc`); never use placeholder hosted URLs.
- Sign-up and password-reset examples must include `passwordConfirm` (the default scaffold requires it).
- Cost claims are about the user's Cloudflare bill and must be defensible; link to `/reference/cost-breakdown` for the numbers. Don't make teenybase price claims.
- The authoritative source for teenybase behavior is the source code in the repo's `src/` (CLI in `src/node/`). Cross-check docs against it before publishing.
- All "common gotchas" sections use that exact heading, not "mistakes people make" or similar.

### Theme notes

- The docs use a custom gitbook-style theme, not VitePress's default theme.
- Theme components are in `docs/.vitepress/theme/components/`.
- CSS variables use `--gb-*` prefix (not `--vp-c-*`).
- The header logo links to `/` (landing page) via `window.location.href` to bypass VitePress router.
- Sidebar, PageNav, and SearchModal all use `withBase()` for link resolution.

## Live demo (`demo/`)

`demo/` is a small teenybase app (users + posts, made-up data) behind the landing page's "Live admin demo" card. It is deployed as the Worker `teenybase-demo` on `demo.teenybase.work` (the Cloudflare account with the teenybase.work zone), and `worker/index.ts` proxies `teenybase.com/api/v1/*` to it so the admin panel opens on the site's origin.

- Read-only for visitors: `users` has no `createRule` (no sign-up) and `posts` only allows reading published posts. The landing script signs in as the read-only Pocket UI `viewer` (`POCKET_UI_VIEWER_PASSWORD`); the editor password and `ADMIN_SERVICE_TOKEN` stay secret in `.prod.vars`.
- Deploy: `cd demo && npx teenybase deploy --remote --yes` (with `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` set).
- Seed or reseed: `node scripts/seed.mjs --remote` (users with random passwords, sample posts). Only made-up data: never real addresses.
