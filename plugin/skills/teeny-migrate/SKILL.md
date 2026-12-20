---
name: teeny-migrate
description: >-
  Apply Teenybase schema changes and deploy: generate and apply migrations locally, run the dev
  server, deploy to the user's Cloudflare account or a temporary one, upload secrets, read logs,
  and fix the CLI errors these steps print. Use after editing teenybase.ts, before or during a
  deploy, or when npx teenybase deploy, dev or generate fails.
license: Apache-2.0
---

# Teenybase migrations, dev server and deploys

Migrations are generated: `teenybase.ts` is the source of truth, the CLI diffs it against what was last applied and writes the SQL. Never write or edit files in `migrations/` by hand: `deploy` and `generate` reset the folder from the database first (`--clean`, on by default), so hand edits are discarded. Always run the CLI as `npx teenybase` (not `npx teeny`, an unrelated package).

**Renaming keeps data only with `lastName`.** To rename a column, set `lastName: '<old name>'` on the field; for a table, `lastName` and `r2Base: '<old name>'` on the table. Deploy, then remove `lastName`. A renamed column or table without `lastName` is dropped with its data and created again empty.

## Local

```bash
npx teenybase deploy --local --yes   # after every teenybase.ts change: generate + apply to the local DB
npx teenybase dev                    # http://localhost:8787; start once, it reloads after each deploy --local
```

`npx teenybase generate --local` only writes the migration files (to review the SQL). `npx teenybase inspect --validate` checks the config. The dev server log prints `Local config changed (deploy --local), reloading the dev server...` after a deploy; if it doesn't, check that the deploy exited 0 in the same directory, then restart `dev`.

Reset the local database (deletes all local data):

```bash
rm -rf .local-persist migrations
npx teenybase deploy --local --yes
```

## Remote: the user's Cloudflare account

```bash
npx wrangler login                   # one-time, opens a browser; CI: CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID instead (see docs/getting-started.md "Deploying from CI")
npx teenybase deploy --remote --yes  # every deploy: applies new migrations, then deploys the worker
```

The first deploy picks the account (`account_id` in `wrangler.jsonc`, then `CLOUDFLARE_ACCOUNT_ID`, then the login, saved to `wrangler.jsonc`), creates the D1 database (`"database_id": "TEENY_AUTO_CREATE"` is replaced by the real id: commit `wrangler.jsonc`), writes random secrets to `.prod.vars` and uploads them. Don't run `wrangler d1 create` or paste ids. `.prod.vars` is private: never commit or print it.

After editing `.prod.vars`: `npx teenybase secrets --remote --upload` (all of it), or `--upload --only NAME` for one; to set a new value without editing the file: `printf %s "$VALUE" | npx teenybase secrets --remote --set NAME --yes` (also saves it in `.prod.vars`). Don't use `wrangler secret put`: `.prod.vars` then goes stale and the next full upload puts the old value back. Redeploy only the worker: `npx teenybase deploy --remote --no-migrate` (stops if there are unapplied migrations).

## Remote: no Cloudflare account

```bash
npx teenybase deploy --temporary --yes   # prints the live URL, a claim URL and the expiry
```

Give the claim URL to the user privately (anyone with it can take the account) and tell them to open it and sign in or sign up **within 60 minutes of the first `--temporary` run**, or Cloudflare deletes the account, worker and data. Redeploying with `--temporary` inside the hour keeps the same URL and database. After claiming: `npx wrangler login`, then `npx teenybase deploy --remote`. Limits: one D1 database, no R2, workers.dev only. Run every command as the same OS user with the same `HOME`.

## Logs

- `npx wrangler tail` streams live requests with just `wrangler login`.
- `npx teenybase logs --json --since 5m --limit 100` fetches recent logs (needs `CLOUDFLARE_API_TOKEN` with Workers observability read; `wrangler login` is not enough).
- Locally, set `RESPOND_WITH_ERRORS=true` in `.dev.vars` to see error causes in API responses. Never in `.prod.vars`.

## Errors

| Message | Fix |
|---|---|
| `Table "x" has no access rules.` | Add a `rules` extension or `public: true` to that table (`teeny-rules` skill). |
| `Migrations folder has been modified` | Only with `--no-clean`: `migrations/` differs from what was applied. Run without `--no-clean` (the default resets the folder); put schema changes in `teenybase.ts`. |
| `⚠ <table>.<old> is dropped with its data, and <table>.<new> is added with the same type` (a log line, not an error) | Probably a rename without `lastName`: the old column and its data would be dropped. Set `lastName: '<old>'` on the new field and generate again; remove `lastName` after the deploy. Same for tables (`lastName` and `r2Base`). |
| `Hidden field "<table>.<field>" is in fullTextSearch.fields` | A noSelect, password or salt field is in a full-text search index, where a search over the table could match it. Remove it from `fullTextSearch.fields`, or drop `noSelect` if it may be read. |
| `this change rebuilds the table ... is itself referenced by ...` (or `... is that table's INTEGER PRIMARY KEY`) | The change rebuilds the table and other tables reference it with `onDelete`; teenybase keeps their rows, but can't set aside an `onUpdate` column that is referenced in turn or is an INTEGER PRIMARY KEY. Remove that `onUpdate` for one deploy, make the change, then put it back. |
| `this change rebuilds the table ... the referenced column <col> is removed by it` | Other tables still reference that column: move the references in one deploy, remove the column in the next. |
| `... has columns named rowid, oid and _rowid_ ...` | Rename one of those columns first. |
| `CHECK constraint failed: re-key: <table>.<col> still matches a key of <table> ...` | A safety check in a table rebuild stopped the migration before anything was deleted: a referencing value still matched a key (unusual stored values, e.g. BLOB bytes in a TEXT key). Fix those values, or remove the `onDelete` for one deploy, make the change, then put it back. |
| `Field <table>:<col> - Field cannot be dropped - trigger <name> still uses it` (or `an index still uses it`) | Change or remove the trigger or index in the same change as dropping the column. |
| `migrations/ has N migration files committed to git, and the ... database has no migrations applied` | Committing `migrations/` isn't supported yet (the scaffold gitignores it): with an empty database teeny would replace the committed files, so it stops. Restore a `.local-persist/` (or the `database_id`) that has them applied, or move `migrations/` out of the project to rebuild from `teenybase.ts`. Never delete or edit committed migration files to get past it. |
| `Port <n> is in use by the dev server of another project (<app>), so it is not used` | `deploy --local` / `exec --local` saw another project's `teeny dev` on the port and used this project's local database instead. Nothing to fix; set `TEENY_DEV_PORT` to run this project's dev server alongside. |
| `Using the server on port <n>. It doesn't say which project it belongs to ...` (a warning) | A server started with `wrangler dev` directly, or by an older teenybase, is on the port and was used. If it isn't this project's, stop it or set `TEENY_DEV_PORT`. |
| `No local persist config found` | Run `npx teenybase deploy --local` before `npx teenybase dev`. |
| `You are not logged in to Cloudflare` | Ask the user to run `npx wrangler login` (or set `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`), or use `--temporary`. |
| `Your Cloudflare login has N accounts` | Set `account_id` in `wrangler.jsonc` (or `CLOUDFLARE_ACCOUNT_ID`) to one of the listed ids. |
| `--temporary can't be used` | The user is logged in: use `--remote`. |
| `can't be deployed to a temporary Cloudflare account` | Remove the listed bindings (R2, routes, cron triggers) or deploy with `--remote`. |
| Config validation error | Read the field path in the message; `npx teenybase inspect --validate` reproduces it. |

More: `node_modules/teenybase/docs/cli.md` (every command and flag, https://teenybase.com/docs/reference/cli), `docs/troubleshooting.md` (https://teenybase.com/docs/reference/troubleshooting), deploy walkthrough in `docs/getting-started.md`.
