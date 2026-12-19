import {DatabaseSettings} from "../../types/config";
import {TableData} from "../../types/table";
import {dropTable} from "./dropTable";
import {alterTable} from "./alterTable";
import {createTable} from "./createTable";
import { validateSettingsChange } from '../../types/config/validateSettingsChange';
import {z} from 'zod'
import {formatZodError} from '../../utils/zod'

// User migrations start at 10000. The 0–9999 band is reserved for infra migrations recorded
// by $Database.setup (kv=00000, identities=00001, kv expiry index=00002, extension-owned=0000x). Sorting _db_migrations
// by name therefore always puts infra before user migrations on replay.
export const USER_MIGRATION_START = 10000

// Compute the next user-band prefix from an existing migrations list. Assumes `migrations`
// is in id-order (as returned by MigrationHelperRaw.list) so the last matching row is the
// highest-numbered one. Rows outside the user band (infra, or non-NNNNN_ names) are ignored.
export function nextUserIndex(migrations: { name: string }[]): number {
    const userRows = migrations.filter(m => {
        const n = parseInt(String(m.name).split('_')[0], 10)
        return Number.isFinite(n) && n >= USER_MIGRATION_START
    })
    if (!userRows.length) return USER_MIGRATION_START
    return parseInt(String(userRows[userRows.length - 1].name).split('_')[0], 10) + 1
}

export function generateMigrations(nextConfig: DatabaseSettings, lastConfig: Partial<DatabaseSettings> | undefined, index = USER_MIGRATION_START) {
    let res

    try {
        res = validateSettingsChange(nextConfig, lastConfig)
    }catch (e) {
        if(e instanceof z.ZodError) {
            throw new Error(formatZodError(e, 'Error validating database settings change:'))
        }
        throw e
    }

    const {config, changes} = res
    if (!changes) return {migrations: [], config: config, changes: null}
    const name = (op: string, table: TableData) => `${String(index++).padStart(5, '0')}_${op}_table_${table.name}.sql`
    const others = (table: TableData) => config.tables.filter((t) => t.name !== table.name)
    // A dropped table may still be referenced in the database by a field that this deploy removes or changes. Dropping
    // the table first would run that reference's ON DELETE action (deleting or emptying the rows) or fail the foreign
    // key check, so every table is changed first and the tables are dropped last (validation already refuses a config
    // where another table takes a dropped table's name).
    // Order by references, else keep the config order: a table that others reference goes before them (it is renamed,
    // or its columns are, before they are rebuilt against the new names), and a table that stops referencing another
    // goes before that one (the reference is gone before the referenced column is dropped). Dropped tables go
    // referencing-first, so no drop runs into a reference that is about to go too.
    const alters = orderByReferences(changes.alter, (a, b) => {
        const [next, last] = a, [bNext, bLast] = b
        const bRenamed = Object.fromEntries(bNext.fields.filter(f => f.lastName && f.lastName !== f.name).map(f => [f.lastName!, f.name]))
        const bNew = (col: string) => bNext.name !== bLast.name || !!bNext.fields.find(f => f.name === col && f.lastName && f.lastName !== col) || !bLast.fields.some(f => f.name === col)
        const nextRefs = next.fields.filter(f => f.foreignKey?.table === bNext.name).map(f => f.foreignKey!.column)
        const lastRefs = last.fields.filter(f => f.foreignKey?.table === bLast.name).map(f => bRenamed[f.foreignKey!.column] ?? f.foreignKey!.column)
        // a needs something b creates in this deploy (b renamed, or the referenced column renamed or added): b first
        if (nextRefs.some(bNew)) return 'after'
        // a stops referencing one of b's columns: a first, so the reference is gone before b drops or changes it
        if (lastRefs.some(c => !nextRefs.includes(c))) return 'before'
        return undefined
    })
    const drops = orderByReferences(changes.drop, (a, b) => a.fields.some(f => f.foreignKey?.table === b.name) ? 'before' : undefined)
    // The other tables as the database has them when a table's migration runs: changed earlier in this deploy = new
    // version, not yet (or dropped at the end) = old version; tables created in this deploy are empty and left out.
    const done = new Set<string>()
    const alteredNames = new Set(changes.alter.map(a => a[0].name)), createdNames = new Set(changes.create.map(c => c.name))
    const oldVersions = new Set<TableData>([...changes.alter.map(([, l]) => l), ...changes.drop])
    const liveOthers = (self: TableData) => ({
        tables: [
            ...changes.alter.filter(([n]) => n.name !== self.name).map(([n, l]) => done.has(n.name) ? n : l),
            ...config.tables.filter(t => t.name !== self.name && !alteredNames.has(t.name) && !createdNames.has(t.name)),
            ...changes.drop,
        ],
        old: oldVersions,
    })
    const alter = (item: typeof changes.alter[number]) => {
        const res = {name: name('alter', item[0]), ...alterTable(item, others(item[0]), liveOthers(item[0]))}
        done.add(item[0].name)
        return res
    }
    const migrations = [
        ...changes.create.map(item => ({
            name: name('create', item),
            ...createTable(item, others(item))
        })),
        ...alters.map(alter),
        ...drops.map(item => ({
            name: name('drop', item),
            ...dropTable(item, others(item))
        })),
    ].filter(m => m.sql.trim().length)

    const extraLogs = [] as string[]
    // a table dropped while another with the same fields is created is often a rename without `lastName`
    for (const dropped of changes.drop) {
        const sig = (t: TableData) => t.fields.map(f => `${f.name}:${f.sqlType}`).sort().join(',')
        const lookalike = changes.create.find(c => sig(c) === sig(dropped))
        if (lookalike) extraLogs.push(`⚠ Table ${dropped.name} is dropped with its rows, and ${lookalike.name} is created with the same fields. If ${lookalike.name} is ${dropped.name} renamed, set lastName: '${dropped.name}' (and r2Base) on it to keep the rows.`)
    }

    // remove lastName from tables and fields. this is required so that it doesn't interfere from next time.
    for (const table of config.tables) {
        if(table.lastName !== undefined) {
            extraLogs.push(`⚠ You need to Remove ${table.name}.lastName from config file for next migration`)
            delete table.lastName
        }
        for (const field of table.fields) {
            if(field.lastName !== undefined) {
                extraLogs.push(`⚠ You need to Remove ${table.name}.fields.${field.name}.lastName field config file for next migration`)
                delete field.lastName
            }
        }
    }

    return {migrations, config, extraLogs, changes}
}

/**
 * A stable topological order: `rel(a, b)` says whether `a` must come 'before' or 'after' `b` (or doesn't care). Items
 * without a constraint keep their order; a cycle keeps the remaining items in their original order.
 */
function orderByReferences<T>(items: T[], rel: (a: T, b: T) => 'before' | 'after' | undefined): T[] {
    const n = items.length
    const after = items.map(() => new Set<number>()) // after[i] = items that must come before i
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        if (i === j) continue
        const r = rel(items[i], items[j])
        if (r === 'after') after[i].add(j)
        else if (r === 'before') after[j].add(i)
    }
    const out: T[] = [], done = new Set<number>()
    while (out.length < n) {
        let next = -1
        for (let i = 0; i < n; i++) if (!done.has(i) && [...after[i]].every(j => done.has(j))) { next = i; break }
        if (next < 0) next = [...Array(n).keys()].find(i => !done.has(i))! // a cycle: keep the config order
        done.add(next); out.push(items[next])
    }
    return out
}
