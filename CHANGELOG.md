# Changelog

All notable changes to the `teenybase` npm package. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [semver](https://semver.org/) with the usual 0.x caveat that minor versions may break the API.

## 0.1.10 - 2026-12-24

### Security

- An uploaded HTML, SVG or XML file opened from `/api/v1/files/…` ran as a page of the app: a script in it could call the API as whoever opened the link, including someone signed in to the admin panel. Anyone allowed to upload a file (an avatar, for example) could make such a link. These files are now served sandboxed, so they display but run nothing, and every download is sent with `X-Content-Type-Options: nosniff`. Images, video, audio, PDF and text aren't sandboxed.

### Breaking

- Every file download (`/api/v1/files/…`) is sent with `X-Content-Type-Options: nosniff`, and a file whose type can hold script (HTML, SVG, XML, or any type not known to be inert) also with `Content-Security-Policy: sandbox`: it still displays, but nothing in it runs. An app that served uploaded HTML pages and relied on their scripts stops working, on purpose. A list of types (`image/png, text/html`) is always sandboxed, as browsers use the last one. Images (except SVG), video, audio, fonts, PDF, plain text, CSV, JSON and zip aren't sandboxed; files uploaded without a type are stored as `application/octet-stream` and download. Because of `nosniff`, a file stored with the wrong type stops working where browsers used to guess: an image stored as `text/plain` or JSON no longer shows in an `<img>` on another site, and a script stored without a type no longer loads from `<script src>`.

### Changed

- Equal values in a statement are bound once (`?1`, `?2`, ...). D1 takes at most 100 bound values, and a rule that names the same value many times used one for each.

### Fixed

- A request or rule that names more than 100 values, of which at most 100 are different, runs. Before, it failed with a 400 (D1 takes at most 100 bound values per statement).

## 0.1.9 - 2026-12-23

### Breaking

- A form field whose name starts with `@filePayload` in any letter case but isn't exactly `@filePayload` (`@filepayload[file]`, `@filePayload0`, `@filePayloads`) is a 400 that says how to send files. Before, the record was saved without its file, with a 200 (0.1.8 caught only `@filePayload[`).

### Added

- Docs and skills: a table can list several `rules` extensions, and their rules are AND-ed: a second entry adds a restriction without editing the table's rules ([Several rules extensions](docs/config-reference.md#several-rules-extensions)). This already worked; it is now documented and tested. Joining rule strings by hand is listed as a mistake: a `|` or a `null` rule changes what the joined rule means.

### Fixed

- A migration that fails after switching CHECK constraints off with any spelling of `PRAGMA ignore_check_constraints` (`=1`, `=true`, `(1)`, …) switches them back on. 0.1.8 did this only for `=ON`.

## 0.1.8 - 2026-12-20

### Breaking

- A form request (multipart or urlencoded) with a field like `@filePayload[file]` is a 400 that says how to send files. Before, the field was ignored and the record was saved without its file, with a 200. `docs/recipes.md` showed this form; the working one is `@filePayload`, with `"@filePayload.0"` as the field's value.
- Stored file names have 128 random bits instead of 40: an upload returns names like `photo_3f9c0a…(32 hex characters).png` instead of `photo_3f9c0a12b4.png`, so code that parses or limits their length needs a look. The download route checks no rules, so the name is what keeps a file private, and an upload that got a name already in use replaced that file. Files already stored keep their names.

### Changed

- `teeny deploy --local` and `exec --local` no longer use a dev server that belongs to another project: they say so and use this project's local database. Before, the migrations went to whatever teenybase server was on port 8787, and could be applied to the other project's database. A server that doesn't say whose it is (started with `wrangler dev` or an older teenybase) is still used, with a warning.

### Fixed

- Two `teeny dev` servers in one folder no longer overwrite and delete each other's temporary config files.
- A migration that failed partway through rebuilding a referenced table could leave CHECK constraints switched off in the database, as D1 rolls back the changes but not the setting. It is now reset.
- `deploy --remote` names the safety check that can stop a rebuild of a referenced table, also when the Worker hides the error (`RESPOND_WITH_ERRORS` off). Before, it was a plain 400.
- Docs: how to connect an R2 bucket ([File storage](docs/config-reference.md#file-storage); new projects have a note in `src/index.ts`), and the correct upload form and download path.
- A stored file with a long name can be referenced from another record (`allowMultipleFileRef`). Before, it was refused as an invalid file name.

## 0.1.7 - 2026-12-19

### Breaking

- Dropping a column that a configured trigger still uses (as `new.col`, `old.col`, `<table>.col` or in `updateOf`) or an index still uses is refused when the migration is generated (`Field <table>:<col> - Field cannot be dropped - trigger <name> still uses it`). A plain `DROP COLUMN` already failed on it; when the change also rebuilt the table, the migration went through and every later write that fired the trigger failed. Change or remove the trigger or index in the same change.

### Changed

- A migration that drops a column while adding another of the same type in the same table (or drops a table while creating one with the same fields) now says so in its log, with the fix: if it is a rename, set `lastName` to keep the data. Renaming without `lastName` drops the old column and its data.
- A schema change that rebuilds a table (a column's type, a constraint, a default) now works when other tables reference it with `onDelete: 'CASCADE'`, `'SET NULL'` or `'SET DEFAULT'`, in one deploy, keeping every referencing row. 0.1.6 refused it (three deploys were needed). Before the old table is dropped, the referenced keys are moved to values nothing references, so the drop runs no action; the rows go back with their keys, and a reference that is really broken still fails the migration. Referencing columns with an `onUpdate` action are set aside and put back, without firing their table's triggers; referencing tables changed in the same deploy (renamed, dropped, columns added or dropped, triggers changed) are handled as they are at that point. Still refused, with a message saying what to do: a referencing column with `onUpdate` that another table references in turn, or that is its table's INTEGER PRIMARY KEY (a one-to-one table); a referenced column that the same change removes; a referencing table with columns named all of `rowid`, `oid` and `_rowid_`. Keys of every type are handled (text, integer, REAL, BLOB). As a last check, if a referencing value still matched a key after that (only possible with unusual bytes written through raw SQL), the migration stops before the drop with `re-key: <table>.<col> still matches a key of <table>` and rolls back, so nothing is deleted. Integer keys at the very ends of the 64-bit range can make the migration fail with `datatype mismatch` (it rolls back; nothing is lost).

### Fixed

- A migration that turns a column into `json` dropped any table of yours named `_teeny_json_check` (since 0.1.3): its check used that fixed name with `DROP TABLE IF EXISTS`. The check now uses a name of its own.
- Table changes in one deploy ran in the order the config lists the tables, so some combinations failed or worked depending on that order: a referencing table rebuilt while the table it references was renamed (`no such table`), a reference moved to a column renamed in the same deploy or a referenced column dropped while the reference to it was removed (`foreign key mismatch`), and dropping a table together with the table that references it (`FOREIGN KEY constraint failed`). Changes now run in reference order: a table goes after another when it needs something that one creates in the same deploy (a renamed table, a renamed or added column), before it when it stops referencing one of its columns, and referencing tables are dropped first; otherwise in config order.
- Dropping column `b` and renaming `a` to `b` (`{name: 'b', lastName: 'a'}`) in the same change failed with `duplicate column name`: the old `b` was matched to the new one by name, so its drop was lost. A field renamed from an existing column now belongs to that column.
- An added column whose `check` names another column added in the same change failed with `no such column` (the columns are added one after another); such a column now goes through the table rebuild, as 0.1.6 did for renamed columns. The renamed-column check also matches names in any capitals, and no longer mistakes a function (`length(...)`) for a renamed column of that name.
- Making a column `notNull` with a `default` failed with `NOT NULL constraint failed` when rows had it empty. Those rows now get the default, as other migration tools do. A `notNull` column without a default still fails on such rows.
- Full-text search in a change that rebuilds the table (a type, constraint or default change): dropping a column that was in the index failed (`error in trigger fts5_..._ai`); removing full-text search, or renaming the table, left the old `fts5_<name>_idx` behind, so adding it back failed with `already exists`; renaming an indexed column failed to generate (`Invalid fields for fts`). The old index is now dropped first, and the new one created and filled after the rows.
- Renaming a table and dropping a unique or relation column in the same change failed with `no such table`: the rename was thrown away when the change turned into a rebuild.
- Up to 0.1.5, rebuilding a table that references itself with `onDelete: 'CASCADE'` deleted every row that had a parent (`'SET NULL'` emptied the links); 0.1.6 already keeps them. Missing from the 0.1.6 notes.

## 0.1.6 - 2026-12-18

### Security

- A worker whose search index includes a hidden field (deployed without `teeny deploy`, which refuses that since 0.1.5, or not redeployed) still matched inside it on a whole-table search, so the value could be guessed prefix by prefix. The worker now refuses a whole-table search (`posts @@ 'x'`) on such a table for anyone who can't read the field; column searches (`title @@ 'x'`) still work.

### Breaking

- A whole-table search (`posts @@ 'x'`) on a table whose search index includes a field the caller can't read is a 400 (it was a 200 that matched inside the hidden field). Search a column instead (`title @@ 'x'`). Admins are unaffected.
- A field of another type than `bool` stored in a BOOLEAN column (`type: 'number'`, `'integer'`, `'select'` or `'relation'`, `sqlType: 'boolean'`) takes number text: `"5"`, `"1.0"` are stored (they were a 400 in 0.1.5); other text is `400 <field> must be a number`.
- Text fields store `"constructor"`, `"toString"`, `"__proto__"` and the other names of built-in JavaScript object properties (they were a 400).
- A schema change that rebuilds a table (a column's type, a constraint, a default) is refused when another table references it with `onDelete: 'CASCADE'`, `'SET NULL'` or `'SET DEFAULT'`: on D1 the rebuild would run that action and delete or empty those rows. `teeny generate` names the referencing column; do it in three deploys (remove `onDelete`, make the change, add it back). The check looks at the references in the database during the migration, so removing the action in the same deploy doesn't get past it; a referencing table created in the same deploy is empty and doesn't count.

### Fixed

- Dropping a table and, in the same deploy, the field that referenced it (`projects` and `tasks.project`) deleted the referencing rows with `onDelete: 'CASCADE'`, or failed the migration with no action: the table was dropped first. The referencing tables are now changed first, then the tables dropped. Every version up to 0.1.5 is affected.
- A table rebuild (a type, constraint or default change) restarted an `autoIncrement` counter at the largest id left, so ids of deleted rows were handed out again. The counter is kept. Every version up to 0.1.5 is affected.
- Missing from the 0.1.5 notes:
  - The rule that a JSON value needs a name also applies to `returning` on insert, update and delete (`returning: "data ->> '$.x' => x"`).
  - A `set`/`expr` expression that builds the text `'true'` for a yes/no field is cast to 0 (false); a plain `'true'` value is still true.
  - Plain digits from 2^53 (`"9007199254740992"`, exact in a double too) up to 2^63 are refused in non-REAL columns.
  - Values stored as text in number columns by earlier versions (`"abc"`, `""`) stay as they are; update them if they matter.
  - New exports: `hiddenFullTextSearchFields` and `assertNoHiddenFullTextSearchFields` (from `teenybase`), and `dotenvWithValue` (from `teenybase/node/cli-utils`).
- A field of another type than `bool` in a BOOLEAN column (`type: 'number', sqlType: 'boolean'`) was treated as yes/no since 0.1.5: text `"5"` was a 400 while the number 5 was stored. It now takes numbers like any number field. `true`/`false` in any case are still accepted there, as 1 and 0.
- Text fields couldn't store the names of built-in JavaScript object properties: `{"note": "constructor"}` (or `"toString"`, `"__proto__"`) was a 400. They are stored as text now.
- A migration that renames a column and adds another whose `check` names the new name failed with `no such column`: the column was added before the rename. Such a column is now created by the table rebuild, after the renames; other added columns are still added in place.
- A SELECT in an action's `sql` written as the docs show it, `{type: 'SELECT', table: 'posts', ...}`, didn't type-check against `DatabaseSettings` (only `from` did), though the action ran it. `table` and `from` are both accepted now (`ActionSQLQuery`).
- A change SQLite can't make in place (a column's type, a constraint, a default) rebuilds the table. When rows of other tables referenced it, the rebuild failed on D1 with `FOREIGN KEY constraint failed`, and with `onDelete: 'CASCADE'` or `'SET NULL'` it deleted or emptied those rows without an error: D1 applies a migration as one transaction, where the `PRAGMA foreign_keys=OFF` the rebuild relied on does nothing. A table that references itself couldn't be rebuilt either. The rows are now kept aside and put back with the foreign key checks deferred (`PRAGMA defer_foreign_keys`), so references without an ON DELETE action come through unchanged (indexes are created again before the rows go back, so a reference to a column that is unique through an index holds); a rebuild that would run a CASCADE, SET NULL or SET DEFAULT action is refused when the migration is generated, naming the referencing column. Every version up to 0.1.5 is affected.

## 0.1.5 - 2026-12-14

### Breaking

- `teeny deploy` (and `generate`, `build`) stops when `fullTextSearch.fields` includes a hidden field. Remove it from the index, or drop `noSelect` if it may be read.
- Text written to a number or yes/no column must be a number: `"5"`, `" -2.5 "` and `"1e3"` are converted before the rules run, `"true"`/`"false"`/`"1"`/`"0"` for yes/no columns, and empty text is stored as NULL (a blank form field). Other text, such as `"abc"` or `"yes"`, gets `400 <field> must be a number` (or `must be true or false`); it used to be stored as text in the number column. Yes/no columns take only those four words: `"1.0"`, `"01"`, `"+1"` and `"0.0"` were stored as 1 or 0 and are now a 400 too. Plain whole numbers between 2^53 and 2^63 sent as text (`"9007199254740993"`) to a column that isn't REAL are refused, since SQLite would keep them exactly and teenybase can't; with a dot or an exponent (`"6.02e23"`), or past 2^63, they are rounded to the nearest double and stored as before. Text is now read the way a JSON number is, so a decimal with more digits than a double holds can differ from 0.1.4 in its last bit.
- `set`/`expr` expressions written to a number or yes/no column are cast with `CAST(… AS NUMERIC)` before the rules run. Text that isn't a number becomes its leading number or 0 (`concat('5','abc')` → 5, `datetime('now')` → 2026); it used to be stored as text.
- Rules comparing a number column with a quoted number (`new.amt == '2.5'`) no longer match a value sent as text, since the value is now a number. Compare with unquoted numbers: `new.amt == 2.5`.
- A checkbox's default `"on"` (or `"yes"`, `"2"`) for a yes/no column is a 400; give checkboxes `value="true"`.
- An empty value for a number or yes/no column is NULL (it was stored as `''`), so a blank form field in a `notNull` number column now fails the insert with a 400. Leave the field out of the form data to use the column's default.
- `limit` and `offset` must be whole numbers: `limit=1.5` was SQLite's "datatype mismatch", now `400 limit must be a whole number`; `limit=-1.5` no longer means "no limit".
- JSON paths in `select` need an alias again (`data ->> '$.x' => x`), as up to 0.1.2. In 0.1.3 and 0.1.4 a path without one returned a key like `([t].[data]) ->> ('$.x')`; now it's a 400.

### Security

- A hidden field (`noSelect`, password or salt) listed in `fullTextSearch.fields` could be matched by a search over the whole table (`posts @@ 'top*'`), so its value could be guessed prefix by prefix. `teeny generate`, `deploy` and `build` now refuse such a config. Every version up to 0.1.4 is affected.
- A number sent as text got past `createRule`/`updateRule` checks on `new.*`: `{"amt": "-5"}` passed `new.amt >= 0` (text compares above every number) and SQLite then stored -5. The same worked with `"01"` or `"1.0"` against `new.n != 1`, and through `set`/`expr` expressions. Values for number and yes/no columns are now converted before the rules, and `set`/`expr` expressions on those columns are cast with `CAST(… AS NUMERIC)`, so the rule sees the stored number. Every version up to 0.1.4 is affected.

### Fixed

- Reset and verification emails: the token is saved before the email is sent, so its link works once it arrives. Before, a failed save after a sent email left a link that didn't work and freed the interval, so a retry sent again inside it.
- `refresh-token` with a malformed token (not a JWT) answers `401 Invalid token` instead of 500.
- Missing from the 0.1.4 notes: `InternalKV.setup()` returns an array of entries (it returned one entry or null), and `InternalKV.previewIndexEntry` is new; the no-ExecutionContext fix also covers `login-with-code`; and the reset and verification interval keys were renamed, so an interval running during the upgrade to 0.1.4 was forgotten (one extra email possible in the first two minutes).
- JSON paths in `select`: a path containing `*` (`metadata ->> 'a*b' => z`) was refused as a wildcard (since 0.1.3).
- `teeny secrets --set NAME` edited `.prod.vars` line by line, so a quoted value over several lines kept its other lines, and with a name declared twice the first was changed while dotenv reads the last; a later upload then sent the old value. Declarations are now found as dotenv reads them, replaced by one, and the file is checked to read back the same apart from that name (otherwise `--set` stops before uploading).

## 0.1.4 - 2026-12-12

### Breaking

- `request-password-reset` answers `200 {success: true}` for every valid email, whether or not it has an account, and sends the reset email after the response. It used to answer `400 User not found` for unknown addresses and `400 Password reset email already sent` inside `passwordResetEmailDuration`, which revealed which emails are registered. Frontends that showed those messages should show a neutral "if the address has an account, we sent an email". In mock mode the reset email is only in the console now, not in the `X-Mock-Email` header, and delivery errors are logged instead of returned. With email settings but no provider it now answers `500 Email provider not configured` up front. (Without an ExecutionContext, for example `app.request()` in tests, the work runs before the response instead, so there the mock header still appears.)

### Added

- `emailCode.maxDailyFailures` (opt-in): code attempts allowed per address in 24 hours across all codes (a successful login clears the count); once reached, code login for that address fails until the window ends. Anyone who knows an address can trigger that lockout (silently, with a few requests), so pair it with a per-IP rate limit. Without it each new code allowed `maxAttempts` more guesses.
- `db.kv.deleteExpired(limit)` deletes expired internal-KV rows (sessions, verification and reset tokens, login codes), which every read ignores but nothing removed. A partial index on `expiry` keeps it from scanning the table: `deleteExpired` creates it if it's missing, and a new setup migration (`00002_internal_kv_expiry_index.sql`) records it once a deploy runs setup on 0.1.4: on a remote upgrade the first deploy still runs setup on the old worker, so it's the second deploy that changes the config (the file appears in a committed `migrations/` after that). Call it from a cron job or an admin route.

### Fixed

- Without an ExecutionContext (for example `app.request()` in tests), sign-up with `autoSendVerificationEmail` and `request-login-code` answered 500. The work now runs before the response there (on Cloudflare it always runs after it).
- Password reset and verification emails could each be sent several times by concurrent requests inside `passwordResetEmailDuration` / `emailVerifyEmailDuration` (the check and the marker were separate steps). The interval is now claimed atomically before sending, and freed again if the send fails.
- A negative `passwordResetEmailDuration` / `emailVerifyEmailDuration` means no interval (as before), and the verification email sent at sign-up goes through the same after-response path as the others.

## 0.1.3 - 2026-12-11

### Security

- A blank `select` (`?select=%20`, `?select=,`, `{"select": []}`) on `select`, `list` and `view` returned every column, including `noSelect` ones: on an auth table, the password hash and salt. Anyone who may read a row could do it; `listRule` and `viewRule` still limited the rows. Every version up to 0.1.2 is affected. A blank `select` is now the same as none, and a request that leaves no readable column is refused with `400`.

### Added

- `defaultLimit` and `maxLimit` (database-wide and per table) for `select`, `list` and action select steps, and `skipTotal=true` on `list` to skip the count query. Unset by default, so nothing changes until you set them.
- `omitByDefault` on a field leaves it out when a request sends no `select` (it is returned when `select` names it or is `*`), and `selectAll: false` on a table refuses `select=*` and returns only the primary key when no `select` is sent. Both off by default. Expanding a relation without naming columns follows both (no `omitByDefault` columns; only the key of a `selectAll: false` table), and `selectAll: false` also refuses `returning: '*'`.
- `parseJson` on a `type: 'json'` field returns it parsed (an object or array) in API responses; off by default. Use it only for columns that hold plain JSON: a value that doesn't parse comes back as text.
- Email code login (passwordless, opt-in): `emailCode: {enabled: true}` on the auth extension adds `POST /auth/request-login-code` and `POST /auth/login-with-code`. Codes are stored only as an HMAC, with an expiry, an atomic attempt limit and a per-address resend interval; `signUp: true` creates the account on the first code. It signs in like OAuth (takes over a row whose email was never proven, runs `db.onSignIn`, records the identity). There is no per-IP limit: put a Cloudflare rate-limiting rule in front of `request-login-code`. New `emailTemplates.loginCode`.
- `InternalKV.claim`, `incrementCounter`, `incrementJsonField` and `removeIfJsonField`: single-statement atomic helpers. `EmailSendClient.hasProvider`.

### Changed

- `EmailSendClient.sendActionText` takes `ActionTextProps` (no `action_link`), so TypeScript reports an `action_link` passed to it.
- Mock email mode (`email.mock`) also prints the plain-text body to the console, so login codes and reset links can be read during development.

### Fixed

- `teeny secrets --set NAME` saved the value in `.prod.vars` without quotes, so a value with a `#`, outer spaces or outer quotes read back shortened and the next `--upload` replaced the right secret with the short one. The value is quoted when it needs it. If you set such a secret with 0.1.2, set it again.
- `type: 'json'` fields refused arrays (`Array values not supported at the moment`) although the docs say they hold an object or array. Arrays and objects are now accepted and stored as JSON text.
- A where on a JSON path (`col ->> '$.x'`, `col -> '$.x'`) can now use an index on the same expression: the path is written into the SQL as a quoted literal instead of a bound parameter, which SQLite never matched to an index. A path containing `{:` is refused now, and one containing `*` in `select`. Docs: how to declare such an index in `indexes.fields`, and why `teeny backup --remote` refuses while FTS tables exist.
- Changing a column to `type: 'json'` copied existing values in unchecked, so after one invalid value (or an empty string) every `json_contains` on the column failed with "malformed JSON". The migration now stops first with `CHECK constraint failed: <table>.<column> has values that are not valid JSON - find them with ...` and changes nothing.

## 0.1.2 - 2026-12-08

### Added

- `teeny deploy --skip-routes` deploys without the wrangler config's routes and custom domains and leaves them as they are on Cloudflare, so an API token without zone access (CI) can deploy. `workers_dev` keeps the value it had with the routes.
- `teeny secrets --upload --only NAME[,NAME]` uploads just those entries of `.prod.vars`; `teeny secrets --set NAME` uploads one value from stdin (or a hidden prompt) and saves it in `.prod.vars`. A full `--upload` replaces every secret in the file, so changing one no longer needs `wrangler secret put`.
- Docs: [Deploying from CI](docs/getting-started.md#deploying-from-ci): first deploy by hand, a Worker-scoped token plus `ADMIN_SERVICE_TOKEN` for later deploys, `npx --no-install teenybase`.

### Security

- `GET /table/{t}/view/{id}?where=` could return records other than `id`: `where` was joined with the id into one expression, so a value like `true) | (true` removed the id condition. Anyone could read every record the table's `viewRule` allows without knowing its id, also when `listRule` denies listing. `viewRule` itself still applied. Tables whose `viewRule` allows more than their `listRule` are affected ("anyone with the link"), in every version up to 0.1.1. `where` is parsed on its own now and the id is a bound value.
- Minimum versions raised to hono 4.13.11 (also the peer range) and zod 4.6.6, which fix the advisories `npm audit` reported for the parts that run in the Worker (cookie helpers, `parseBody`, CORS, JSX rendering; zod's memory exhaustion on oversized collections).

### Fixed

- `teeny deploy` no longer says it replaced a saved workers.dev address with the same one when the deploy reported no address.
- `teeny deploy --remote` read any 404 from `/api/v1/migrations` as an empty database and planned every migration again. Only Cloudflare's own 404 page (no Worker at the address yet) means nothing is deployed; a 404 from a Worker now stops the deploy and says to check `apiRoute` in `infra.jsonc`.
- A `noSelect` auth column (for example a role hidden from other users, or `email_verified`) was missing from the token after a refresh, and after sign-up, email confirmation, password reset and OAuth or issuer-token sign-in: `auth.role` was empty in rules and `verified` read false. Tokens now carry it on every path; responses still leave it out. Configs with no `noSelect` auth column make no extra database read.
- When the final worker deploy fails, the message no longer claims migrations were applied in a run that applied none, and says the new code may already be live (wrangler can fail after the upload).

## 0.1.1 - 2026-11-02

### Breaking

- An OAuth, Google or issuer-token sign-in whose provider sends something that isn't an email address (for example an opaque user id) is refused with 401 instead of being used as the account's email.
- JWT issuers in `login`/`partial` bearerMode (the default), including the `google` preset, need `clientId`: a token is accepted only when its `aud` (or `azp`) is one of them. Without it, config validation fails. Set it to your OAuth client ID (Google), API identifier (Auth0) or the `aud` your issuer puts in its tokens. Hosted Supabase issuers default to `'authenticated'`; a `jwtAllowedIssuers` string entry is accepted only for those (move others to `authProviders` with a `clientId`). An empty `clientId` (`''` or `[]`) is a validation error.
- Issuer tokens count as email-verified only with an `email_verified`/`verified` claim, or with the new `trustEmailVerified: true` on the issuer. Supabase access tokens carry no such claim: set `trustEmailVerified: true` on a Supabase issuer (sensible only with "Confirm email" on).
- `login`/`partial` issuer tokens need a top-level `email` claim; `sub` and `user_metadata.email` are never used as the email (401 that says how to add the claim: a Clerk JWT template, an Auth0 Action, or send the ID token). Anonymous Supabase users are refused.
- An OAuth `redirect` must have `appUrl`'s origin (scheme, host and port); before, the hostname was enough. List other origins and app deep links (`myapp://callback`) in `allowedRedirectUrls`.
- `wranglerDeploy` (`teenybase/node`) returns every address the deploy reports (`string[]`: the workers.dev URL, then custom domains) and no longer takes the `first` parameter.

### Security

- A verified OAuth, Google or issuer-token sign-in into an account whose email was never verified (for example a password sign-up with that address) takes the account over: the email is marked verified, the password is replaced with a random one, and all sessions end. Before, whoever created the row kept access to the real owner's account. The owner can set a password with password reset.
- Google tokeninfo returns `email_verified` as a string: `"false"` was accepted as verified.
- Email normalization (`normalizeEmail`, on by default) removed dots from `live.com` addresses, so `j.smith@live.com` and `jsmith@live.com` were the same account: signing in as one, by password or a verified OAuth email, reached the other's account. Microsoft treats them as different mailboxes, so only `+tag` is removed now, as for hotmail and outlook. Existing `live.com` rows were saved without the dots: check for accounts whose owners can no longer sign in, and correct their email.
- Auth responses (`record` from sign-up, sign-in, refresh-token and the confirm endpoints) leave out `noSelect` auth columns (username, email, `email_verified`, metadata). Password login returned them in 0.1.0.
- `ADMIN_SERVICE_TOKEN` set to an empty value or the placeholder `not-set` counts as not set: a deployment that kept the placeholder accepted `not-set` as the superadmin token. A token shorter than 12 characters still works but logs an error.

### Added

- `db.onSignIn` hooks: `{table, user, provider, created, external, db}` on every sign-in (password, sign-up, OAuth, Google, issuer token, email links), before the session is created; a hook that throws blocks the sign-in. Register them in the `teenyHono` callback (see "Sign-in hook" in config-reference.md).
- `TableAuthExtension` and the `OAuthExchangeHandler` type are exported from `teenybase/worker` (advanced: its members may change in minor versions).
- `trustEmailVerified` on JWT issuers.
- `saveIdentities` records the identity on every external sign-in, also into an existing account, and waits for the write: a failed write fails the sign-in.
- `$Database.adminServiceToken()` (the `ADMIN_SERVICE_TOKEN` secret, '' when unset) and `InternalKV.getManyQuery()`.

### Fixed

- `login-token` answers with the verifier's own error (unknown issuer, bad signature, wrong audience, no email claim) instead of a bare 401.
- `google-login` with an unverified Google email answers 400 `Email not verified` (it was 401).
- `npx teenybase create` wrote today's date as `compatibility_date`; on days the newest workerd lags the calendar, a new project's first `deploy --local` failed with a timeout. New projects get a date a week back.
- Cloudflare Email Service: a bare `from` address (no display name) failed every send ("Incorrect type for the 'name' field on 'EmailAddress'").
- `teeny deploy` lost the worker's address when the Worker has cron triggers ("Deployment route not found"); custom domains are recognised too. After turning `workers_dev` off, a saved workers.dev `apiRoute` in infra.jsonc is replaced with the deployed address.
- `teeny deploy` reads the deployed settings directly from D1 again instead of failing with "SQL Error" and falling back to the worker API; debug logs show the real D1 error.
- Remote database setup and migrations no longer give up after 5 seconds (30 s and 5 minutes).
- Failed worker requests name the method, URL and cause (e.g. `ENOTFOUND`) instead of "fetch failed", with a hint about a DNS cache right after a new hostname.
- `teeny dev` with `routes` in wrangler.jsonc: the worker saw the route's host as the request URL locally; it now sees `http://localhost:<port>` (wrangler 4.153.0+).
- `--temporary` refuses configs with cron triggers before creating an account (temporary accounts allow none).

## 0.1.0 - 2026-10-30

Release 0.1.0. The last version on npm is 0.0.14; 0.0.15 and 0.0.16 were never published to npm (0.0.16 was the version on GitHub `main`), so upgrading from npm 0.0.14 also brings everything that was on that `main`. The entries below are the changes since that 0.0.16 tree.

### Breaking

- Auth `emailTemplates.verification.tags` / `emailTemplates.passwordReset.tags` are a `string[]`, like `email.tags`. They were typed and validated as a string, which was then spread into one tag per character (`'verification'` became `v`, `e`, `r`, ...); a string is now a validation error, so change `tags: 'x'` to `tags: ['x']`.
- **Tables with no `rules` extension now deny access by default.** List, view, insert, update and delete on such a table return 403 for anonymous and signed-in users; admin and service-token requests still work. `teeny generate`, `deploy` and `build` exit 1 naming each such table. Fix: add a `rules` extension, or set `public: true` on the table to keep the old open behaviour (`public: true` together with a `rules` extension is a validation error). See "Access Control Defaults" in [config-reference.md](docs/config-reference.md).
- **`RESPOND_WITH_ERRORS` is off unless set to `true`.** Error responses no longer include the generated SQL or its bound values; new scaffolds set it to `"false"` in `wrangler.jsonc`. For local debugging set `RESPOND_WITH_ERRORS=true` in `.dev.vars`.
- Non-admin `or: 'REPLACE'` (on `/insert`, `/update`, `/edit/:id?or=INSERT` and action steps that apply table rules) returns 403 unless the table's `deleteRule` is `'true'`, the table is not an auth table and no trigger runs on that event. Use `or: 'IGNORE'` plus an update for upserts.
- **The role/audience column, `email_verified` and `password_salt` of an auth table are admin-only.** A non-admin sign-up, `insert`, `update`, `edit` or action step (with table rules applied) that sets one returns 403 with a field error (`"role can only be set by an admin"`), whatever the rules and `noInsert`/`noUpdate` allow. `email_verified` at sign-up used to return 400 `"email_verified must not be set"`. New users get the column default (give `role` a `default`), admin tokens can still set them, and so can `applyTableRules: false` action steps. Users with role `admin` are not admin tokens: to let them change roles, use a guarded `applyTableRules: false` action (example in [recipe-full-app.md](docs/recipe-full-app.md)). See "Privileged auth fields" in [security.md](docs/security.md).
- A non-admin email change (only when the email column is not `noUpdate`) is validated like sign-up and resets `email_verified` unless the address is unchanged.
- Column names in a `createRule` resolve to the row being inserted, and a column the request leaves out reads as its default (or NULL). Rules like `role == 'guest'` or `new.status == null` used to fail every insert that omitted the column with `no such column: new.<col>` (400). In `updateRule`, an omitted `new.<col>` is the stored value, as before (now tested and documented).

### Security

- Emails to any `e2e-*@teenybase.work` address took the mock path whatever `email.mock` was set to: the rendered verification or password-reset email, token included, came back in the `X-Mock-Email` response header, so anyone could verify such an address or reset an account that used one. Only `mock: true` uses the mock path now. (Also in 0.0.14 and earlier.)
- Error responses never echo SQL, password hashes or salts: password, salt and `noSelect` values are redacted at bind time, and the rendered statement (`data.input`) is returned only when both `RESPOND_WITH_ERRORS` and `RESPOND_WITH_QUERY_LOG` are on. The query log (`queries`) comes with `RESPOND_WITH_QUERY_LOG` alone; keep both off in production.
- `change-password` writes only the password and salt. It used to pass the whole request body to the update, so a signed-in user could also change their own `role`, `email` and other fields.
- `OR REPLACE` could delete another user's row through a unique-key conflict without checking `deleteRule`/`updateRule`; now restricted as described under Breaking.
- security.md no longer lists an OAuth open redirect: the callback already validates the `redirect` target against `allowedRedirectUrls` or `appUrl`'s hostname. Now covered by tests, and the remaining hostname-vs-origin nuance is documented.
- AES-GCM (`aesGcmEncrypt`, encrypted env secrets) uses a random 96-bit IV instead of 40-bit. `aesGcmDecrypt` without an explicit `ivLen` still reads values written with the old 5-byte IV (it tries 12 then 5; the GCM tag rejects the wrong split). A value encrypted with the new default can't be read by an older teenybase, so upgrade readers before writers.
- Password hashes and salts are never returned by a select or `returning`, or usable in a where/rule, for any caller. The Pocket UI `viewer` and `editor` logins are admin tokens, and admins used to get every `noSelect` column, so a viewer could read every user's password hash and salt through the REST API (`/table/users/select?select=*`). Other `noSelect` columns are still visible to admins.
- Anyone could sign up with `"role": "admin"`, or update their own row to it, and pass `auth.role == 'admin'` rules (the docs' admin-only pattern), because the scaffold's `role` column was writable under `createRule: 'true'` / `updateRule: 'auth.uid == id'`. Fixed by making it admin-only (see Breaking). Apps that ran an earlier version should check existing users for roles they did not grant.
- OAuth: a provider's email is no longer treated as verified when its userinfo response has no verification field. New per-provider option `trustEmailVerified` (default `false`); the built-in Google and LinkedIn presets set it. This closes a pre-account-takeover path through providers that don't verify email.
- The admin panel loads an exact `@teenybase/pocket-ui` version (0.0.6, `POCKET_UI_VERSION`; 0.0.6 is the first release from the public [teenybase/pocket-ui](https://github.com/teenybase/pocket-ui) repo, MIT like PocketBase, same UI as 0.0.5) instead of `@latest`, so a new publish of that package can't change what runs in admin sessions. Swagger UI loads `swagger-ui-dist` 5.33.2 instead of the latest, and the admin login page's Pico CSS is pinned to 2.1.1 with Subresource Integrity.

### Added

- Cloudflare Email Service as an email provider (`email.cloudflare`, uses a Workers `send_email` binding). It is used only when Mailgun and Resend are not configured.
- Plain-text versions of the built-in email templates, sent alongside the HTML.
- `database` config field and experimental storage adapters (`d1-rest`, `libsql`, `d1-http`) plus an R2 REST adapter. Only `d1-binding` (the default) is supported by the CLI and migrations; see [config-reference.md](docs/config-reference.md#database).
- `db.registerExtension()`, `$Table.findExtension()`, and more exports from `teenybase/worker` (`MigrationHelper`, `$DatabaseRawImpl`, route types).
- `TEENYBASE_VERSION` export.
- The npm package now ships `docs/`, the agent skills (`plugin/skills/teenybase`, `teeny-rules`, `teeny-migrate`) and the Claude Code plugin manifest, so `teeny docs` and `teeny skills` work from an install.
- Package metadata: description, keywords, repository and bug links.
- `deploy --remote` with only `npx wrangler login`: the account comes from `account_id`, then `CLOUDFLARE_ACCOUNT_ID`, then the login (saved to `wrangler.jsonc`); the D1 database is created for `"database_id": "TEENY_AUTO_CREATE"` (the scaffold default) and missing secrets are generated into `.prod.vars`. The first deploy uploads secrets together with the worker (`wrangler deploy --secrets-file`, wrangler 4.74+) and retries the first admin API calls on 401/403/404, fixing the first-deploy migration 403.
- `--temporary` (deploy, generate, secrets, backup): deploy to a Cloudflare temporary account with no login; prints the live URL, the claim URL and the expiry (60 minutes). Needs wrangler 4.102+; refuses R2, routes and other bindings temporary accounts don't support.
- `teeny dev` reloads the worker when `deploy --local` applies new migrations; no restart needed.
- Scaffolds write `AGENTS.md` for coding agents (commands, the common mistakes, where the docs and skills are) and a one-line `CLAUDE.md` (`@AGENTS.md`). `init` in an existing project appends a marked teenybase section to `AGENTS.md` once and never changes an existing `CLAUDE.md` (it prints how to import `AGENTS.md`). Scaffolds no longer write `.claude/settings.json` or `.claude/rules/`; earlier scaffolds wrote Claude Code settings with undocumented `plugins`/`rules` keys and a rule that forbade the `npx wrangler login` the deploy docs start with.
- `create` / `init --no-install`. Scaffolds pin `teenybase` to the exact CLI version that generated them and use `@cloudflare/workers-types` ^5.

### Removed

- Removed the hosted-platform commands (`register`, `login`, `logout`, `whoami`, `list`, `status`, `delete`) and the Teenybase Cloud deploy choice; deploys go to your own Cloudflare account only (or a `--temporary` one). Use `npx wrangler whoami` to check your Cloudflare login, and `npx wrangler delete` / `npx wrangler d1 delete` to remove a deployed worker or database.

### Changed

- Requires Node.js 22 or newer (`engines.node` `>=22`, was `>=18.14.1`). New projects install the latest wrangler 4, which refuses to start on older Node. Commands that run wrangler now stop at once with a message naming the Node version.
- `$Database` no longer requires an adapter argument; it falls back to the configured `database` (default: the `PRIMARY_DB` D1 binding).
- File-name normalisation uses a Unicode-aware snake_case conversion.
- `dist/` is cleaned before every build, so packed tarballs contain no stale files.
- `teeny skills` prints the first sentence of each skill's `description` instead of its first heading.

### Fixed

- OAuth callback: a provider token/userinfo endpoint that can't be reached or answers with a non-JSON body (an HTML error page) returns 502 `OAuth provider token request failed` / `... response is not JSON (HTTP 500)` instead of a 500 with the raw error.
- A multi-row insert whose rows set different fields returns 400 naming the row and field (`Every row in values must set the same fields: row 2 is missing published_at...`) instead of 500. Rows that set the same fields in a different order now insert instead of failing with 500.
- `request-verification` and `request-password-reset` without an email provider return 501 `Email not configured: add an email provider...` instead of 500. That check runs before the account lookup, so without a provider the answer doesn't reveal whether the account exists. With a provider configured, `request-password-reset` for an unknown email still returns 400 `User not found`.

- Duplicate sign-up returns a field-level error regardless of debug flags: `{"code":400,"message":"An account with this email already exists","data":{"email":{"_errors":[...]}}}` (same for username).
- D1 errors from current workerd: the extended result code is parsed into `extendedCode` instead of producing `code: "SQLITE_CONSTRAINT_UNIQUE)"`; composite unique indexes report every column. This also revives the OAuth username-collision retry.
- `/update` with `or` built `UPDATE t OR x SET` (a syntax error); it now builds `UPDATE OR x t SET`.
- CLI: every failure exits non-zero, including a failed `npm install` in `create`/`init` and a failed final `wrangler deploy`. Without a terminal, a command that needs an answer fails at once and names the flag (usually `--yes`).
- CLI: `deploy --local` writes `.local-persist/config.json` only after the migrations are applied, and sets up the database through the worker API directly instead of retrying a direct-D1 path that could not run batches.
- CLI: `deploy` and `generate` no longer delete `migrations/` files that git tracks when the target database has nothing applied yet (no `.local-persist/`, a new or empty D1). They used to regenerate the whole folder from the config with different names (e.g. after cloning a repository that commits `migrations/`), deleting the committed files; now they exit 1 before changing anything and say what to do. Untracked folders (the scaffold gitignores `migrations/`) are regenerated as before. Applying committed migrations to an empty database is planned for 0.1.1.
- CLI: `teeny dev` stops wrangler (and its workerd) when only its own pid gets SIGINT or SIGTERM (a process manager, `kill <pid>`, an IDE stop button) and exits after wrangler has. It used to exit at once and leave wrangler running on the port, because loading wrangler in-process for `deploy --local` installed signal handlers that exit immediately; wrangler is now loaded only when that local worker starts.
- CLI: runs wrangler as `node <wrangler bin>` without a shell, fixing `spawn npx ENOENT` on Windows. Thanks to @izulwahidin for reporting it (#1) and for the first fix (PR #3).
- `zod`, `esbuild`, `miniflare` and `undici` are declared dependencies; `@cloudflare/workers-types` ^5 is accepted.
- Applying migrations no longer fails when only the stored `sql_revert` differs from the local file.
- A migration that adds a column whose `check` names that column (`check: 'flag IN (0, 1)'`) no longer fails with `no such column: flag`. The column is added under its final name; when that name is still taken by a column renamed in the same migration, the table is rebuilt instead.
- Batched queries (`list`, `insert`, `update`, transactions) through a storage adapter that is a Workers RPC stub failed with `Could not serialize object of type "PreparedQuery"`. `runBatch` now receives plain `{q, v}` objects with plain arrays.
- File fields with a bucket that is a Workers RPC stub (such as `R2RestRPC`): uploads failed with `Could not serialize object of type "File"` and now stream through a new `putStream(key, stream, size, options)` on `R2RestAdapter`/`R2RestRPC` (no 32 MiB RPC limit; a native R2 binding still receives the File directly). `R2RestAdapter.delete` and `R2RestRPC.delete` accept an array of keys like `R2Bucket.delete`. A failed cleanup delete after a failed insert or update no longer replaces the original error with `Failed to delete files`. `/api/v1/files/...` builds its headers from `httpMetadata`, so files served through an RPC bucket keep their content type.
- Filters, rules and other expressions accept non-Latin text in string literals (`name == '文件（一）.glb'`, Gujarati, Arabic, accented Latin, emoji). They used to return 400 `Invalid expression` for anything outside ASCII. Control and format characters are still rejected, and column names stay ASCII.
- Wrangler warnings on stderr no longer break the CLI's parsing of wrangler's JSON output.
- Broken documentation links (self-hosting anchor, JWT library link).

### Docs

- Docs and skills describe deploying to your own Cloudflare account only.
- Agent skills slimmed to three: `teenybase` (workflow, config shape, the common mistakes; absorbs `teeny-config`), `teeny-rules` and `teeny-migrate`. The copied reference files (`skills/teenybase/references/`) are gone; skills point to the docs shipped in the package (`node_modules/teenybase/docs/`) and on teenybase.com. Frontmatter uses only Agent Skills standard fields. Content the old skills had that the docs lacked is now in config-reference.md (JSON and arithmetic operators, operator precedence, `!column` on NULL, raw-SQL string defaults, unvalidated `usage` names). Removed claims that weren't true: a missing `r2Base` breaking file fields, `in (...)` lists in rules, and an insert without `values` "silently failing" (it is a 400).
- Getting Started opens for a human reader; the agent guidance it used to start with is in the `teenybase` skill. Its workflow ends with `teeny deploy --remote --yes` (it said `teeny deploy --yes`, which errors).
- `teeny logs` is documented as needing `CLOUDFLARE_API_TOKEN` (`wrangler login` is not enough; `npx wrangler tail` works with the login). Its error messages say the same instead of "Session expired … run teeny logs again".
- The experimental `libsql` / `d1-http` adapters are documented as experimental and unsupported, without naming hosted providers.
- `CONTRIBUTING.md`, `SECURITY.md` and this changelog.
