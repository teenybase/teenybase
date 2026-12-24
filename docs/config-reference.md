# Configuration Reference

> Complete reference for `teenybase.ts` (or `teeny.config.ts`) — every option, every type, every field.

Teenybase is configured through a single TypeScript object that satisfies the `DatabaseSettings` type. This page documents every option.

---

## Quick Reference: What Field Type Should I Use?

| You're storing... | `type` | `sqlType` | Example |
|-------------------|--------|-----------|---------|
| Text (name, title, bio) | `'text'` | `'text'` | `{ name: 'title', type: 'text', sqlType: 'text' }` |
| A number (price, score) | `'number'` | `'real'` | `{ name: 'price', type: 'number', sqlType: 'real' }` |
| A whole number (count, age) | `'integer'` | `'integer'` | `{ name: 'age', type: 'integer', sqlType: 'integer' }` |
| True/false | `'bool'` | `'boolean'` | `{ name: 'active', type: 'bool', sqlType: 'boolean' }` |
| An email address | `'email'` | `'text'` | `{ name: 'email', type: 'email', sqlType: 'text' }` |
| A URL | `'url'` | `'text'` | `{ name: 'website', type: 'url', sqlType: 'text' }` |
| A date or timestamp | `'date'` | `'timestamp'` | `{ name: 'due', type: 'date', sqlType: 'timestamp' }` |
| JSON data | `'json'` | `'json'` | `{ name: 'config', type: 'json', sqlType: 'json' }` |
| A file (image, PDF) | `'file'` | `'text'` | `{ name: 'avatar', type: 'file', sqlType: 'text' }` |
| A link to another table | `'relation'` | `'text'` | `{ name: 'author_id', type: 'relation', sqlType: 'text', foreignKey: { table: 'users', column: 'id' } }` |
| A dropdown / enum | `'select'` | `'text'` | `{ name: 'status', type: 'select', sqlType: 'text' }` |
| Rich text / HTML | `'editor'` | `'text'` | `{ name: 'content', type: 'editor', sqlType: 'text' }` |

For the full list with all compatible `sqlType` options, see [Field Types](#field-types) below.

---

## DatabaseSettings (top-level)

```typescript
export default {
    appUrl: 'http://localhost:8787',
    jwtSecret: '$JWT_SECRET',
    tables: [],

    // Optional
    appName: 'My App',
    jwtIssuer: 'my-app',
    jwtAlgorithm: 'HS256',
    authProviders: [],                          // empty array is valid
    authCookie: { name: 'auth_token' },         // `name` is required when authCookie is set
    email: {                                    // when set, `from` and `variables` are required
        from: 'noreply@example.com',
        variables: {
            company_name: 'My App',
            company_url: 'https://my-app.com',
            company_address: '123 Main St',
            company_copyright: '2026 My App',
            support_email: 'support@my-app.com',
        },
        // pick one provider: mailgun / resend / cloudflare (see Email Configuration below)
    },
    actions: [],
    // version: stamped automatically by the CLI on each apply
} satisfies DatabaseSettings
```

| Property | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `appUrl` | `string` | Yes | — | Your app's URL. Used for OAuth redirects, email links, and CORS. |
| `jwtSecret` | `string` | Yes | — | Global JWT signing secret. Combined with table-level `jwtSecret` (concatenated) for table auth tokens. Prefix with `$` to resolve from env vars (e.g., `'$JWT_SECRET'`). |
| `tables` | `TableData[]` | Yes | — | Array of table definitions. Each becomes a SQLite table with REST endpoints. |
| `defaultLimit` | `number` | No | — | `limit` for `select`, `list` and action select steps when a request sends none (or a negative one). Unset: every matching row. A table's `defaultLimit` overrides it. Admin and service-token requests aren't limited. |
| `maxLimit` | `number` | No | — | Largest `limit` a request may use; larger ones are lowered to it, and a request with no limit (and no `defaultLimit`) gets it. Unset: no cap. A table's `maxLimit` overrides it. Set it for public tables: without it one request can read the whole table. It caps the rows a request lists, not the related rows an expansion such as `select=id,comments(id)` returns for each of them. |
| `appName` | `string` | No | `'Teeny App'` | Application name, used in email templates as the `APP_NAME` variable. |
| `jwtIssuer` | `string` | No | `'$db'` | JWT `iss` claim value for tokens created by this instance. |
| `jwtAlgorithm` | `string` | No | `'HS256'` | JWT signing algorithm. |
| `authProviders` | `AuthProvider[]` | No | `[]` | External auth provider configurations — OAuth redirect flows, JWT verification, or both. See [Auth Providers](#auth-providers). |
| `allowedRedirectUrls` | `string[]` | No | — | Allowed redirect URLs after OAuth login (exact match). When not set, only URLs with `appUrl`'s origin (same scheme, host and port) are allowed. List app deep links (`myapp://callback`) and other origins here. See [OAuth Guide](oauth-guide.md#redirect-url-validation). |
| `authCookie` | `AuthCookieConfig` | No | — | Cookie-based auth for SSR and OAuth flows. See [Auth Cookie](#auth-cookie). |
| `email` | `EmailSettings` | No | — | Email provider config for verification/reset emails. See [Email Configuration](#email-configuration). |
| `actions` | `SQLAction[]` | No | `[]` | Server-side actions callable via API. See [Actions Guide](actions-guide.md). |
| `version` | `number` | No | — | Schema version number stamped by the CLI on each apply. Don't hand-set — the CLI tracks this across migrations. |
| `_kvTableName` | `string` | No | `'_ddb_internal_kv'` | Internal KV table name used for tokens, rate-limit counters, etc. Rename only if it collides with one of your own tables. Expired rows (sessions, verification and reset tokens, login codes) are ignored by every read but stay in the table until deleted: call `db.kv.deleteExpired(limit)` (default 1000; returns how many it deleted, repeat while it returns `limit`), for example from an admin-only route that a scheduled job calls. An index on `expiry` keeps that cheap; on an upgraded project the first call builds it, which takes longer on a large table. |
| `disableTablesEdit` | `boolean` | No | `false` | Reserved field. Present in the schema but not currently consumed by any extension — intended as an admin-panel safety toggle but the wiring has not landed yet. Set to `false` (or omit) until implementation lands. |

---

## Table Definition (TableData)

```typescript
{
    name: 'posts',
    fields: [/* ... */],

    // Optional
    autoSetUid: true,
    extensions: [/* ... */],   // include a 'rules' extension, or set public: true
    public: false,
    triggers: [/* ... */],
    indexes: [/* ... */],
    fullTextSearch: {/* ... */},
    r2Base: 'posts',
    idInR2: false,
    autoDeleteR2Files: true,
    allowMultipleFileRef: false,
    allowWildcard: false,
}
```

| Property | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `name` | `string` | Yes | — | Table name. Used in API routes: `/api/v1/table/{name}/`. Must be a valid SQL identifier. |
| `lastName` | `string` | No | — | Set for one deploy to **rename** the table: the table's name before this change. The rows, and references from other tables, follow. Set `r2Base` to the old name too, so file fields keep their stored files. Remove `lastName` after the deploy. Without it, a renamed table is a drop (its rows are deleted) plus a new empty table; `teeny generate` points out a likely rename. |
| `fields` | `TableFieldData[]` | Yes | — | Column definitions. See [Field Definition](#field-definition-tablefielddata). |
| `autoSetUid` | `boolean` | No | `false` | Auto-generate a unique ID for the `record_uid` field on insert. Requires a field with `usage: 'record_uid'` and `type: 'text'`. |
| `extensions` | `TableExtensionData[]` | No | `[]` | Extensions to enable: `auth`, `rules`, `crud`. CRUD is auto-included. Every table needs a `rules` extension or `public: true`, see [Access Control Defaults](#access-control-defaults). |
| `public` | `boolean` | No | `false` | Opt out of default-deny: with `true`, anyone (including unauthenticated requests) can list, view, insert, update and delete rows. Cannot be combined with a `rules` extension. See [Access Control Defaults](#access-control-defaults). |
| `triggers` | `SQLTrigger[]` | No | `[]` | SQL triggers. See [Triggers](#triggers). |
| `indexes` | `SQLIndex[]` | No | `[]` | Database indexes. See [Indexes](#indexes). |
| `fullTextSearch` | `object` | No | — | Full-text search config. See [Full-Text Search](#full-text-search-fts). |
| `defaultLimit` / `maxLimit` | `number` | No | — | Per-table [`defaultLimit` / `maxLimit`](#databasesettings-top-level), overriding the database-wide ones. |
| `selectAll` | `boolean` | No | `true` | `false`: on the table's endpoints, `select=*` and `returning: '*'` are refused with `400`, a request with no `select` gets only the primary key, and expanding a relation to this table without naming columns returns only its primary key. For tables with many or heavy columns. Needs a primary key. |
| `r2Base` | `string` | No | table name | R2 bucket path prefix for this table's files (fields with `type: 'file'`). Defaults to the table name. |
| `idInR2` | `boolean` | No | `false` | Store files under `{r2Base}/{recordId}/` subdirectories in R2. Cannot be used with `allowMultipleFileRef`. Requires a `record_uid` field with `noUpdate: true`. |
| `autoDeleteR2Files` | `boolean` | No | `true` | Automatically delete R2 files when records are deleted. |
| `allowMultipleFileRef` | `boolean` | No | `false` | Allow referencing the same file from multiple records. Cannot be used with `idInR2`. Requires `autoDeleteR2Files: false`. |
| `allowWildcard` | `boolean` | No | `false` | Allow `*` wildcard in select queries. |

---

## Field Definition (TableFieldData)

```typescript
{
    name: 'title',
    type: 'text',
    sqlType: 'text',

    // Optional — constraints
    primary: false,
    autoIncrement: false,
    unique: false,
    notNull: false,
    default: sql`CURRENT_TIMESTAMP`,
    check: sql`json_valid(config)`,
    collate: 'NOCASE',

    // Optional — foreign key
    foreignKey: {
        table: 'users',
        column: 'id',
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
    },

    // Optional — API behavior
    usage: 'record_uid',
    noSelect: false,
    noInsert: false,
    noUpdate: false,
}
```

| Property | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `name` | `string` | Yes | — | Column name. Must start with a letter or underscore; alphanumeric + underscores only. |
| `lastName` | `string` | No | — | Set for one deploy to **rename** the column: its name before this change. The values, indexes, references and full-text search follow. Remove `lastName` after the deploy: a `lastName` left in place keeps saying "rename" on later deploys (if a new column takes the old name, the deploy fails). Without it, a renamed column is a drop (its data is deleted) plus a new empty column; `teeny generate` points out a likely rename. Swapping two names works (`{name: 'b', lastName: 'a'}`, `{name: 'a', lastName: 'b'}`). |
| `type` | `string` | Yes | — | Teenybase field type. Controls API-level behavior. See [Field Types](#field-types). |
| `sqlType` | `string` | Yes | — | SQLite column type. Controls storage. See [SQL Types](#sql-types). |
| `primary` | `boolean` | No | `false` | PRIMARY KEY constraint. |
| `autoIncrement` | `boolean` | No | `false` | AUTOINCREMENT (integer primary keys only). |
| `unique` | `boolean` | No | `false` | UNIQUE constraint. |
| `notNull` | `boolean` | No | `false` | NOT NULL constraint. |
| `default` | `SQLLiteral \| string` | No | — | Default value. Use `sqlValue('text')` for literal values or `sql\`CURRENT_TIMESTAMP\`` for SQL expressions. A plain string is raw SQL: `default: 'draft'` is the SQL identifier `draft`, not the text, so write `sqlValue('draft')`. |
| `check` | `SQLLiteral \| string` | No | — | CHECK constraint (raw SQL, like a string `default`). Examples: `` sql`json_valid(config)` ``, `` sql`status IN ('draft', 'published')` `` for a `select` field. |
| `collate` | `string` | No | — | Collation. `'BINARY'`, `'NOCASE'`, or `'RTRIM'`. |
| `foreignKey` | `FieldForeignKey` | No | — | Foreign key relation. See below. |
| `usage` | `string` | No | — | Semantic usage that extensions act on. See [Field Usages](#field-usages). Not checked against the list: a misspelt usage is ignored, so copy the names from the tables below. |
| `noSelect` | `boolean` | No | `false` | Exclude from API responses for non-admin requests, and from where/rule expressions. Admin requests (service token, Pocket UI viewer/editor) still read it. A `noSelect` auth column (a role, `email_verified`) is still put in the user's token, so rules can use `auth.role` while the column stays hidden. The auth password hash and salt are hidden from everyone, admins included, whether or not they set `noSelect`. Can't be listed in `fullTextSearch.fields`. |
| `parseJson` | `boolean` | No | `false` | `type: 'json'` fields only: return the value parsed (an object or array) in the table's CRUD responses (select, list, view, insert/update/delete/edit `returning`) instead of the stored text. Rules, actions, auth and your own code still see the text. Turn it on only when the column holds plain JSON: a value that isn't (JSONC, JSON Lines, other text) comes back as text, and integers above 2^53 inside it lose precision. |
| `omitByDefault` | `boolean` | No | `false` | Left out of responses when the request sends no `select`; returned when `select` names it or is `*`. For large columns (big JSON, long text) most requests don't need. Unlike `noSelect`, it stays readable. |
| `noInsert` | `boolean` | No | `false` | Cannot be set via API insert. Used for auto-generated fields. |
| `noUpdate` | `boolean` | No | `false` | Cannot be changed via API update. Used for IDs, creation timestamps. |

#### Foreign Key Options

```typescript
foreignKey: {
    table: 'users',       // Referenced table name
    column: 'id',         // Referenced column name
    onDelete: 'CASCADE',  // Action on parent delete
    onUpdate: 'CASCADE',  // Action on parent update
}
```

| Action | Description |
|--------|-------------|
| `'CASCADE'` | Delete/update child rows when parent changes. |
| `'SET NULL'` | Set foreign key to NULL when parent changes. |
| `'SET DEFAULT'` | Set foreign key to default when parent changes. |
| `'RESTRICT'` | Prevent parent change if children exist. |
| `'NO ACTION'` | Same as RESTRICT in SQLite. |

### Field Types

The `type` property controls how teenybase treats the field at the API level — validation, serialization, and extension behavior.

| Type | Description | Compatible sqlTypes |
|------|-------------|---------------------|
| `text` | Plain text string | `text`, `null` |
| `number` | Floating-point number | `integer`, `real` |
| `integer` | Integer number | `integer` |
| `bool` | Boolean (true/false) | `boolean`, `integer` |
| `email` | Email address (validated format) | `text` |
| `url` | URL string | `text` |
| `editor` | Rich text / HTML content | `text` |
| `date` | Date or datetime value | `text`, `timestamp`, `datetime`, `date`, `time` |
| `select` | Enum / dropdown value | `text`, `integer`, `real` |
| `json` | JSON object or array. Writes take an array or object (stored as JSON text) or a JSON string; responses return the text unless the field sets `parseJson` | `text`, `json` |
| `file` | File reference (stored in R2) | `text` |
| `relation` | Foreign key reference | `text`, `integer`, `real` |
| `password` | Password field (hashed) | `text` |
| `blob` | Binary data | `blob` |

### SQL Types

The `sqlType` property maps to the actual SQLite column type used in DDL.

| sqlType | SQLite Affinity | Notes |
|---------|----------------|-------|
| `text` | TEXT | Most common. Strings, JSON, file paths, relations. |
| `integer` | INTEGER | Integers, booleans (0/1). |
| `real` | REAL | Floating-point numbers. |
| `boolean` | NUMERIC | Stored as 0/1 in SQLite. |
| `blob` | BLOB | Binary data. |
| `json` | TEXT | Stored as JSON string. Can use `json_valid()` CHECK constraint. Changing an existing column to `type: 'json'` stops the migration if a row holds invalid JSON (empty strings and JSON5 such as `{a:1}` included); `teeny deploy` then names the column and the query that finds the rows. |
| `timestamp` | TEXT | ISO 8601 datetime string. Used with `CURRENT_TIMESTAMP`. |
| `datetime` | TEXT | Alias for timestamp. |
| `date` | TEXT | Date-only string. |
| `time` | TEXT | Time-only string. |
| `float` | REAL | Alias for real. |
| `int` | INTEGER | Alias for integer. |
| `numeric` | NUMERIC | SQLite numeric affinity. |
| `null` | — | NULL type (rare). |

### Field Usages

Usages give fields semantic meaning. Extensions detect usages automatically and wire up behavior — you don't need to write any handler code.

#### Record Usages

| Usage | Description | Auto behavior |
|-------|-------------|---------------|
| `record_uid` | Unique record identifier | Auto-generated on insert (when `autoSetUid: true`). Used as the record's primary identifier in API responses. |
| `record_created` | Creation timestamp | Set to `CURRENT_TIMESTAMP` on insert. Protected from updates via trigger. |
| `record_updated` | Last update timestamp | Set to `CURRENT_TIMESTAMP` on every update via trigger. |

#### Auth Usages

These are recognized by the [Auth Extension](#auth-extension-tableauthextensiondata) and enable automatic authentication behavior.

| Usage | Description | Auto behavior |
|-------|-------------|---------------|
| `auth_email` | User's email address | Used as login identity. Must be unique. |
| `auth_username` | Username | Used as alternative login identity. Must be unique. |
| `auth_password` | Password hash | Automatically hashed on sign-up and on update. Never returned by any select or `returning` and not usable in where/rules, admin requests included. Admins set a new password by updating it (`setValues: {password, passwordConfirm}`). |
| `auth_password_salt` | Password salt | Auto-generated with the hash. Never returned or filterable, like the hash. Admin-only write (see below). |
| `auth_email_verified` | Email verification status | Set to `false` on sign-up. Updated on verification confirm. Admin-only write. |
| `auth_name` | Display name | Included in JWT payload. |
| `auth_avatar` | Profile picture (file) | Stored in R2 via file upload. |
| `auth_audience` | Role / audience | Included in JWT `aud` claim, read as `auth.role` in rules. Admin-only write. |
| `auth_metadata` | User metadata (JSON) | Included in JWT `meta` claim. Flexible key-value storage. Writable by the user if the rules allow. |

**Admin-only auth columns.** A non-admin request cannot write the `auth_audience`, `auth_email_verified` or `auth_password_salt` columns: sign-up, `insert`, `update`, `edit` and action steps that set one get `403` with a field error (`"role can only be set by an admin"`), even when the rules and `noInsert`/`noUpdate` would allow it. New users get the column's `default`, so give `role` a default if every user should start with one (`{...fields.role, default: sqlValue('guest')}`). Admin tokens can set them (promote a user with an admin `update`); action steps with `applyTableRules: false` can too. A non-admin email change (when `email` is not `noUpdate`) is validated like sign-up and resets `email_verified` unless the address is unchanged. See [Security: Privileged auth fields](security.md#privileged-auth-fields).

---

## Extensions

### Auth Extension (TableAuthExtensionData)

Adds authentication endpoints to a table — sign-up, login, password reset, email verification, OAuth, and JWT management.

```typescript
{
    name: 'auth',
    jwtSecret: '$JWT_SECRET_USERS',   // required
    jwtTokenDuration: 3600,           // required (seconds)
    maxTokenRefresh: 5,               // required (0 = unlimited)
} as TableAuthExtensionData
```

**JWT (required):**

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `jwtSecret` | `string` | **Required** | Table-level JWT secret. Concatenated with global `jwtSecret` to form the signing key. Use `$` prefix for env vars. |
| `jwtTokenDuration` | `number` | **Required** | JWT access token expiry in seconds. |
| `maxTokenRefresh` | `number` | **Required** | Max refreshes before re-login. Set to `0` for unlimited. |

**Passwords:**

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `passwordType` | `'sha256'` | `'sha256'` | Password hashing algorithm. Currently only `sha256` supported. |
| `passwordConfirmSuffix` | `string` | — | Suffix for password confirmation field (e.g., `'Confirm'` → `passwordConfirm`). When set, sign-up requires both fields to match. |
| `passwordCurrentSuffix` | `string` | `'Current'` | Suffix for current password field on update (e.g., `passwordCurrent`). Set to `''` to disable (not recommended). |

**Email & verification:**

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `autoSendVerificationEmail` | `boolean` | `false` | Send verification email on sign-up. Requires email service config. |
| `normalizeEmail` | `boolean` | `true` | Lowercase, trim, punycode domains, provider-specific rules (gmail: remove dots/plus-addressing). |
| `passwordResetTokenDuration` | `number` | `3600` | Reset token validity in seconds. |
| `emailVerifyTokenDuration` | `number` | `3600` | Verification token validity in seconds. |
| `passwordResetEmailDuration` | `number` | `120` | Min interval between reset emails to one user (seconds); see [email intervals](#email-intervals). |
| `emailVerifyEmailDuration` | `number` | `120` | Min interval between verification emails to one user (seconds); see [email intervals](#email-intervals). |
| `emailTemplates` | `object` | — | Custom templates for `verification`, `passwordReset` and `loginCode`. See below. |

#### Email intervals

Each auth email has its own minimum interval per address, so one person (or someone using their address) can't trigger a flood of emails or use up your email provider's sending quota (providers limit the whole account, not each recipient):

| Email | Setting | Default | Inside the interval |
|-------|---------|---------|---------------------|
| Verification (`request-verification`; also the automatic one at sign-up) | `emailVerifyEmailDuration` | 120 s | `request-verification`: `400 Verification email already sent`; at sign-up the extra email is just skipped |
| Password reset (`request-password-reset`) | `passwordResetEmailDuration` | 120 s | `200`, nothing sent (the same answer as for any address) |
| Login code (`request-login-code`) | `emailCode.resendInterval` | 60 s | `200`, nothing sent; the previous code stays valid |

**Email code login (passwordless):**

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `emailCode` | `object` | — | One-time code login by email: adds `request-login-code` and `login-with-code` ([API](api-endpoints.md#email-code-login)). Needs an `auth_email` field and an [email provider](#email-configuration). See below. |

```typescript
emailCode: {
    enabled: true,        // required; the two routes exist only when true
    codeLength: 6,        // digits, 6-12
    codeDuration: 600,    // seconds a code stays valid, 60-86400
    maxAttempts: 5,       // wrong guesses per code, 1-20; then the code is deleted
    resendInterval: 60,   // seconds between code emails to one address, 0-86400 (0 = no interval)
    signUp: false,        // true: the first successful code login creates the account
    maxDailyFailures: 20, // optional: code attempts per address per 24 h, across codes (unset = no cap)
}
```

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `enabled` | `boolean` | **Required** | Registers the two routes. |
| `codeLength` | `number` | `6` | Number of digits. Codes are uniform over all 10^n values. |
| `codeDuration` | `number` | `600` | Seconds a code stays valid. |
| `maxAttempts` | `number` | `5` | Wrong guesses allowed per code. When used up the code is deleted and a new one has to be requested. |
| `resendInterval` | `number` | `60` | Minimum seconds between two code emails to the same address; must not be longer than `codeDuration`. A request inside the interval still returns `200 {sent: true}`, sends nothing and keeps the previous code valid, so show a countdown in your UI. Every new code resets the guess counter, so `0` (no interval) is not recommended. |
| `signUp` | `boolean` | `false` | `false`: addresses without an account get no email and no account (the response is identical). `true`: anyone can request a code, and the first successful login creates the user. |
| `maxDailyFailures` | `number` | — | Code attempts allowed per address in 24 hours, across all codes; a successful login clears the count. Every attempt is counted, for addresses with and without an account, so the count doesn't reveal accounts. When reached, every code login for that address fails with the usual `400` until the window ends, even with the right code. Unset or `0`: no cap (each new code allows `maxAttempts` more guesses). Trade-off: someone who knows an address can use it to block that user's code login for a day. Anyone who knows an address can lock it: `maxDailyFailures + 1` requests with any digits, no code requested and no email to the owner, repeatable every day. Pair it with a per-IP rate limit and another sign-in method. |

How it behaves:

- Codes are stored only as an HMAC (keyed like the table's tokens: global plus table `jwtSecret`) in the internal KV table, with their expiry and attempt counter; they are compared in constant time. A new code replaces the previous one, so only the newest is valid, and a used code is deleted.
- A successful login signs in like OAuth (provider `email-code`): `db.onSignIn` hooks run (see [Sign-in hook](#sign-in-hook-dbonsignin)), and with `saveIdentities` the identity is recorded. The code proves the user controls the address, so `email_verified` is set. If the account's email was **not** proven before ([Signing in to an existing account](#signing-in-to-an-existing-account) has the exact rule), its password is also replaced with a random one and its existing sessions are ended (their refresh tokens stop working; access tokens already issued stay valid until `jwtTokenDuration` runs out, as after a password change): whoever created the account had never proved the address, and might not be its owner. The owner can set a password again with `request-password-reset`. Other fields that person chose (username, name, metadata) are kept.
- `login-with-code` only accepts JSON bodies (`415` otherwise) and does not set the cookie on requests marked `Sec-Fetch-Site: cross-site`, so another site cannot log your visitors into an account it controls (login CSRF). Same-site requests (another subdomain of your site, e.g. `app.example.com` calling `api.example.com`) and clients that send no `Sec-Fetch-Site` (non-browsers, Safari before 16.4) do get the cookie, so don't allow subdomains you don't control (user-content hosts, for example) in your CORS config with credentials.
- `signUp: true` creates the user the same way OAuth first login does: through the auth extension directly, not through `insert`, so the table's `createRule` is **not** evaluated. The new row gets `email_verified = true`, a username derived from the email, `name = 'User'` (when there's an `auth_name` field), a random password (when passwords are enabled), and your field defaults for everything else (e.g. `role`). Fields that are `notNull` without a default make the first login fail, as with OAuth.
- The email is normalised with the same rules as sign-up and login (see `normalizeEmail`), and disposable domains on `EMAIL_BLOCKLIST` are rejected.
- There is no per-IP limit: put a [Cloudflare rate-limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/) in front of `request-login-code`. Each new code allows `maxAttempts` more guesses, so with the defaults an attacker spread over many IPs gets about 5 guesses a minute per address (each one also emails the owner). Set `maxDailyFailures` to cap code attempts per address per day (see its trade-off above).
- `request-login-code` answers before it looks up the account; the lookup, the code and the email run after the response. So neither the response nor its timing tells a caller whether an account exists, and delivery failures are only logged (`console.error`), never returned. (Without an ExecutionContext, as in `app.request()` tests, that work runs before the response instead.)

**OAuth:**

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `saveIdentities` | `boolean` | `false` | Save the provider identity (provider, provider user id, profile) in the `_auth_identities` table on every OAuth/token sign-in. On a table without an `email_verified` field it also tells teenybase that an external sign-in already owns a row (see [Signing in to an existing account](#signing-in-to-an-existing-account)). |

#### Signing in to an existing account

An OAuth, `google-login` or `login-token` sign-in finds the user by email, and only with an email the provider verified (see [Auth Providers](#auth-providers)). What happens when a row with that email already exists:

- **The row's `email_verified` is true:** the user is signed in to it.
- **The row's email was never verified** (for example a password sign-up with that address): the provider has just proven who owns the address, so teenybase takes the account over for them. In one update it marks the email verified and replaces the password with a random one (so a password set by whoever created the row stops working), ends every existing session of the user, then signs in. The owner sets a password with password reset if they want one. Access tokens already issued stay valid until they expire (`jwtTokenDuration`); they can't be refreshed.
- **The table has no `email_verified` field:** teenybase can't know whether the row's email was proven. Without a password field there is nothing to take over and the user is signed in. With one, the row is taken over as above unless `_auth_identities` already has an identity for the user (`saveIdentities: true`, recorded by an earlier external sign-in) and the email field is `noUpdate` (as in `authFields`), so the user can't have switched the row to another address since. Otherwise every external sign-in to such a row replaces the password and ends the user's other sessions again. Add an `email_verified` field (it is in `authFields`) to avoid this.

A new row created by an external sign-in has `email_verified` true.

#### Sign-in hook (`db.onSignIn`)

To run code when a user signs in (record which provider was used, copy data from the provider's profile, refuse some users), register a hook on the `$Database` in your worker entry. It can't go in `teenybase.ts`: the config is stored and shipped as JSON, so it can't hold functions.

```ts
// src/index.ts
const app = teenyHono<Env>(async (c) => {
    const db = new $Database(c, config, new D1Adapter(c.env.PRIMARY_DB))
    db.onSignIn.push(async ({provider, user, external, db}) => {
        // A user whose handle is still pending signs in with GitHub: take the GitHub login as the handle.
        if (provider !== 'github') return
        await db.rawSQL({
            q: 'UPDATE users SET username = ?, handle_set = 1 WHERE id = ? AND handle_set = 0',
            v: [external?.username, user.id],
        }).run()
    })
    return db
})
```

| Argument | Description |
|---|---|
| `table` | The auth table's name. |
| `user` | The user's `record` as the response returns it (the auth columns), plus `id`. |
| `provider` | `'password'` (login-password, sign-up), `'email'` (an emailed link signed in: confirm-verification, confirm-password-reset), the OAuth provider name (`'github'`, `'google'`, ...), or for `login-token` / `google-login` the token's issuer (`'google'` for Google ID tokens, the `iss` URL otherwise). |
| `created` | `true` when this request created the user row. |
| `external` | OAuth: `{provider, providerId, email, name, avatar, username, verified, rawData}` with the provider's profile in `rawData`. `login-token` / `google-login`: the verified token's claims. Never the provider's access or refresh tokens. Unset for `'password'` and `'email'`. |
| `db` | This request's `$Database`. The user isn't signed in on it yet, so write with `db.rawSQL` (table rules would see an anonymous request). |

Hooks run in order and are awaited, after the user row is found or created and before the session is created. A hook that throws fails the sign-in with that error (throw an `HTTPException` from `hono/http-exception` to pick the status) and no session or cookie is created; a row created on that request stays, so the next attempt has `created: false`, and an [account takeover](#signing-in-to-an-existing-account) has already happened. After the hooks the row is read again, so changes to auth columns (role, meta, username) are in the token. `refresh-token` renews an existing sign-in and does not run hooks.

> **Advanced:** `TableAuthExtension` is exported from `teenybase/worker` for custom OAuth exchange handlers (`TableAuthExtension.oauthExchangeHandlers`, see the [OAuth Guide](oauth-guide.md#custom-exchange-handlers)) and other extensions of the auth flow. Its members are internals and may change in minor versions; prefer `db.onSignIn`.

#### Email Templates

```typescript
emailTemplates: {
    verification: {
        subject: 'Verify your email',
        layoutHtml: '<div>{{EMAIL_CONTENT}}</div>', // custom inner template (wrapped in base + message layouts)
        variables: { custom_key: 'value' },
        tags: ['verification'],
    },
    passwordReset: {
        subject: 'Reset your password',
        layoutHtml: ['<html>{{EMAIL_CONTENT}}</html>', '<div>{{EMAIL_CONTENT}}</div>', '<p>Reset</p>'], // full template stack
    },
    loginCode: {
        subject: '{{CODE}} is your {{APP_NAME}} login code',
        variables: { message_description: 'Enter this code to sign in. It expires in {{CODE_DURATION_MINUTES}} minutes.' },
    },
}
```

`verification` and `passwordReset` use the action-link template (a button with `{{action_link}}`); their link contains `{{TOKEN}}`. `loginCode` uses the action-text template (the code shown in a box, `action_text` defaults to `'{{CODE}}'`) and adds two variables: `{{CODE}}` and `{{CODE_DURATION_MINUTES}}` (`emailCode.codeDuration` / 60, rounded down). All three also get `{{APP_NAME}}` and `{{APP_URL}}`. The default `loginCode` subject is `'Your {{APP_NAME}} login code'`; putting `{{CODE}}` in the subject is convenient on phones but shows the code in notification previews.

| Property | Type | Description |
|----------|------|-------------|
| `subject` | `string` | Email subject line. Supports `{{variable}}` placeholders. |
| `layoutHtml` | `string \| string[]` | Custom email layout. A full HTML document (starts with `<html` or `<!DOCTYPE`) is used as-is. A fragment string is wrapped in the default base and message layouts. An array of strings replaces the entire template stack — each entry nests into the previous via `{{EMAIL_CONTENT}}`. |
| `variables` | `Record<string, any>` | Additional template variables merged into the email. |
| `tags` | `string[]` | Extra tags for this email, added to the built-in ones (provider-dependent; ignored by Cloudflare). |

The default email templates (`baseLayout1`, `messageLayout1`, `actionLinkTemplate`, `actionTextTemplate`) are exported from `teenybase/worker` for use in custom layouts.

**Endpoints added:** See [API Endpoints](api-endpoints.md#authentication)

#### JWT Claims

Auth tokens issued by teenybase contain these claims (defined in `src/types/jwt.ts`):

| Claim | Source field usage | Description |
|-------|-------------------|-------------|
| `id` | `record_uid` | User's unique record ID |
| `sub` | `auth_email` | User's email address |
| `user` | `auth_username` | User's username (note: claim is `user`, not `username`) |
| `aud` | `auth_audience` | User's role(s) — only included if non-empty |
| `verified` | `auth_email_verified` | Whether email is verified — only included if field exists |
| `meta` | `auth_metadata` | Custom metadata (JSON) — only included if field exists |
| `cid` | — | Table name the token was issued for (e.g. `"users"`) |
| `sid` | — | Session ID (for refresh token validation) |
| `iat` | — | Issued at (Unix timestamp) |
| `exp` | — | Expires at (Unix timestamp) |
| `iss` | — | Issuer (from `DatabaseSettings.jwtIssuer`, default `'$db'`) |

**How JWT signing works:** The signing key is `globalJwtSecret + tableJwtSecret` (concatenated). Both resolve `$`-prefixed env vars at runtime.

### Rules Extension (TableRulesExtensionData)

Adds row-level security via expression-based access rules. Rules are compiled to SQL WHERE clauses and injected into every query.

```typescript
{
    name: 'rules',
    listRule: 'auth.uid == owner_id',
    viewRule: 'auth.uid == owner_id',
    createRule: 'auth.uid != null',
    updateRule: 'auth.uid == owner_id',
    deleteRule: 'auth.uid == owner_id',
}
```

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `listRule` | `string \| null` | `null` | Filter for list/select queries. Converted to SQL WHERE clause. `null` blocks all access (403). |
| `viewRule` | `string \| null` | `null` | Filter for single-record view. Converted to SQL WHERE clause. `null` blocks all access (403). |
| `createRule` | `string \| null` | `null` | Guard for insert operations. Evaluated against new record values at parse time. `null` blocks all access (403). |
| `updateRule` | `string \| null` | `null` | Filter for update operations. Converted to SQL WHERE clause. `null` blocks all access (403). |
| `deleteRule` | `string \| null` | `null` | Filter for delete operations. Converted to SQL WHERE clause. `null` blocks all access (403). |

Conflict clause `or: 'REPLACE'` (and `edit/:id?or=INSERT`, which uses it) deletes the conflicting row without running `deleteRule`, so on a table with rules it is rejected with 403 for non-admin callers unless `deleteRule` is `'true'` and the table has no trigger on that event (INSERT for inserts, UPDATE for updates; SQLite runs a trigger's own writes with the outer `OR REPLACE` too). On a table with the `auth` extension it is always admin-only, because auth tables don't allow non-admin deletes. `or: 'IGNORE'`, `'ABORT'`, `'FAIL'` and `'ROLLBACK'` are not restricted.

#### Access Control Defaults

Access is **deny by default**, at two levels:

- **A rule that is omitted or `null`** denies that operation (403) to everyone except admins.
- **A table with no `rules` extension at all** behaves as if all five rules were `null`: anonymous and signed-in users get 403 on list, view, insert, update and delete. Admin requests (admin JWT or `ADMIN_SERVICE_TOKEN`) still work, and so do [actions](#actions) that bypass table rules (`sql` mode, or `steps` mode with `applyTableRules: false`; an FK expansion from such a step into another rules-less table is still denied).

Like rules, default-deny governs the CRUD routes (`/api/v1/table/{table}/...`) and rule-applying actions. On an auth table, password sign-up goes through `createRule` (so it is denied too), but login, OAuth sign-in, password reset, email verification and change-password do not use table rules. The `/api/v1/files/...` download route does not check rules either.

Because a table nobody can reach is almost always a mistake, `teeny generate`, `teeny deploy` and `teeny build` **fail** when a table has neither a `rules` extension nor `public: true`:

```
Table "notes" has no access rules.
...
Fix each table in one of two ways:
  1. Add a rules extension that says who can do what, ...
  2. Mark it public, ...
```

Pick one per table:

```typescript
// 1. Rules (recommended). Omitted rules stay null = denied.
{ name: 'notes', fields: [/* ... */], extensions: [
    { name: 'rules', listRule: 'auth.uid == owner_id', viewRule: 'auth.uid == owner_id',
      createRule: 'auth.uid != null & owner_id == auth.uid', updateRule: 'auth.uid == owner_id', deleteRule: 'auth.uid == owner_id' },
] }

// 1b. Admin-only table: a rules extension with no rules.
{ name: 'audit_log', fields: [/* ... */], extensions: [{ name: 'rules' }] }

// 2. Fully public table: anyone, including unauthenticated requests, can read AND write every row.
{ name: 'guestbook', fields: [/* ... */], extensions: [], public: true }
```

`public: true` together with a `rules` extension is a validation error, because it would be unclear which one applies. For a table that should be readable by everyone but writable only by some users, use rules (`listRule: 'true', viewRule: 'true'`, and stricter write rules), not `public`.

> **Upgrading from 0.0.x:** tables without a `rules` extension used to allow full anonymous CRUD. They are now denied, and `teeny generate` / `deploy` stop with the error above until you add rules or `public: true` to each such table. To keep the old behaviour for a table, add `public: true` to it.

#### Rule Values

| Value | Behavior |
|-------|----------|
| `'true'` | Allow all requests, including unauthenticated. |
| `'false'` | Deny all requests. |
| `null` or omitted | Deny all requests (no rule = no access). Admin requests are never filtered by rules. |
| Expression string | Evaluated per request. See below. |

#### Expression Syntax

Rules use a JS-like expression language that compiles to **parameterized** SQL WHERE clauses. All string/number literals in expressions become numbered placeholders (`?1`, `?2`, …; an equal value is bound once) with bound values, and column names are validated against the table schema. So an expression can never inject SQL, and table rules always apply on top of it. Building an expression from user input still needs quoting: a raw value like `` `email == '${userInput}'` `` can close the string literal and change what the expression means (`x' | email != '` adds an OR branch). Quote values with `JSON.stringify`, which produces a valid string literal for any text: `` where: `email == ${JSON.stringify(userInput)}` ``.

String literals can hold text in any script, including combining marks, CJK punctuation and emoji (`name == '文件（一）.glb'`); control characters and invisible format characters (zero-width spaces and joiners, bidi overrides) are rejected with `Invalid expression`. Column and table names stay ASCII (`[a-zA-Z_][a-zA-Z0-9_]*`). The same applies to `where`, `select` and other expressions sent to the CRUD endpoints.

**Available variables:**

| Variable | Description |
|----------|-------------|
| `auth.uid` | Authenticated user's ID. `null` if not logged in. |
| `auth.email` | User's email from JWT. |
| `auth.role` | User's role/audience from JWT `aud` claim. |
| `auth.verified` | Whether user's email is verified (boolean). |
| `auth.admin` | Whether user is admin (boolean). |
| `auth.superadmin` | Whether user is superadmin (boolean). |
| `auth.meta` | User metadata from JWT `meta` claim. |
| `auth.jwt` | Raw JWT payload (all claims). |
| Column names | Any column from the current table (e.g., `owner_id`, `published`). In createRule there is no stored row yet, so a column name means the row being inserted, the same as `new.<col>`. |
| `new.*` | New values being inserted/updated (e.g., `new.status`, `new.author_id`). Available in createRule and updateRule only. A column the request leaves out is the value the row will get in createRule (its `default`, or NULL), and the stored value in updateRule (it is not changing). Values for number and yes/no columns are numbers here: text like `"5"` is converted before the rule runs, other text is refused with 400, and an expression is cast to a number (`CAST(… AS NUMERIC)`). Compare them with unquoted numbers: `new.amt == 2.5`, not `'2.5'`. |

**Operators:**

| Operator | SQL Equivalent | Example |
|----------|---------------|---------|
| `==` | `IS` | `auth.uid == id` |
| `!=` | `IS NOT` | `auth.uid != null` |
| `=` | `=` | `role = 'guest'` |
| `>` | `>` | `price > 0` |
| `<` | `<` | `age < 18` |
| `>=` | `>=` | `priority >= 5` |
| `<=` | `<=` | `count <= 100` |
| `~` | `LIKE` | `email ~ '%@example.com'` |
| `!~` | `NOT LIKE` | `role !~ '%admin'` |
| `!` | `NOT` (unary) | `!published` (on a NULL column this is NULL, see below) |
| `&` | `AND` | `auth.uid == id & published == true` |
| `\|` | `OR` | `role == 'admin' \| role == 'editor'` |
| `\|\|` | `\|\|` (concat) | `path ~ (auth.meta.base \|\| '%')` |
| `@@` | `MATCH` (FTS5) | `articles @@ 'search term'` |
| `->`, `->>` | JSON extract (as JSON / as text) | `data ->> 'status' == 'active'` |
| `+`, `-`, `*`, `/` | Arithmetic | `stock - reserved > 0` |

**Write constants without quotes:** `published == true`, `count != 0`, `deleted_at == null`. Quoted, `'true'`, `'false'`, `'null'`, `'0'` and `'1'` still mean the constant, also next to a text column.

**Precedence:** comparisons bind tighter than `&` (AND), which binds tighter than `|` (OR). `a == 1 | b == 2 & c == 3` means `a == 1 | (b == 2 & c == 3)`; use parentheses for anything else. Strings can use single or double quotes; inside a TypeScript string, `"status == 'published'"` is the usual form. Expressions are flat: there is no `SELECT` subquery syntax.

**SQL functions** available in expressions:

| Function | Description | Example |
|----------|-------------|---------|
| `lower(x)` | Lowercase | `lower(email) == 'admin@test.com'` |
| `upper(x)` | Uppercase | `upper(status) == 'ACTIVE'` |
| `length(x)` | String length | `length(name) > 3` |
| `substring(x, start, len)` | Substring | `substring(code, 1, 2) == 'US'` |
| `replace(x, from, to)` | Replace | `replace(name, ' ', '-')` |
| `concat(a, b, ...)` | Concatenate | `concat(first, ' ', last)` |
| `count(x)`, `sum(x)` | Aggregates | SELECT/actions only |
| `datetime(x)`, `date(x)`, `time(x)` | Date/time | `date(created) == date('now')` |
| `unixepoch(x)` | Unix timestamp | `unixepoch('now') - unixepoch(created) < 3600` |
| `json_set`, `json_insert`, `json_replace`, `json_patch` | JSON mutation | `json_set(meta, '$.key', 'value')` |
| `json_contains(json, val)` | JSON array membership | `json_contains(tags, 'important')` |

#### Rule Examples

```typescript
// Public read, authenticated write
{
    name: 'rules',
    listRule: 'true',                          // Anyone can list
    viewRule: 'true',                          // Anyone can view
    createRule: 'auth.uid != null',            // Must be logged in to create
    updateRule: 'auth.uid == owner_id',        // Only the owner can update
    deleteRule: 'auth.uid == owner_id',        // Only the owner can delete
}

// Admin-only table
{
    name: 'rules',
    listRule: "auth.role == 'admin'",
    viewRule: "auth.role == 'admin'",
    createRule: "auth.role == 'admin'",
    updateRule: "auth.role == 'admin'",
    deleteRule: "auth.role == 'admin'",
}

// Users can only see/edit their own records
{
    name: 'rules',
    listRule: 'auth.uid == id',
    viewRule: 'auth.uid == id',
    createRule: 'auth.uid == null',                      // Sign-up: only non-authenticated
    updateRule: 'auth.uid == id',                        // role/email_verified stay admin-only regardless
    deleteRule: null,                                    // No one can delete
}

// Posts: the author can edit, but not hand the post to someone else
{
    name: 'rules',
    listRule: 'published == true | auth.uid == author_id',
    viewRule: 'published == true | auth.uid == author_id',
    createRule: 'auth.uid != null & author_id == auth.uid',
    updateRule: 'auth.uid == author_id & new.author_id == author_id',  // omitted author_id = unchanged
    deleteRule: 'auth.uid == author_id',
}
```

`auth.role == 'admin'` is safe to rely on: only admins can write the role column (see [Admin-only auth columns](#auth-usages)), so a user cannot sign up as or promote themselves to `admin`. `auth.meta` is different: the meta column is writable by the user like any other column their rules allow, so if rules read `auth.meta`, guard it in the users table with `updateRule: "auth.uid == id & new.meta == meta"` and a `createRule` that checks `meta`.

**"Unchanged" checks in updateRule:** `new.<col> == <col>` passes when the request doesn't touch the column and fails when it changes it. Use `==` (`IS`, null-safe); with `=` a NULL column never equals itself, so the rule would block every update of rows where it is NULL.

#### Several rules extensions

A table can list more than one `rules` extension. Each entry's rules are compiled on their own and combined with AND: a request must pass the rule for its operation in every entry. Use it to add a restriction without editing the table's own rules, for example a feature that hides deleted rows:

```typescript
extensions: [
    {name: 'rules', listRule: 'published == true | owner_id == auth.uid', viewRule: 'published == true | owner_id == auth.uid',
        createRule: 'auth.uid != null & owner_id == auth.uid', updateRule: 'auth.uid == owner_id & new.owner_id == owner_id',
        deleteRule: 'auth.uid == owner_id'},
    // added by a soft-delete feature: deleted rows can't be read or changed
    {name: 'rules', listRule: 'deleted_at == null', viewRule: 'deleted_at == null', createRule: 'true',
        updateRule: 'deleted_at == null', deleteRule: 'deleted_at == null'},
]
```

- **AND only:** another entry can narrow access, never widen it.
- **A rule an entry leaves out is `null`, and denies that operation** even when the other entries allow it. Set `'true'` for the operations an entry doesn't restrict.
- The order of the entries doesn't matter, and admin requests skip all of them.
- Each entry is combined as a whole, so `|` inside one rule can't escape into another (see "Joining rule strings" below).

#### Common Mistakes

- **Joining rule strings.** `base + ' & ' + extra` changes what `base` means when it contains `|`: `a | b & extra` is `a | (b & extra)`, so rows that pass `a` skip `extra`. A rule that is `null` (deny) becomes the text `null`, and `(null) | (x)` allows whatever `x` allows. Add a second `rules` entry instead ([Several rules extensions](#several-rules-extensions)); if you must join strings, bracket every part and handle `null` yourself.
- **Forgetting `null` denies access.** If you omit a rule, it defaults to `null` (deny all), and a table with no `rules` extension denies everything. This is secure by default, but make sure you set rules for endpoints you want accessible. See [Access Control Defaults](#access-control-defaults).
- **`'true'` must be a string.** Use `'true'` (string), not `true` (boolean). Boolean `true` won't work.
- **Rules on create vs read.** Create rules guard whether the insert can happen. List/view rules filter which records are returned — they don't prevent the query, they limit the results (a hidden record is missing from lists, and `view/:id` returns 404).
- **`!column` on a nullable column.** In SQL, `NOT NULL` is NULL, which filters the row out. Write `deleted_at == null` ("not deleted"), not `!deleted_at`.
- **updateRule without an "unchanged" check.** `updateRule: 'auth.uid == author_id'` lets the author set `author_id` to another user. Add `& new.author_id == author_id` (see above).

### CRUD Extension

Auto-included for every table. Provides REST endpoints for CRUD operations.

```typescript
{ name: 'crud' }
```

No additional configuration. The CRUD extension registers these routes:

| Method | Path | Description |
|--------|------|-------------|
| GET/POST | `/select` | Query records |
| GET/POST | `/list` | Query records with total count |
| GET | `/view/:id` | Get single record by ID |
| POST | `/insert` | Insert one or more records |
| POST | `/update` | Update records by filter |
| POST | `/edit/:id` | Update a single record by ID |
| POST | `/delete` | Delete records by filter |

See [API Endpoints](api-endpoints.md) for full request/response formats.

### OpenAPI Extension

Auto-generates an OpenAPI 3.1.0 spec from your tables, extensions, and actions.

```typescript
import { OpenApiExtension } from 'teenybase/worker'

db.extensions.push(new OpenApiExtension(db))        // with Swagger UI (default)
db.extensions.push(new OpenApiExtension(db, false))  // JSON spec only, no Swagger UI
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `db` | `$Database` | (required) | The database instance |
| `swagger` | `boolean` | `true` | Enable Swagger UI at `/doc/ui` |

**Routes** (under `/api/v1`):

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/doc` | OpenAPI 3.1.0 JSON spec |
| GET | `/api/v1/doc/ui` | Swagger UI (if `swagger` is `true`) |

**Notes:**
- The document title is "Teenybase API" (v1.0.0) — not configurable.
- Routes with incompatible zod schemas (e.g., `superRefine`) are silently skipped with a console warning.
- An `authorization` header parameter is auto-injected into every route's spec.

### PocketUI Extension

Built-in admin panel for browsing tables, viewing/editing records, and managing data.

```typescript
import { PocketUIExtension } from 'teenybase/worker'

db.extensions.push(new PocketUIExtension(db))
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `db` | `$Database` | (required) | The database instance |
| `baseUrl` | `string` | CDN (`https://cdn.jsdelivr.net/npm/@teenybase/pocket-ui@POCKET_UI_VERSION/dist/`) | Where the worker fetches the UI files from; `POCKET_UI_VERSION` is replaced with `uiVersion`. E.g. `http://localhost:4173/` for local PocketUI development |
| `uiVersion` | `string` | `'0.0.6'` | Exact `@teenybase/pocket-ui` npm version. Each teenybase release pins one; pass another exact version to override (avoid `'latest'`, which lets any new publish of that package run in your admin sessions) |

The worker fetches the UI files and serves them from your API's own origin, so the browser only talks to your worker; the worker needs outbound access to jsDelivr. The fallback login page loads Pico CSS 2.1.1 from jsDelivr with Subresource Integrity, and Swagger UI (`/api/v1/doc/ui`) loads `swagger-ui-dist` 5.33.2 from jsDelivr.

**Routes:**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/pocket/` | Admin panel UI (proxied from CDN or custom `baseUrl`) |
| GET | `/api/v1/pocket/login` | Login page |
| POST | `/api/v1/pocket/login` | Authenticate with username + password |
| GET | `/api/v1/pocket/logout` | Clear session cookies, redirect to login |

**Environment variables:**

| Variable | Description |
|----------|-------------|
| `POCKET_UI_VIEWER_PASSWORD` | Password for viewer role (read-only). The viewer and editor logins are admin tokens: they read every row and every `noSelect` column, but never password hashes or salts. |
| `POCKET_UI_EDITOR_PASSWORD` | Password for editor role (read + write) |
| `ADMIN_SERVICE_TOKEN` | Also accepted as superadmin password. Sent as `Authorization: Bearer <token>` it is a superadmin login, and the CLI uses it to set up the database and apply migrations through the deployed Worker. Use a long random value (`openssl rand -hex 32`). Empty or `not-set` counts as not set (no token login); a value shorter than 12 characters works but logs an error. |

**Cookie behavior:**
- Session cookies expire after 1 hour
- `teeny-pocket-ui-access-token` — signed, httpOnly (auth token)
- `teeny-pocket-ui-user-data` — non-httpOnly (user info for the UI frontend)
- `SameSite: Strict`, `Secure` only on HTTPS

---

## Scaffolds

Pre-built field and trigger definitions importable from `teenybase/scaffolds/fields`. These save boilerplate for common table patterns.

```typescript
import { baseFields, authFields, createdTrigger, updatedTrigger } from 'teenybase/scaffolds/fields'
```

### baseFields

Three fields every table should have: a unique ID, creation timestamp, and update timestamp.

| Field | type | sqlType | usage | Constraints |
|-------|------|---------|-------|-------------|
| `id` | `text` | `text` | `record_uid` | `primary`, `notNull`, `noUpdate` |
| `created` | `date` | `timestamp` | `record_created` | `notNull`, `noInsert`, `noUpdate`, default: `CURRENT_TIMESTAMP` |
| `updated` | `date` | `timestamp` | `record_updated` | `notNull`, `noInsert`, `noUpdate`, default: `CURRENT_TIMESTAMP` |

### authFields

Nine fields for user authentication. Add these alongside `baseFields` on your users table.

| Field | type | sqlType | usage | Constraints |
|-------|------|---------|-------|-------------|
| `username` | `text` | `text` | `auth_username` | `notNull`, `unique` |
| `email` | `text` | `text` | `auth_email` | `notNull`, `unique`, `noUpdate` |
| `email_verified` | `bool` | `boolean` | `auth_email_verified` | `notNull`, `noInsert`, `noUpdate`, default: `false` |
| `password` | `text` | `text` | `auth_password` | `notNull`, `noSelect` (hidden from API) |
| `password_salt` | `text` | `text` | `auth_password_salt` | `notNull`, `noSelect`, `noInsert`, `noUpdate` |
| `name` | `text` | `text` | `auth_name` | `notNull` |
| `avatar` | `file` | `text` | `auth_avatar` | — |
| `role` | `text` | `text` | `auth_audience` | — |
| `meta` | `json` | `json` | `auth_metadata` | — |

### createdTrigger / updatedTrigger

SQL triggers for timestamp management. These are optional — they protect against raw SQL bypassing the API's built-in handling.

```typescript
{
    triggers: [createdTrigger, updatedTrigger],
}
```

| Trigger | Fires | Does |
|---------|-------|------|
| `createdTrigger` | BEFORE UPDATE of `created` | Raises an error if the `created` column is changed. Prevents accidental overwrites. |
| `updatedTrigger` | AFTER UPDATE | Sets `updated` to `CURRENT_TIMESTAMP` when a row changes (only if `updated` wasn't already changed in the same operation). |

---

## Indexes

Indexes improve query performance for frequently filtered or sorted columns.

```typescript
{
    name: 'posts',
    fields: [/* ... */],
    indexes: [
        { fields: 'email', unique: true },           // Single column, unique
        { fields: ['status', 'created'] },            // Composite index
        { fields: 'category', where: { q: "status = 'active'" } },  // Partial index
    ],
}
```

| Property | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `name` | `string` | No | Auto-generated | Index name. Generated from table and column names if omitted. |
| `unique` | `boolean` | No | `false` | Create a UNIQUE index. |
| `fields` | `string \| string[]` | Yes | — | Column(s) to index. String for single column, array for composite. May include collation (e.g., `'name COLLATE NOCASE'`). |
| `where` | `SQLQuery` | No | — | Partial index condition. Only index rows matching this WHERE clause. Format: `{ q: "sql expression" }`. |

**Index on a value inside JSON:** put the expression in `fields`, for example `{ fields: ["metadata ->> '$.recipe.generator'"] }`. SQLite uses it only when the where spells the same expression: `metadata ->> '$.recipe.generator' == 'x'` uses this index; `->` (which returns JSON, not the value) or `json_extract(...)` would need their own index. A string `fields` is split on commas, so use the array form for an expression that contains one.

---

## Triggers

Custom SQL triggers that fire on table events. Use for data integrity rules, computed columns, or audit trails.

```typescript
{
    triggers: [
        createdTrigger,                    // From scaffolds
        updatedTrigger,
        {
            name: 'set_deleted_at',
            seq: 'BEFORE',
            event: 'UPDATE',
            updateOf: 'deleted_by',
            body: sql`UPDATE files SET deleted_at = CURRENT_TIMESTAMP
                       WHERE id = NEW.id
                       AND OLD.deleted_by IS NULL
                       AND NEW.deleted_by IS NOT NULL`,
        },
    ],
}
```

| Property | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `name` | `string` | Yes | — | Trigger name. Must be unique per table. |
| `seq` | `string` | No | — | Timing: `'BEFORE'`, `'AFTER'`, or `'INSTEAD OF'`. |
| `event` | `string` | Yes | — | Event: `'INSERT'`, `'UPDATE'`, or `'DELETE'`. |
| `updateOf` | `string \| string[]` | No | — | Only fire on UPDATE of specific column(s). Only valid when `event` is `'UPDATE'`. |
| `forEach` | `'ROW'` | No | — | Fire once per affected row (SQLite default behavior). |
| `body` | `SQLQuery \| SQLQuery[]` | Yes | — | SQL to execute. Use `sql\`...\`` tagged template. Access `OLD.*` and `NEW.*` for row values. |
| `when` | `SQLQuery` | No | — | Additional condition. Trigger only fires when this evaluates to true. |

---

## Full-Text Search (FTS)

Built on SQLite FTS5. Enables fast text search across specified columns.

```typescript
{
    name: 'posts',
    fields: [/* ... */],
    fullTextSearch: {
        fields: ['title', 'body'],
        tokenize: 'porter',
        contentless: true,
    },
}
```

| Property | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `enabled` | `boolean` | No | `true` | Enable/disable FTS for this table. |
| `fields` | `string[]` | Yes | — | Columns to include in the FTS index. Must exist in the table's `fields`, and must not be hidden (`noSelect`, password, salt): a search over the whole table matches inside every indexed column, so `teeny deploy` refuses a hidden one, and a worker that still has one (deployed another way) refuses a whole-table search (`posts @@ 'x'`) for anyone who can't read that field; column searches still work. |
| `tokenize` | `string` | No | — | FTS5 tokenizer. Options: `'unicode61'` (default), `'ascii'`, `'porter'` (stemming), `'trigram'` (substring matching). |
| `prefix` | `string` | No | — | Prefix index sizes for faster prefix queries. E.g., `'2,3'` indexes 2 and 3 character prefixes. |
| `contentless` | `boolean` | No | `true` | Use content table (the actual table) as backing store rather than duplicating data. Saves storage. |
| `content_rowid` | `string` | No | — | Column to use as rowid for the content table. Must be integer type, cannot have a foreign key. |
| `columnsize` | `0 \| 1` | No | — | Store per-column size info. `1` to store (needed for BM25 ranking), `0` to save space. |
| `detail` | `string` | No | `'full'` | Detail level: `'full'` (all positions), `'column'` (column-level only), `'none'` (minimal). Less detail = smaller index. |


**Exporting a D1 database with FTS:** D1 [can't export a database that has virtual tables](https://developers.cloudflare.com/d1/best-practices/import-export-data/) in a form D1 imports again, so `teeny backup --remote` refuses while FTS tables exist. The FTS index holds nothing that isn't in the table (creating it fills it from the table's rows), so it can be dropped and recreated without losing anything: remove `fullTextSearch` from the config and deploy, export, then add it back and deploy again.

---

## File storage

Fields with `type: 'file'` keep the file in an R2 bucket and its stored name in the column. Without a bucket, an upload answers `400 Failed to run insert query` and a download `500 Failed to get file`; the Worker's log says `No bucket provided`.

1. Add the bucket to `wrangler.jsonc`:

   ```jsonc
   "r2_buckets": [{"binding": "PRIMARY_R2", "bucket_name": "<your-bucket-name>"}]
   ```

2. Pass it to `$Database` as the fourth argument, in `src/index.ts`:

   ```typescript
   const db = new $Database(c, config, new D1Adapter(c.env.PRIMARY_DB), c.env.PRIMARY_R2)
   ```

3. Run `npx wrangler types --env-interface CloudflareBindings`, so that TypeScript knows `c.env.PRIMARY_R2`.

Create the bucket with `npx wrangler r2 bucket create <your-bucket-name>` before the first `deploy --remote`; local development needs nothing more. To upload and download files, see [File Uploads](frontend-guide.md#file-uploads).

The download route (`/api/v1/files/...`) checks no rules: anyone who has a file's link can open it. The stored name has 128 random bits (40 for files stored before 0.1.8), so it can't be guessed. To check access yourself, use `teenyHono`'s `beforeRoute` hook or serve the file from a route of your own; a route of your own doesn't get the headers below, so set them yourself.

Every download is sent with `X-Content-Type-Options: nosniff`, and a file whose type can hold script (HTML, SVG, XML, a list of types, or any type not known to be inert) also with `Content-Security-Policy: sandbox`: it still displays, but nothing in it runs. Images (except SVG), video, audio, fonts, PDF, plain text, CSV, JSON and zip aren't sandboxed.

## Email Configuration

Required for password reset, email verification and email code login.

```typescript
{
    email: {
        from: 'noreply@example.com',
        variables: {
            company_name: 'My App',
            company_url: 'https://myapp.com',
            company_address: '123 Main St',
            company_copyright: '© 2025 My App',
            support_email: 'support@myapp.com',
        },
        mock: false,

        // Choose one provider:
        mailgun: {
            MAILGUN_API_KEY: '$MAILGUN_API_KEY',
            MAILGUN_API_SERVER: 'api.eu.mailgun.net',
        },
        // — or —
        resend: {
            RESEND_API_KEY: '$RESEND_API_KEY',
        },
        // — or — (no API key; uses a Workers binding)
        cloudflare: {
            // binding: 'EMAIL',  // defaults to 'EMAIL'
        },
    },
}
```

Provider precedence is `mailgun > resend > cloudflare` — if more than one is configured, the first set wins.

| Property | Type | Required | Default | Description |
|----------|------|---------|---------|-------------|
| `from` | `string` | Yes | — | Sender email address. |
| `variables` | `object` | Yes | — | Template variables available in all emails. See below. |
| `mock` | `boolean` | No | `false` | Log emails to console instead of sending (recipient, subject and the plain-text body). Useful for development. Also stores the rendered html/text in the `X-Mock-Email` response header, except for emails sent after the response (login codes, password reset), which only appear in the console. |
| `tags` | `string[]` | No | — | Email tags for tracking/filtering in your provider. Ignored by Cloudflare (binding has no tag field). |
| `mailgun` | `object` | No | — | Mailgun provider config. |
| `resend` | `object` | No | — | Resend provider config. |
| `cloudflare` | `object` | No | — | Cloudflare Email Service config. Uses a Workers `send_email` binding instead of an API key. See below. |

#### Template Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `company_name` | Yes | Your company/app name. |
| `company_url` | Yes | Your website URL. |
| `company_address` | Yes | Physical address (CAN-SPAM compliance). |
| `company_copyright` | Yes | Copyright line. |
| `support_email` | Yes | Support email for recipients. |

You can add custom key-value pairs — they'll be available in email templates.

#### Mailgun Options

| Property | Required | Description |
|----------|----------|-------------|
| `MAILGUN_API_KEY` | Yes | API key. Prefix with `$` for env var. |
| `MAILGUN_API_SERVER` | Yes | API server (e.g., `'api.eu.mailgun.net'` for EU). |
| `MAILGUN_API_URL` | No | Custom API URL override. |
| `MAILGUN_WEBHOOK_ID` | No | Webhook ID for delivery tracking. |
| `MAILGUN_WEBHOOK_SIGNING_KEY` | No | Webhook signature verification key. |
| `EMAIL_BLOCKLIST` | No | Comma-separated list of blocked email domains. |

#### Resend Options

| Property | Required | Description |
|----------|----------|-------------|
| `RESEND_API_KEY` | Yes | API key. Prefix with `$` for env var. |
| `RESEND_API_URL` | No | Custom API URL override. |
| `RESEND_WEBHOOK_SECRET` | No | Webhook signature secret. |
| `RESEND_WEBHOOK_ID` | No | Webhook ID. |
| `EMAIL_BLOCKLIST` | No | Comma-separated list of blocked email domains. |

#### Cloudflare Options

Cloudflare Email Service uses a Workers binding instead of API keys. Before first use:

1. Onboard the sending domain: `npx wrangler email sending enable yourdomain.com` and follow the DNS-record prompts.
2. Declare the binding in `wrangler.jsonc`:

   ```jsonc
   {
     "send_email": [
       { "name": "EMAIL" }
       // For a dev guardrail, replace the entry above with the restricted form below
       // (don't add it as a second entry — two bindings with the same `name` collide):
       // { "name": "EMAIL", "allowed_destination_addresses": ["you@example.com"] }
     ]
   }
   ```

3. Set `email.cloudflare` in your teenybase config.

| Property | Required | Description |
|----------|----------|-------------|
| `binding` | No | Name of the `send_email` binding declared in `wrangler.jsonc`. Defaults to `'EMAIL'`. |
| `DISCORD_CF_EMAIL_NOTIFY_WEBHOOK` | No | Discord webhook URL for delivery-failure notifications. |
| `EMAIL_BLOCKLIST` | No | Comma-separated list of blocked email domains. |

Notes:
- The Cloudflare binding has no inbound webhook surface; bounce/delivery telemetry would arrive via separate Email Routing handlers.
- Email tags from `email.tags` or per-send `tags` are silently dropped — the binding does not support them.

#### Plain-text body

Built-in templates (verification, password reset, login code) produce both an html and a plain-text body. The plain text is rendered from paired text templates (`*-text.ts`) under `src/worker/email/templates/`, not stripped from html — this keeps the output clean for terminal clients, screen readers, and spam scoring.

Per-call override via the second argument to `sendActionLink`/`sendActionText`:

```ts
// html-only override (legacy form)
await email.sendActionLink({...}, '<table>...</table>')

// override both
await email.sendActionLink({...}, {
    html: '<table>...</table>',
    text: '{{message_title}}\n{{action_text}}: {{action_link}}',
})
```

Config-level override via `emailTemplates.verification.layoutText` / `emailTemplates.passwordReset.layoutText` / `emailTemplates.loginCode.layoutText` (sibling to `layoutHtml`) on the `auth` extension config.

If you call `email.sendEmail()` directly, pass `text` alongside `html`.

---

## Actions

Server-side logic callable via `POST /api/v1/action/{name}`. See the [Actions Guide](actions-guide.md) for full documentation with examples.

```typescript
{
    actions: [
        {
            name: 'increment_counter',
            params: { amount: 'number' },
            requireAuth: true,
            sql: {
                type: 'UPDATE',
                table: 'counters',
                set: { value: 'value + {:amount}' },
                where: sql`id = 1`,
                returning: ['*'],
            },
        },
    ],
}
```

| Property | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `name` | `string` | Yes | — | Action name. Used in API route: `/api/v1/action/{name}`. |
| `description` | `string` | No | — | Description, shown in OpenAPI docs. Max 1000 characters. |
| `params` | `Record<string, ParamDef>` | No | — | Typed parameters. See [Actions Guide — Parameters](actions-guide.md#parameters). |
| `guard` | `string` | No | — | Expression evaluated before execution. Fails with 403 if false. |
| `requireAuth` | `boolean` | No | `false` | Require authentication. Returns 401 if no valid token. |
| `applyTableRules` | `boolean` | No | `true` | Apply table-level RLS rules in steps mode. |
| `sql` | `object \| object[]` | No* | — | Raw SQL query objects. *Must have either `sql` or `steps`. |
| `steps` | `object \| object[]` | No* | — | Expression-based statements. *Must have either `sql` or `steps`. |

---

## Auth Cookie

Configure cookie-based authentication. When set, teenybase will:

- **Read** the auth token from this cookie in `initAuth()` (on every request, after checking the `Authorization` header)
- **Set** the cookie automatically on OAuth redirect flows (Google One Tap, OAuth callback) and on `login-with-code` (email code login)
- **Delete** the cookie on logout

> **Note:** JSON endpoints (`login-password`, `sign-up`, `refresh-token`) return the token in the response body but do **not** set a cookie. `login-with-code` is the exception: a JSON endpoint that also sets the cookie, so a browser frontend can sign in with a code without server code of its own. To prevent login CSRF it only accepts JSON bodies and sets no cookie on cross-site requests (`Sec-Fetch-Site: cross-site`); a frontend on another origin of the same site needs an explicit CORS config to send it with credentials (see the frontend guide). This is by design — setting `Set-Cookie` on JSON responses breaks CORS with wildcard origins, prevents CDN caching, and causes issues with mobile clients. For SSR routes in your worker, call the auth extension directly (for example, `c.get('$db').table('users').extension('auth').loginWithPassword(...)`) and set the cookie server-side with `setCookie(...)`; do not same-origin `fetch()` your own auth endpoint just to set a cookie.

```typescript
{
    authCookie: {
        name: 'auth_token',
        httpOnly: true,       // default: true — prevents JavaScript access
        secure: true,         // default: true — HTTPS only (set false for local dev)
        sameSite: 'Lax',      // default: 'Lax'
        path: '/',            // default: '/'
        maxAge: 604800,       // optional — cookie lifetime in seconds
        domain: '.example.com', // optional — defaults to current domain
    },
}
```

| Property | Type | Required | Default | Description |
|----------|------|---------|---------|-------------|
| `name` | `string` | Yes | — | Cookie name. |
| `httpOnly` | `boolean` | No | `true` | Prevent JavaScript access. |
| `secure` | `boolean` | No | `true` | Only send over HTTPS. |
| `sameSite` | `string` | No | `'Lax'` | `'Strict'`, `'Lax'`, or `'None'`. |
| `path` | `string` | No | `'/'` | Cookie path. |
| `maxAge` | `number` | No | — | Cookie lifetime in seconds (session cookie if not set). |
| `domain` | `string` | No | — | Cookie domain. |

---

## Auth Providers

Configure external authentication providers — OAuth redirect flows, JWT/Bearer token verification, or both. Use the unified `authProviders` array.

**How it works:**
- **`clientSecret` present** — OAuth redirect flow enabled (authorization code exchange)
- **Known JWKS provider** (e.g., `'google'`, `'supabase'`) **or explicit `jwksUrl`/`secret`** — Bearer token login enabled (via `/auth/login-token`)
- Both can be active on the same provider (e.g., Google supports OAuth redirect AND One Tap bearer tokens)

```typescript
{
    authProviders: [
        // Google (both OAuth redirect + One Tap bearer)
        { name: 'google', clientId: '$GOOGLE_CLIENT_ID', clientSecret: '$GOOGLE_CLIENT_SECRET' },

        // GitHub (OAuth only)
        { name: 'github', clientId: '$GITHUB_CLIENT_ID', clientSecret: '$GITHUB_CLIENT_SECRET' },

        // Supabase (JWT only). aud is checked against 'authenticated' unless clientId says otherwise.
        // Supabase tokens carry no email_verified claim: set trustEmailVerified only if the project has
        // "Confirm email" on (no session before confirmation). Anonymous users are refused.
        { name: 'supabase', issuer: 'https://xyz.supabase.co/auth/v1', secret: '$SUPABASE_JWT_SECRET', trustEmailVerified: true },

        // Custom issuer with HMAC secret. clientId = the aud its tokens carry.
        { issuer: 'https://other.example.com', secret: '$OTHER_SECRET', clientId: 'my-app' },

        // JWKS URL (Auth0, Clerk, Okta, Keycloak, etc.). The token needs an `email` claim.
        {
            issuer: 'https://myapp.auth0.com/',
            jwksUrl: 'https://myapp.auth0.com/.well-known/jwks.json',
            algorithm: 'RS256',
            clientId: '$AUTH0_CLIENT_ID',
        },

        // JWK public key object (RS256/ES256)
        {
            issuer: 'https://auth.myservice.com',
            secret: { kty: 'RSA', n: '...', e: 'AQAB' },
            algorithm: 'RS256',
            clientId: 'my-client-id',
        },

        // Custom OAuth provider (fully manual)
        {
            name: 'custom-provider',
            authorizeUrl: 'https://provider.com/oauth/authorize',
            tokenUrl: 'https://provider.com/oauth/token',
            userinfoUrl: 'https://provider.com/api/userinfo',
            clientId: '$CUSTOM_CLIENT_ID',
            clientSecret: '$CUSTOM_CLIENT_SECRET',
            scopes: ['openid', 'email'],
            mapping: { email: 'email_address', avatar: 'photo_url' },
        },

        // Partial mode: Bearer tokens set auth.email and auth.verified (for email-based rules)
        {
            issuer: 'https://internal-service.example.com',
            secret: '$INTERNAL_SERVICE_SECRET',
            clientId: 'my-app',
            bearerMode: 'partial',
        },

        // Cross-instance teenybase: full mode passes through user/session fields (uid, cid, sid, meta)
        {
            issuer: 'https://other-app.example.com',
            secret: '$OTHER_APP_JWT_SECRET',
            bearerMode: 'full',
        },

        // Admin mode: same as full + trusts the admin flag (only for fully trusted instances)
        {
            issuer: 'https://admin-app.example.com',
            secret: '$ADMIN_APP_JWT_SECRET',
            bearerMode: 'admin',
        },
    ],
}
```

#### Provider Properties

| Property | Type | Required | Default | Description |
|----------|------|---------|---------|-------------|
| `name` | `string` | No | — | Provider name. Built-in presets: `'google'`, `'github'`, `'discord'`, `'linkedin'`, `'supabase'`. Any other string uses manual configuration. |
| `issuer` | `string` | No | — | JWT `iss` claim to trust. Required for JWT/Bearer verification when not using a known preset. |
| `clientId` | `string \| string[]` | For JWT issuers | — | OAuth client ID and/or the JWT `aud`/`azp` value(s) to accept. Prefix with `$` for env var. **Required** (validation error) for every JWT issuer in `'login'`/`'partial'` bearerMode, including the `google` preset: without it a token the issuer made for any other app would sign in here. Not required for `'full'`/`'admin'` issuers (teenybase tokens carry roles in `aud`; checked when set) or the hosted `supabase` preset (defaults to `'authenticated'`). |
| `clientSecret` | `string` | No | — | OAuth client secret. When present, enables OAuth redirect flow. Always use `$` env var in production. |
| `secret` | `string \| JsonWebKey` | No | — | HMAC shared secret, PEM public key string, or JWK public key object for JWT verification. Strings support `$ENV_VAR` syntax. |
| `jwksUrl` | `string` | No | — | JWKS endpoint URL. Keys are fetched and cached (10 min TTL), matched by `kid` header. |
| `algorithm` | `string` | No | Auto-detected | JWT algorithm. Defaults to `'HS256'` for string secrets, `'RS256'` for JWK/JWKS. Auto-detected from JWK `alg` field when present. |
| `bearerMode` | `'login' \| 'partial' \| 'full' \| 'admin'` | No | `'login'` | Controls Bearer token behavior. `'login'` (default): tokens only work via `/auth/login-token`. `'partial'`: sets auth.email/verified for email-based rules. `'full'`: passes user/session fields (id, cid, sid, meta, aud) for cross-instance auth. `'admin'`: same as full + trusts the admin flag. |
| `scopes` | `string[]` | No | Provider default | OAuth scopes to request. |
| `redirectUrl` | `string` | No | — | Frontend URL to redirect after successful OAuth. |
| `authorizeUrl` | `string` | No | Preset | OAuth authorization endpoint (manual providers only). |
| `tokenUrl` | `string` | No | Preset | Token exchange endpoint. |
| `userinfoUrl` | `string` | No | Preset | Userinfo endpoint for fetching profile data. |
| `userinfoHeaders` | `Record<string, string>` | No | — | Additional headers for userinfo request. |
| `userinfoField` | `string` | No | — | Extract nested field from userinfo response (e.g., `'user'` for Discord). |
| `authorizeParams` | `Record<string, string>` | No | — | Additional query params for authorization URL. |
| `mapping` | `object` | No | Defaults | Map provider fields to teenybase user fields. See below. |
| `trustEmailVerified` | `boolean` | No | `false` | When the provider response (OAuth) or the token (JWT issuer) has no verification field, treat the email as verified anyway. An explicit `false` is never overridden. Built-in OAuth `google` and `linkedin` opt in. Set `true` only when you know the provider verifies email before issuing a token. Otherwise the sign-in is rejected with `400 Email not verified`. See [OAuth Guide → Email Verification Trust](oauth-guide.md#email-verification-trust). |

#### Field Mapping

```typescript
mapping: {
    email: 'email',           // Default: 'email'
    name: 'name',             // Default: 'name'
    username: 'login',        // No default
    avatar: 'picture',        // No default
    verified: 'email_verified', // Default: 'email_verified'
}
```

The `verified` mapping reads a truthy/falsy flag from the provider response. Truthy (`true` / `1` / `'true'`) → user marked verified. Falsy → OAuth login rejected. Missing → falls back to `trustEmailVerified` (default `false` → rejected). See [Email Verification Trust](oauth-guide.md#email-verification-trust).

#### What a JWT issuer's token must carry

For `'login'` (the default, `/auth/login-token`) and `'partial'` issuers:

- **`aud` (or `azp`)** matching `clientId`.
- **`email`** (top-level; `user_metadata.email` is ignored because Supabase and Auth0 let users edit it). Users are keyed by email, and `sub` is the provider's own user id (`auth0|123`, `user_2abc`), so it is never used as one. A token without an email claim gets a 401 saying so. Clerk: add `"email": "{{user.primary_email_address}}"` in a JWT template. Auth0: add the claim in an Action, or send the ID token.
- **`email_verified: true`** (or `verified`; `true`, `'true'` and `1` count), unless the issuer has `trustEmailVerified: true`. Unverified tokens are rejected with 400 and never create or sign in to an account.

`'full'`/`'admin'` issuers take teenybase's own token format (from another teenybase instance): `sub` is the email and `verified` the verification flag.

#### Two ways to provide the JWT verification key:
- **`secret`** — HMAC shared secret string (`$ENV_VAR` supported), PEM public key string, or JWK public key object
- **`jwksUrl`** — JWKS endpoint URL to auto-fetch and cache public keys (standard for Auth0, Clerk, Okta, etc.)

See the [OAuth Guide](oauth-guide.md) for provider-specific setup instructions.

---

## `database`

Selects the backend and carries connection info. Optional — omitting the field is equivalent to `{type: 'd1-binding', binding: 'PRIMARY_DB'}`.

### Shape

| field | type | required when | notes |
|---|---|---|---|
| `type` | `'d1-binding' \| 'libsql' \| 'd1-http' \| 'd1-rest' \| string` | always | Adapter kind. Custom types are allowed; ship your own `*Extension`. |
| `binding` | `string` | `type === 'd1-binding'` | Wrangler D1 binding name (worker env key). |
| `url` | `string` | `type` is `'libsql'` or `'d1-http'` | Endpoint URL. Supports `$VAR_NAME` env interpolation. |
| `authToken` | `string` | optional | Bearer token. Supports `$VAR_NAME`. |
| `cloudflare` | `{accountId, databaseId, apiToken}` | `type === 'd1-rest'` | Cloudflare REST API credentials. Each field supports `$VAR_NAME`. |

### Adapters

> [!WARNING]
> Only `d1-binding` is supported end to end: the CLI (`teeny generate`, `teeny deploy`, `teeny dev`) and the migration flow assume a Cloudflare D1 binding, and teenybase runs only on Cloudflare Workers. `d1-rest`, `libsql` and `d1-http` are experimental, unsupported runtime adapters, only covered by tests against mock servers.

- **`d1-binding`** (built-in, zero-config default) — uses the wrangler D1 binding from the worker env.
- **`d1-rest`** (experimental) — talks to the Cloudflare D1 REST API. Requires the `D1RestExtension` to be imported and registered.
- **`libsql`** (experimental) — a libSQL server over HTTP. Requires the `LibsqlExtension`.
- **`d1-http`** (experimental) — a server exposing a D1-compatible HTTP API. Requires the `D1HttpExtension`.

The non-default adapter extensions (`D1RestExtension`, `LibsqlExtension`, `D1HttpExtension`) are exported from `teenybase/worker` and must be passed to `db.registerExtension()`.

### Example — d1-binding (default)

```ts
database: {type: 'd1-binding', binding: 'PRIMARY_DB'}
```

### Example — libsql (experimental)

```ts
database: {type: 'libsql', url: '$LIBSQL_URL', authToken: '$LIBSQL_TOKEN'}
```

### Example — d1-http (experimental)

```ts
database: {type: 'd1-http', url: '$SQLITE_URL', authToken: '$SQLITE_TOKEN'}
```

### Example — d1-rest

```ts
database: {
    type: 'd1-rest',
    cloudflare: {
        accountId: '$CF_ACCOUNT_ID',
        databaseId: '$D1_DATABASE_ID',
        apiToken: '$CF_D1_EDIT_TOKEN',
    },
}
```

---

## How JWT Signing Works

Teenybase uses a **double-secret** approach for table auth tokens. The actual signing key is the global `jwtSecret` concatenated with the table-level `jwtSecret`:

```
signing_key = global_jwtSecret + table_jwtSecret
```

This means:
- **Changing the global secret** invalidates all tokens across all tables
- **Changing a table's secret** only invalidates that table's tokens
- **Both secrets must be present** for table auth tokens to sign and verify correctly
- **Tokens without a table claim** (e.g. admin tokens) use only the global secret

```typescript
// teenybase.ts
export default {
    jwtSecret: '$JWT_SECRET',           // global — part of every signing key
    tables: [{
        name: 'users',
        extensions: [{
            name: 'auth',
            jwtSecret: '$JWT_SECRET_USERS',  // table — combined with global
            // actual signing key = JWT_SECRET + JWT_SECRET_USERS
        }],
    }],
}
```

Use different `$ENV_VAR` names for the global and each table secret. This way, rotating one table's secret doesn't affect other tables.

---

## Environment Variable Resolution

Any string value prefixed with `$` is resolved from environment variables at runtime. This keeps secrets out of your config file.

```typescript
jwtSecret: '$JWT_SECRET',    // Resolves to the value of JWT_SECRET env var
```

- **Local dev:** Read from `.dev.vars` file in your project root
- **Production:** Read from Cloudflare Worker secrets (upload via `teeny secrets --remote --upload` from `.prod.vars`)

**Example `.dev.vars`:**

```
JWT_SECRET=my-local-dev-secret-change-in-production
GOOGLE_CLIENT_ID=1234567890.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-xxxxxxxx
MAILGUN_API_KEY=key-xxxxxxxx
```

---

## Debug Flags (`RESPOND_WITH_ERRORS`, `RESPOND_WITH_QUERY_LOG`)

Two worker vars control how much detail an error response carries. Both are **off unless set to `"true"`** (or `"1"`). An unset var means off.

| Var | When `"true"` | Default |
|-----|---------------|---------|
| `RESPOND_WITH_ERRORS` | Error responses include `data` (the SQLite message, per-column constraint errors, parse-error details), zod `issues`, and raw error messages for non-HTTP errors. Login endpoints also return the real validation error instead of the generic "Invalid username or password". | off |
| `RESPOND_WITH_QUERY_LOG` | Error responses include `queries` (the SQL log of the request). Together with `RESPOND_WITH_ERRORS`, a failed statement also comes back as `data.input`, the rendered SQL. Also enables the admin-only `/explain/*` route used by `teeny exec --explain`. | off |

With both off, a failed request returns only `code` and `message` (plus field-level `data` for zod validation errors and for a taken email/username on sign-up). Generated SQL, bound values and internal error messages stay in the server log (`teeny logs`).

Even with both flags on, literal values written to password hash and salt columns, `noSelect` columns and `password`-type fields are rendered as `'***'` in `data.input` and `queries` (they are still bound to SQLite normally). Values computed by an SQL expression (for example `set: {col: "lower('x')"}`) are not redacted, so keep the flags off wherever real secrets are written.

**Never enable either flag in production.** `teeny init` writes `"RESPOND_WITH_ERRORS": "false"` into `wrangler.jsonc`. To see error details while developing locally, set it in `.dev.vars`, which only `teeny dev` / local mode reads and which overrides `wrangler.jsonc` vars:

```
# .dev.vars (local only)
RESPOND_WITH_ERRORS=true
RESPOND_WITH_QUERY_LOG=true
```

> **Upgrading from 0.0.x:** `RESPOND_WITH_ERRORS` used to default to on when unset, and older scaffolds set it to `"true"` in `wrangler.jsonc`. Error responses also used to include the rendered SQL statement, including the password hash and salt on a failed sign-up. Set `"RESPOND_WITH_ERRORS": "false"` (or remove the var) in your `wrangler.jsonc` and move any `"true"` into `.dev.vars`.

---

## Observability (wrangler.jsonc)

The `observability` block in `wrangler.jsonc` enables Cloudflare Workers Logs — stored for 7 days on paid plans, 3 days on free. Generated by `teeny init` with sensible defaults:

```jsonc
"observability": {
    "enabled": true,
    "logs": {
        "invocation_logs": true,
        "head_sampling_rate": 1
    }
}
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `enabled` | boolean | `true` | Master switch for Workers Logs |
| `logs.invocation_logs` | boolean | `true` | Log automatic invocation data (request/response metadata) |
| `logs.head_sampling_rate` | number | `1` | Fraction of requests to log (1 = 100%, 0.01 = 1%) |

Stream logs via `teeny logs` (needs `CLOUDFLARE_API_TOKEN`, not just `wrangler login`) — see [CLI Reference](cli.md#logs-name).

> **Note:** This is a wrangler.jsonc setting, not a `teenybase.ts` setting. It controls Cloudflare platform-level logging, not application-level config.

---

[Back to README](../README.md) | [Actions Guide](actions-guide.md) | [API Endpoints](api-endpoints.md) | [Getting Started](getting-started.md)
