# teenybase

> teenybase is a teeny tiny Supabase for your own Cloudflare account: an open-source (Apache-2.0) backend framework for Cloudflare Workers and D1. You define tables, fields, auth, access rules and actions in one TypeScript file, `teenybase.ts`, and teenybase turns it into a REST API with OpenAPI docs, generated SQL migrations, auth endpoints and an admin panel.

teenybase is early (v0.1): APIs may change before 1.0. The `teenybase` npm package ships the CLI (run it as `npx teenybase <command>`; after `npm i -g teenybase` the short name `teeny` works too). Never run `npx teeny`: that downloads an unrelated npm package. Coding agents can read the bundled docs and skills offline with `npx teenybase docs` and `npx teenybase skills`.

Every docs page below links to its Markdown version (the page URL with `.md`). All docs in one file: [llms-full.txt](https://teenybase.com/llms-full.txt).

**Get started** (Node.js 22 or newer; no Cloudflare account needed to run locally):

```
npx teenybase create my-app --yes
cd my-app
npx teenybase deploy --local --yes
npx teenybase dev
```

The API runs at `http://localhost:8787/api/v1`, with Swagger UI at `/api/v1/doc/ui` and the admin panel at `/api/v1/pocket/`. To deploy to your own Cloudflare account, run `npx wrangler login`, then `npx teenybase deploy --remote --yes`. With no Cloudflare account, `npx teenybase deploy --temporary --yes` deploys to a temporary Cloudflare account without a login and prints the live URL and a claim link: claim it within 60 minutes to keep it, otherwise Cloudflare deletes it with its data.

**What you get:**

- **One config file:** schema, auth, access rules, actions and extensions live in `teenybase.ts`, with full TypeScript types.
- **Migrations by diffing the config:** `npx teenybase generate` compares your config with the last applied state and writes the SQL migration (`deploy` runs it for you).
- **Access rules compile to SQL:** rules like `auth.uid == owner_id` are parsed and compiled to parameterized SQL `WHERE` clauses. A table with no rules is denied until you add rules or mark it `public: true`.
- **REST API and OpenAPI:** CRUD endpoints for every table (select, list, view, insert, update, edit, delete), an OpenAPI 3.1 spec and Swagger UI.
- **Auth:** email and password with JWTs and refresh tokens, email verification and password reset, OAuth (Google, GitHub, Discord, LinkedIn).
- **File uploads:** file fields stored in Cloudflare R2.
- **Admin panel:** a data browser at `/api/v1/pocket/`, a fork of the PocketBase admin UI.
- **Full-text search:** SQLite FTS5.
- **Your data:** it lives in Cloudflare D1 (SQLite) in your account; `npx teenybase backup` exports schema and data as SQL (remote export is blocked for databases with FTS5 tables, a Cloudflare limitation).
- **Cost:** teenybase is free. You pay Cloudflare directly for Workers, D1 and R2 usage; the Workers free plan is enough to start.

**Limits:** Cloudflare D1 is the only database the CLI and migrations support today. A D1 database is capped at 10 GB (500 MB on the free plan) and has a single primary location. There are no realtime subscriptions: the API is REST only.

**How it compares:**

- **Supabase** is a Postgres platform (hosted or self-hosted) where access control is written as SQL policies and schema usually lives in its dashboard or SQL migrations. teenybase keeps schema, auth and rules in a TypeScript file in your repo and runs on your Cloudflare account. Supabase is the better fit for Postgres features, realtime and a larger ecosystem.
- **Firebase** is a proprietary Google Cloud service with a document database. teenybase is open source and relational (SQLite), and your data can be exported as SQL. Firebase is the better fit for realtime sync and mobile SDKs.
- **PocketBase** also puts schema, auth and rules in one place with an admin UI (teenybase's admin UI is a fork of it). PocketBase is a single Go binary you host yourself, manages schema in its admin UI and has realtime; teenybase is config-as-code in TypeScript on Cloudflare Workers with no server to manage. PocketBase is more mature.

<!--DOCS-->

## Project

- [GitHub](https://github.com/teenybase/teenybase): source code, issues and changelog
- [npm](https://www.npmjs.com/package/teenybase): the `teenybase` package (CLI and library)
- [X](https://x.com/teenybase): announcements
