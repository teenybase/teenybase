import {$DatabaseRaw} from './$DatabaseRawImpl'
import {D1Query} from '../sql/build/d1'
import type {DBMigration} from './migrationHelper'

export class InternalKV/*<T extends $Env = $Env>*/ {
    private readonly tn: string
    constructor(protected readonly db: $DatabaseRaw, readonly tableName = '_ddb_internal_kv') {
        this.tn = `"${tableName}"`
    }

    // Pure entry-build: single source of truth for the name/sql/revert triple.
    // setup() runs + returns it; preview endpoints can call this without side effects.
    // Fixed 00000 prefix reserves an infra slot distinct from user migrations (≥ 10000).
    previewEntry(version: number): Omit<DBMigration, 'id'> | null {
        if (version < 0) return null
        const sql = `CREATE TABLE IF NOT EXISTS ${this.tn} (key TEXT PRIMARY KEY, value TEXT NOT NULL, expiry INTEGER NULL)`
        return {
            name: '00000_create_internal_kv.sql',
            sql,
            sql_revert: `DROP TABLE IF EXISTS ${this.tn}`,
        }
    }

    /**
     * Second infra entry: a partial index on `expiry` (only rows that expire), so {@link deleteExpired} doesn't scan the
     * table. Its own name, since an applied entry's SQL can't change (`00000` is recorded in `_db_migrations`).
     */
    previewIndexEntry(version: number): Omit<DBMigration, 'id'> | null {
        if (version < 0) return null
        const index = `"idx${this.tableName}_expiry"`
        return {
            name: '00002_internal_kv_expiry_index.sql',
            sql: `CREATE INDEX IF NOT EXISTS ${index} ON ${this.tn} (expiry) WHERE expiry IS NOT NULL`,
            sql_revert: `DROP INDEX IF EXISTS ${index}`,
        }
    }

    async setup(version: number): Promise<Omit<DBMigration, 'id'>[]> {
        const entries = [this.previewEntry(version), this.previewIndexEntry(version)].filter((e): e is Omit<DBMigration, 'id'> => !!e)
        for (const entry of entries) await this.db.rawSQL({q: entry.sql, v: []}).run()
        return entries
    }

    /**
     * Deletes up to `limit` rows whose expiry has passed (sessions, verification and reset tokens, login codes and
     * their markers are never deleted otherwise; every read already ignores them). Returns how many were deleted. Uses
     * the expiry index from {@link previewIndexEntry}; call it from a cron or an admin route, repeating while it returns
     * `limit`.
     */
    async deleteExpired(limit = 1000): Promise<number> {
        if (!Number.isInteger(limit) || limit <= 0) throw new Error(`InternalKV.deleteExpired: limit must be a positive integer, got ${limit}`)
        // Setup only runs on deploys that change the config, so an upgraded project may not have the index yet:
        // create it here (a no-op once it exists), in the same batch as the delete.
        const index = this.previewIndexEntry(0)!
        const q = `DELETE FROM ${this.tn} WHERE key IN (SELECT key FROM ${this.tn} WHERE expiry IS NOT NULL AND expiry <= unixepoch(CURRENT_TIMESTAMP) LIMIT ${limit}) RETURNING 1 AS d`
        const res = await this.db.rawSQLTransaction<{d: number}>([{q: index.sql, v: []}, {q, v: []}]).run()
        return res?.[1]?.length ?? 0
    }

    async get<T extends string|number = string>(key: string, field?: string) {
        const rnd = '_' + Math.random().toString(36).substring(7)
        const q = `SELECT (${field || 'value'}) as ${rnd} FROM ${this.tn} WHERE key = ? AND (expiry IS NULL OR expiry > unixepoch(CURRENT_TIMESTAMP))`
        const res = await this.db.rawSQL<any>({q, v: [key]}).run()
        return res?.[0] ? res[0][rnd] as T : null
    }

    // Returns the SELECT as a D1Query so callers can batch reads.
    // Column alias is `value` for direct row-shape consumption.
    getQuery(key: string, field = 'value'): D1Query {
        return {
            q: `SELECT ${field} AS value FROM ${this.tn} WHERE key = ? AND (expiry IS NULL OR expiry > unixepoch(CURRENT_TIMESTAMP))`,
            v: [key],
        }
    }

    // One SELECT for several keys, rows `{key, value}` (missing/expired keys have no row). A single
    // statement reads one snapshot, as a batch would, and also runs where batches can't: the CLI's
    // direct D1 path (issues/open/cli-direct-d1-batch-unsupported.md). See MigrationHelperRaw.dbSettings.
    getManyQuery(keys: string[]): D1Query {
        if (!keys.length) throw new Error('getManyQuery: no keys')
        return {
            q: `SELECT key, value FROM ${this.tn} WHERE key IN (${keys.map(() => '?').join(', ')}) AND (expiry IS NULL OR expiry > unixepoch(CURRENT_TIMESTAMP))`,
            v: keys,
        }
    }

    // CAS verify statement: succeeds when `key`'s current value matches `expected`
    // (stored as TEXT, so numbers are coerced via String()). On mismatch, json() on a
    // non-JSON literal raises "malformed JSON" → SQLite aborts the enclosing
    // rawSQLTransaction batch. `expected === null` checks "row does not exist" via
    // SQL-level IS NULL — no sentinel string required.
    casVerifyQuery(key: string, expected: string | number | null): D1Query {
        const match = expected === null ? 'IS NULL' : '= ?'
        return {
            q: `SELECT json(CASE WHEN (SELECT value FROM ${this.tn} WHERE key = ?) ${match} THEN '{}' ELSE 'version_conflict' END)`,
            v: expected === null ? [key] : [key, String(expected)],
        }
    }

    async pop<T extends string|number = string>(key: string, field?: string) {
        const rnd = '_' + Math.random().toString(36).substring(7)
        const q = `DELETE FROM ${this.tn} WHERE key = ? AND (expiry IS NULL OR expiry > unixepoch(CURRENT_TIMESTAMP)) RETURNING (${field || 'value'}) as ${rnd}`
        const res = await this.db.rawSQL<any>({q, v: [key]}).run()
        return res?.[0] ? res[0][rnd] as T : null
    }

    async get2<T>(key: string, ...fields: string[]) {
        const q = `SELECT value, expiry, ${fields.join(', ')} FROM ${this.tn} WHERE key = ? AND (expiry IS NULL OR expiry > unixepoch(CURRENT_TIMESTAMP))`
        const res = await this.db.rawSQL<{ value: string, expiry?: number } & T>({q, v: [key]}).run()
        return res?.[0] || null
    }

    async set(key: string, value: string | { sql: string }, expiryOffsetSeconds?: number) {
        return this.db.rawSQL(this.setQuery(key, value, expiryOffsetSeconds)).run()
    }

    setQuery(key: string, value: string | { sql: string }, expiryOffsetSeconds?: number) {
        const s = typeof value !== 'string'
        if(expiryOffsetSeconds !== undefined && (typeof expiryOffsetSeconds !== 'number' || isNaN(expiryOffsetSeconds))) {
            expiryOffsetSeconds = 1 // expire in 1 sec(for temp data)
        }
        const q = `INSERT OR REPLACE INTO ${this.tn} (key, value, expiry) VALUES (?, ${s ? value.sql || "''" : "?"}, ${expiryOffsetSeconds ? `unixepoch(CURRENT_TIMESTAMP) + ${expiryOffsetSeconds}` : 'NULL'})`
        const b = [key]
        if(!s) b.push(value)
        return {q, v: b} as D1Query
    }

    async setMultiple(data: Record<string, (string | { sql: string })>, expiryOffsetSeconds?: number) {
        const qs = [] as string[]
        const b = []
        if(expiryOffsetSeconds !== undefined && (typeof expiryOffsetSeconds !== 'number' || isNaN(expiryOffsetSeconds))) {
            expiryOffsetSeconds = 1 // expire in 1 sec(for temp data)
        }
        const expiry = expiryOffsetSeconds ? `unixepoch(CURRENT_TIMESTAMP) + ${expiryOffsetSeconds}` : 'NULL'
        for (const [key, value] of Object.entries(data)) {
            const s = typeof value !== 'string'
            qs.push(`(?, ${s ? value.sql || "''" : "?"}, ${expiry})`)
            b.push(key)
            if(!s) b.push(value)
        }
        const q = `INSERT OR REPLACE INTO ${this.tn} (key, value, expiry) VALUES ${qs.join(', ')}`
        return this.db.rawSQL({q, v: b}).run()
    }

    async remove(key: string) {
        const q = `DELETE FROM ${this.tn} WHERE key = ?`
        await this.db.rawSQL({q, v: [key]}).run()
    }

    async removeByPrefix(prefix: string, exceptKey?: string) {
        const like = prefix.replace(/[%_\\]/g, '\\$&') + '%'
        if (exceptKey) {
            const q = `DELETE FROM ${this.tn} WHERE key LIKE ? ESCAPE '\\' AND key != ?`
            await this.db.rawSQL({q, v: [like, exceptKey]}).run()
        } else {
            const q = `DELETE FROM ${this.tn} WHERE key LIKE ? ESCAPE '\\'`
            await this.db.rawSQL({q, v: [like]}).run()
        }
    }

    async setSql(key: string, value: string, expiryOffsetSeconds?: number) {
        return await this.set(key, {sql: value}, expiryOffsetSeconds)
    }

    /**
     * Atomically writes `key` only if it does not exist or has expired. Returns true when this call wrote it.
     * A single UPSERT statement, so two concurrent callers can never both get `true` for a live key.
     * Used as a "once per interval" lock (e.g. one login-code email per address per interval).
     */
    async claim(key: string, value: string, expiryOffsetSeconds: number): Promise<boolean> {
        const ttl = this._ttl(expiryOffsetSeconds)
        const q = `INSERT INTO ${this.tn} (key, value, expiry) VALUES (?, ?, unixepoch(CURRENT_TIMESTAMP) + ${ttl})
ON CONFLICT(key) DO UPDATE SET value = excluded.value, expiry = excluded.expiry
WHERE ${this.tn}.expiry IS NOT NULL AND ${this.tn}.expiry <= unixepoch(CURRENT_TIMESTAMP)
RETURNING key`
        const res = await this.db.rawSQL<{key: string}>({q, v: [key, value]}).run()
        return !!res?.length
    }

    /**
     * Fixed-window counter: atomically adds 1 to the counter at `key` and returns the new count.
     * The window starts at the first hit and lasts `windowSeconds`; the first hit after it ends starts a new window at 1.
     * One UPSERT statement, so concurrent hits are all counted.
     */
    async incrementCounter(key: string, windowSeconds: number): Promise<number> {
        const ttl = this._ttl(windowSeconds)
        const expired = `${this.tn}.expiry IS NOT NULL AND ${this.tn}.expiry <= unixepoch(CURRENT_TIMESTAMP)`
        // SET expressions are evaluated against the row as it was before the update, so both CASEs see the old expiry.
        const q = `INSERT INTO ${this.tn} (key, value, expiry) VALUES (?, '1', unixepoch(CURRENT_TIMESTAMP) + ${ttl})
ON CONFLICT(key) DO UPDATE SET
value = CASE WHEN ${expired} THEN '1' ELSE CAST(CAST(${this.tn}.value AS INTEGER) + 1 AS TEXT) END,
expiry = CASE WHEN ${expired} THEN excluded.expiry ELSE ${this.tn}.expiry END
RETURNING CAST(value AS INTEGER) AS count`
        const res = await this.db.rawSQL<{count: number}>({q, v: [key]}).run()
        const count = res?.[0]?.count
        if (typeof count !== 'number') throw new Error('InternalKV.incrementCounter: no row returned')
        return count
    }

    /**
     * Atomically increments the numeric JSON field at `path` (e.g. `'$.a'`) of a live (unexpired) JSON value,
     * but only while that field is below `limit`. Returns the updated value, or null when the key is missing,
     * expired or already at the limit. A missing field counts as 0. The expiry is left unchanged.
     */
    async incrementJsonField(key: string, path: string, limit: number): Promise<string | null> {
        const q = `UPDATE ${this.tn} SET value = json_set(value, ?, COALESCE(json_extract(value, ?), 0) + 1)
WHERE key = ? AND (expiry IS NULL OR expiry > unixepoch(CURRENT_TIMESTAMP)) AND json_valid(value) AND COALESCE(json_extract(value, ?), 0) < ?
RETURNING value`
        const res = await this.db.rawSQL<{value: string}>({q, v: [path, path, key, path, limit]}).run()
        return res?.[0]?.value ?? null
    }

    /**
     * Deletes a live (unexpired) JSON value only if its field at `path` equals `expected`. Returns true when a row was deleted.
     * Lets a caller consume exactly the value it read: if the key was replaced in between, nothing is deleted.
     */
    async removeIfJsonField(key: string, path: string, expected: string | number): Promise<boolean> {
        const q = `DELETE FROM ${this.tn} WHERE key = ? AND (expiry IS NULL OR expiry > unixepoch(CURRENT_TIMESTAMP)) AND json_valid(value) AND json_extract(value, ?) = ? RETURNING key`
        const res = await this.db.rawSQL<{key: string}>({q, v: [key, path, expected]}).run()
        return !!res?.length
    }

    /** Validates a TTL that is interpolated into SQL: a positive integer number of seconds. */
    private _ttl(seconds: number) {
        if (!Number.isInteger(seconds) || seconds <= 0) throw new Error(`InternalKV: expiry must be a positive integer number of seconds, got ${seconds}`)
        return seconds
    }

}
