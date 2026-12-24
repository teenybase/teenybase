# API Endpoints

All endpoints are under `/api/v1/`. Table routes are at `/api/v1/table/{table}/`.

For JavaScript examples of every operation, see the [Frontend Guide](frontend-guide.md). Your running server also has interactive docs at `/api/v1/doc/ui` (Swagger UI).

## Database Level

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Health check |
| `/doc` | GET | OpenAPI 3.1.0 JSON spec (requires `OpenApiExtension`; default in `teeny init`) |
| `/doc/ui` | GET | Swagger UI (requires `OpenApiExtension`; default in `teeny init`) |
| `/pocket/` | GET | Admin panel UI (requires `PocketUIExtension`; default in `teeny init`) |
| `/settings` | GET | Database settings (admin) |
| `/setup-db` | POST | Initialize database (superadmin) |
| `/migrations` | GET/POST | List or apply migrations (superadmin) |
| `/files/{table}/{rid}/{path}` | GET | Download a file from R2. `{path}` is the value of the file field. Checks no rules. Sent with `nosniff`; types that can hold script are sandboxed (CSP) |
| `/action/{name}` | POST | Execute an action |
| `/auth/logout` | POST | Clear the auth cookie (top-level; distinct from per-table `/table/{t}/auth/logout`) |
| `/explain/*` | GET | Admin dry-run for any API route. Requires admin auth + `RESPOND_WITH_QUERY_LOG` env var enabled. Routes the path under `/explain/` as if executing but in `dryRunMode`, returning `{logs, result}` where `logs` is the captured SQL/storage actions. Used by `teeny exec --explain`. |

## Table CRUD

All CRUD endpoints respect row-level security rules defined in your config.

### INSERT — `POST /table/{t}/insert`

```json
{
  "values": { "title": "Hello", "body": "World" },
  "returning": "*"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `values` | object or object[] | Yes | Field values. Array for batch insert; every row must set the same fields (use `null` where a row has no value), otherwise 400 naming the row and field. Number and yes/no fields take numbers, booleans, or text that is one (`"5"`, `"true"`); empty text is NULL, other text (including a checkbox's default `"on"`) is a 400, and so is number text too large to store (past ~1.8e308, or plain digits between 2^53 and 2^63 in a column that isn't REAL). |
| `returning` | string or string[] | No | Fields to return. `"*"` for all. **Without this, response is empty.** A value inside JSON needs a name, as in `select`: `metadata ->> '$.status' => status`. |
| `or` | string | No | Conflict handling: `"IGNORE"`, `"REPLACE"`, `"ABORT"`, `"FAIL"`, `"ROLLBACK"`. `"REPLACE"` is admin-only on tables with rules (see below). |

**Common mistake:** Sending `{"title": "x"}` without the `values` wrapper: the request fails with 400 `Error parsing INSERT data` (with `RESPOND_WITH_ERRORS`, the detail says `Insert query must have either values or expr`).

### SELECT — `GET/POST /table/{t}/select`

**GET** with query params:
```
/table/{t}/select?where=published == true&order=-created&limit=10&select=id,title
```

**POST** with JSON body:
```json
{
  "where": "published == true",
  "order": "-created",
  "limit": 10,
  "select": "id,title"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `where` | string | No | Filter expression (e.g., `author_id == 'abc'`, `published == true & title != null`) |
| `order` | string or string[] | No | Sort: `"-created"` (DESC), `"+title"` (ASC), `"created DESC"`. Comma-separated or array for multiple. |
| `sort` | string or string[] | No | Alias for `order` (common API convention) |
| `limit` | number | No | Max records to return, a whole number. Without it, every matching row, unless the config sets `defaultLimit` or `maxLimit` (a larger `limit` is lowered to `maxLimit`) |
| `offset` | number | No | Skip N records (pagination), a whole number |
| `select` | string or string[] | No | Fields to return: `"id,title,created"` or `["id", "title"]`. Without it, every readable field except those marked `omitByDefault`; on a table with `selectAll: false`, only the primary key (and `*` is refused). A value inside JSON needs a name: `metadata ->> '$.status' => status` (without `=> name` it's a 400). |
| `distinct` | boolean | No | Deduplicate results |
| `group` | string or string[] | No | Group by fields |

Returns: array of records.

### LIST — `GET/POST /table/{t}/list`

Same parameters as SELECT, plus `skipTotal=true` to skip the second query that counts every matching row (`total` is then `-1`; pages after the first rarely need it). Returns `{ items: [...], total: number }`.

### VIEW — `GET /table/{t}/view/{id}`

No body. Returns single record or 404.

Optional query params: `select` (field filter), `where` (additional filter: it can only narrow, the record must still match the id).

### UPDATE — `POST /table/{t}/update`

```json
{
  "where": "author_id == 'abc123'",
  "setValues": { "published": true },
  "returning": "*"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `where` | string | **Yes** | Filter expression — which rows to update |
| `setValues` | object | No | Field→value pairs. Number and yes/no fields take numbers, booleans, or text that is one (`"5"`, `"true"`); empty text is NULL, other text (including a checkbox's default `"on"`) is a 400, and so is number text too large to store (past ~1.8e308, or plain digits between 2^53 and 2^63 in a column that isn't REAL). |
| `set` | object | No | Field→SQL expression pairs (e.g., `{ "count": "count + 1" }`). On number and yes/no fields the result is cast with `CAST(… AS NUMERIC)` before the rules run: text from an expression that isn't a number becomes its leading number or 0. A plain quoted value (`"'5'"`) is checked like a `setValues` value. |
| `returning` | string or string[] | No | Fields to return. A value inside JSON needs a name, as in `select`: `metadata ->> '$.status' => status`. |
| `or` | string | No | Conflict handling, same values as INSERT. `"REPLACE"` is admin-only on tables with rules. |

**`REPLACE` and rules:** SQLite resolves an `OR REPLACE` conflict (primary key or unique column) by deleting the existing row, and that delete never goes through `deleteRule` or `updateRule`. So on a table with a `rules` extension, a non-admin request that uses `REPLACE` (including EDIT with `or=INSERT`) gets **403**, unless `deleteRule` is `'true'` (no trigger on that event, never on auth tables). Admin requests and `public: true` tables are not affected. For a rule-safe "create or update", see [User Preferences (Upsert)](recipes.md#user-preferences-upsert).

### EDIT — `POST /table/{t}/edit/{id}`

```json
{ "title": "Updated Title" }
```

Body is **bare fields** — NOT wrapped in `setValues`. The endpoint wraps it internally.

| Param | Where | Description |
|-------|-------|-------------|
| Body fields | JSON body | Field→value pairs to update. Number and yes/no fields take numbers, booleans, or text that is one (`"5"`, `"true"`); empty text is NULL, other text (including a checkbox's default `"on"`) is a 400, and so is number text too large to store (past ~1.8e308, or plain digits between 2^53 and 2^63 in a column that isn't REAL). |
| `returning` | Query param | Fields to return (defaults to UID field). A value inside JSON needs a name, as in `select`: `metadata ->> '$.status' => status`. |
| `or` | Query param | `"INSERT"`: insert the record with this ID if it doesn't exist, replace it if it does (`INSERT OR REPLACE`). Admin-only on tables with rules unless `deleteRule` is `'true'` (no trigger on that event, never on auth tables) (403 otherwise). |

### DELETE — `POST /table/{t}/delete`

```json
{
  "where": "id == 'abc123'",
  "returning": "*"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `where` | string | **Yes** | Filter expression — which rows to delete |
| `returning` | string or string[] | No | Return deleted records. A value inside JSON needs a name, as in `select`: `metadata ->> '$.status' => status`. |

## Authentication

Available when a table has the `auth` extension. See the [Frontend Guide](frontend-guide.md) for complete auth flow examples.

### Sign Up — `POST /table/{t}/auth/sign-up`

```json
{
  "username": "testuser",
  "email": "test@example.com",
  "password": "mypassword",
  "passwordConfirm": "mypassword",
  "name": "Test User"
}
```

Body is bare fields matching the auth table schema. Returns `{ token, refresh_token, record }`. `passwordConfirm` is required (and must match) when the auth extension sets `passwordConfirmSuffix: 'Confirm'`, as the `with-auth` scaffold does; without that option, omit it.

### Login — `POST /table/{t}/auth/login-password`

```json
{
  "identity": "test@example.com",
  "password": "mypassword"
}
```

The `identity` field accepts email or username. Returns `{ token, refresh_token, record }`.

### Email Code Login

Passwordless login with a one-time code sent by email. Available when the auth extension sets `emailCode: {enabled: true}` (see [config-reference.md](config-reference.md#auth-extension-tableauthextensiondata)) and an email provider is configured. The body key is the name of your `auth_email` field (`email` in the scaffolds).

**Request a code — `POST /table/{t}/auth/request-login-code`**

```json
{ "email": "test@example.com" }
```

Returns `200 { "sent": true }` for any valid email, whether or not an account exists. The code is emailed only if the account exists, or to any address when `emailCode.signUp` is `true`. A request inside `emailCode.resendInterval` (default 60 s) of the previous one also returns `200 { "sent": true }` but sends nothing; the previous code stays valid. Other responses: `400` for an invalid or blocklisted email, `500` when no email provider is configured (`Email not configured` / `Email provider not configured`). teenybase has no per-IP limit on this route: put a [Cloudflare rate-limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/) in front of it (see [security](security.md)).

**Log in — `POST /table/{t}/auth/login-with-code`**

```json
{ "email": "test@example.com", "code": "042917" }
```

The body must be JSON (`Content-Type: application/json`, otherwise `415`): this route can set a cookie, and HTML forms cannot send JSON, so another site cannot post a form that logs your visitors into its own account. Send `code` as a string (it can start with `0`). Returns the same body as `login-password`, `{ token, refresh_token, record }`, with `email_verified` set to `true`, and also sets the auth cookie when [`authCookie`](config-reference.md#auth-cookie) is configured, except on requests the browser marks `Sec-Fetch-Site: cross-site` (those get the tokens in the body only). With `emailCode.signUp: true` the first login for an address creates the account. Every failure (wrong, expired, already used or replaced code, attempts used up, no account) returns `400 { "message": "Invalid or expired code" }`; after `emailCode.maxAttempts` wrong guesses the code is deleted and a new one must be requested.

With `emailCode.maxDailyFailures` set, every code attempt for an address is counted for 24 hours (a successful login clears the count); past the cap, every attempt for that address gets the same `400 Invalid or expired code`, even with the right code.

### Other Auth Endpoints

| Endpoint | Method | Body | Description |
|----------|--------|------|-------------|
| `/auth/refresh-token` | POST | `{ "refresh_token": "..." }` + `Authorization` header | Refresh an expired token |
| `/auth/change-password` | POST | `{ "password": "new", "passwordCurrent": "old" }` (plus `passwordConfirm` when `passwordConfirmSuffix` is set) | Change password (requires auth with a verified email). `passwordCurrent` is required unless `passwordCurrentSuffix: ''`. Only the password is written; any other field in the body is ignored. Ends the user's other sessions. |
| `/auth/request-password-reset` | POST | `{ "email": "..." }` | Request a password reset email. Always `200 { "success": true }` for a valid email, account or not; the email goes out after the response, to existing accounts only, at most once per `passwordResetEmailDuration` |
| `/auth/confirm-password-reset` | POST | `{ "token": "...", "password": "new" }` (plus `passwordConfirm` when `passwordConfirmSuffix` is set) | Confirm reset with token. Signs the user in and ends their other sessions. |
| `/auth/request-verification` | POST | `{ "email": "..." }` | Request email verification |
| `/auth/confirm-verification` | POST | `{ "token": "..." }` | Confirm email with token |
| `/auth/request-login-code` | POST | `{ "email": "..." }` | Email a one-time login code ([details](#email-code-login)) |
| `/auth/login-with-code` | POST | `{ "email": "...", "code": "123456" }` | Log in with the code ([details](#email-code-login)) |
| `/auth/login-token` | POST | — (uses `Authorization` header) | Login with an external JWT from an issuer in `authProviders`. The token needs `aud` = the issuer's `clientId`, an `email` claim and `email_verified: true` (or the issuer `trustEmailVerified: true`). 401 with the reason when the token is refused (unknown issuer, bad signature, wrong audience, no email claim); 400 when the email isn't verified. |
| `/auth/google-login` | POST | form-encoded; see [Google One Tap docs](https://developers.google.com/identity/gsi/web/guides/overview) | Google One Tap callback. Verifies the Google credential + CSRF, creates a session. Called by the Google JS library, not by application code. |
| `/auth/oauth/{provider}` | GET | — | Start OAuth flow (Google, GitHub, Discord, LinkedIn) |
| `/auth/oauth/{provider}/callback` | GET | — | OAuth callback |
| `/auth/logout` | POST | — (uses `Authorization` header) | Logout (invalidates session) |

### Authenticated Requests

Add `Authorization: Bearer <token>` header to any request that needs auth context (for rules like `auth.uid == id`).
