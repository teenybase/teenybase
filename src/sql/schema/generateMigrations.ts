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
    // the other tables as the database has them before this migration (for checks that depend on what is live)
    const lastOthers = (table: TableData) => ((lastConfig?.tables ?? []) as TableData[]).filter((t) => t.name !== table.name)
    // A dropped table may still be referenced in the database by a field that this deploy removes or changes. Dropping
    // the table first would run that reference's ON DELETE action (deleting or emptying the rows) or fail the foreign
    // key check, so the tables that referenced a dropped table are changed first, then the tables are dropped.
    const droppedNames = new Set(changes.drop.map(t => t.name))
    for (const t of changes.drop) {
        if (!config.tables.some(n => n.name === t.name)) continue
        const ref = ((lastConfig?.tables ?? []) as TableData[]).find(o => o.fields.some(f => f.foreignKey?.table === t.name))
        if (ref) throw new Error(`Table ${t.name} is dropped and another table takes its name in the same deploy, while ${ref.name} references it: do it in two deploys`)
    }
    const refsDropped = (item: typeof changes.alter[number]) => item[1].fields.some(f => f.foreignKey && droppedNames.has(f.foreignKey.table))
    const alter = (item: typeof changes.alter[number]) => ({
        name: name('alter', item[0]),
        ...alterTable(item, others(item[0]), lastOthers(item[1]))
    })
    const migrations = [
        ...changes.create.map(item => ({
            name: name('create', item),
            ...createTable(item, others(item))
        })),
        ...changes.alter.filter(refsDropped).map(alter),
        ...changes.drop.map(item => ({
            name: name('drop', item),
            ...dropTable(item, others(item))
        })),
        ...changes.alter.filter(item => !refsDropped(item)).map(alter),
    ].filter(m => m.sql.trim().length)

    const extraLogs = [] as string[]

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
