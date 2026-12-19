import {AlterTable, TableData} from "../../types/table";
import {randomString} from "../../security/random";
import {
    createFieldQuery, createFts5Query,
    createIndexQuery,
    createTriggerQuery, dropIndexQuery, dropTriggerQuery,
    migrateTableQuery, RekeyPlan, fieldDefaultSql,
    sqliteSupportedColumnAdd
} from "./tableQueries";
import {tableDataSchema} from '../../types/zod/tableDataSchema';
import { zParseWithPath } from '../../utils/zod';

export function alterTable([table, lastTable, changes]: AlterTable, others: TableData[], lastOthers?: TableData[]) {
    table = zParseWithPath(tableDataSchema, table, ['table', table.name])
    let statements = [] as [string, string | undefined][]
    const tableName = table.name // todo columnify?
    let clearTriggers = false
    let clearIndexes = false
    let resetFts = changes.fts

    let logs = [] as string[]
    // table rename
    if (table.name !== lastTable.name) {
        // check references to this table in other table foreign keys - done below in foreign key comparison

        // The RENAME TO syntax changes the name of table-name to new-table-name.
        // This command cannot be used to move a table between attached databases, only to rename a table within the same database.
        // If the table being renamed has triggers or indices, then these remain attached to the table after it has been renamed.

        statements.push([
            `ALTER TABLE ${lastTable.name} RENAME TO ${tableName};`,
            `ALTER TABLE ${tableName} RENAME TO ${lastTable.name};`
        ])
        clearTriggers = true
        clearIndexes = true
        resetFts = true

        logs.push(`⚠ Table Renamed - ${lastTable.name} -> ${tableName}`)
    }

    const toRename = {} as Record<string, string>;
    const renamedFieldNames = {} as any; // this is not used right now.
    let needsTableChange = false

    // A dropped column still named by a trigger or index in the next config: SQLite's DROP COLUMN refuses that, but a
    // rebuild would create the trigger anyway and every later write that fires it would fail. Refused the same way.
    const namesColumn = (sql: string, name: string) => new RegExp(`(^|[^\\w])${name.replace(/[^\w]/g, '\\$&')}(?!\\s*\\()([^\\w]|$)`, 'i').test(sql.replace(/'(?:[^']|'')*'/g, "''"))
    for (const field of changes.drop) {
        const trig = (table.triggers ?? []).find(t => namesColumn(createTriggerQuery(table, t), field.name))
        if (trig) throw new Error(`Field ${tableName}:${field.name} - Field cannot be dropped - trigger ${trig.name} still uses it (change or remove the trigger in the same change)`)
        const idx = (table.indexes ?? []).find(i => namesColumn(createIndexQuery(table, i), field.name))
        if (idx) throw new Error(`Field ${tableName}:${field.name} - Field cannot be dropped - an index still uses it (change or remove the index in the same change)`)
    }

    // deleted fields. Held back until `needsTableChange` is final (like the added columns below): a rebuild leaves
    // the dropped columns out anyway, and a DROP COLUMN run first can fail on triggers that still name the column
    // (the full-text index's) or be the only statement wiped along with others.
    const dropStatements = [] as [string, string | undefined][]
    const dropInsertAt = statements.length
    for (const field of changes.drop) {
        // is this required again?
        const fkCheck = others.find(t => t.fields.find(f => f.foreignKey && (f.foreignKey.table === tableName && f.foreignKey.column === field.name)))
        if (fkCheck) throw new Error(`Field ${tableName}:${field.name} - Field cannot be dropped - used in ${fkCheck.name}`)
        if (field.usage) throw new Error(`Field ${tableName}:${field.name} - Field cannot be dropped - ${field.usage} usage exists`)

        // The DROP COLUMN syntax is used to remove an existing column from a table. The DROP COLUMN command removes the named column from the table, and rewrites its content to purge the data associated with that column. The DROP COLUMN command only works if the column is not referenced by any other parts of the schema and is not a PRIMARY KEY and does not have a UNIQUE constraint. Possible reasons why the DROP COLUMN command can fail include:
        //
        // The column is a PRIMARY KEY or part of one.
        // The column has a UNIQUE constraint.
        // The column is indexed.
        // The column is named in the WHERE clause of a partial index.
        // The column is named in a table or column CHECK constraint not associated with the column being dropped.
        // The column is used in a foreign key constraint.
        // The column is used in the expression of a generated column.
        // The column appears in a trigger or view.

        if (!sqliteSupportedColumnAdd(field)) needsTableChange = true
        dropStatements.push([
            `ALTER TABLE ${tableName} DROP COLUMN ${field.name};`,
            `ALTER TABLE ${tableName}
                ADD COLUMN ${createFieldQuery({...field, name: field.name})};`,
        ])
        logs.push(`⚠ Field Dropped - ${tableName}.${field.name}`)
        // a column dropped while another of the same type is added is often a rename without `lastName`: its data goes
        const lookalike = changes.create.find(c => c.sqlType === field.sqlType && c.type === field.type)
        if (lookalike) logs.push(`⚠ ${tableName}.${field.name} is dropped with its data, and ${tableName}.${lookalike.name} is added with the same type. If ${lookalike.name} is ${field.name} renamed, set lastName: '${field.name}' on it to keep the data.`)
    }


    // Note: (from pocketbase)
    // We are using a temporary column name when adding or renaming columns
    // to ensure that there are no name collisions in case there is
    // names switch/reuse of existing columns (eg. name, title -> title, name).
    // This way we are always doing 1 more rename operation but it provides better dev experience.
    //
    // A temporary name is only safe for a column that carries no self-referencing constraint.
    // `createFieldQuery` substitutes the column *head* name; a `check:` is raw user SQL that names
    // the final column, so `ADD COLUMN flag_a1b2c ... CHECK(flag IN (0, 1))` asks SQLite to resolve
    // a column that does not exist yet and the whole migration aborts with `no such column: flag`.
    // So the temporary name is now taken only when the final name is genuinely still occupied, and
    // a column that needs both a temporary name and a CHECK goes through the table rebuild instead.

    // Column names still present by the time the ADD COLUMNs below run: whatever the previous table
    // had, less the columns dropped just above.
    const droppedNames = new Set(changes.drop.map(f => f.name))
    const occupiedAtAdd = new Set(lastTable.fields.map(f => f.name).filter(n => !droppedNames.has(n)))

    // Held back until `needsTableChange` is final. A table rebuild constructs the new table from
    // `table.fields` and copies only the pre-existing columns (see `existingFields` below), so it
    // already creates every added column — an incremental ADD COLUMN on top of it is redundant, and
    // for a CHECK-bearing column it is the unrunnable statement described above.
    // The ADD COLUMNs run before the renames and one after another, so a CHECK on an added column that names a column
    // renamed in this change, or another column added in it, would ask for a name that doesn't exist yet ("no such
    // column"). Such a column goes through the table rebuild, which runs after the renames and creates every column with
    // its final name. Names match case-insensitively (as SQLite's do); a name followed by `(` is a function, not a column.
    const renamedTo = changes.alter.filter(([f, l]) => f.name !== l.name).map(([f]) => f.name)
    const checkNamesNewColumn = (field: typeof changes.create[number]) => {
        if (!field.check) return false
        const names = [...renamedTo, ...changes.create.filter(c => c !== field).map(c => c.name)]
        if (!names.length) return false
        const def = createFieldQuery(field), at = def.indexOf(' CHECK(')
        // text in single quotes is a value, not a column name ('source' as a string doesn't name the column source)
        const check = at < 0 ? '' : def.slice(at).replace(/'(?:[^']|'')*'/g, "''")
        return names.some(n => new RegExp(`(^|[^\\w])${n.replace(/[^\w]/g, '\\$&')}(?!\\s*\\()([^\\w]|$)`, 'i').test(check))
    }
    const createStatements = [] as [string, string | undefined][]
    const createdTempNames = [] as string[]
    const createInsertAt = statements.length

    for (const field of changes.create) {
        if (!sqliteSupportedColumnAdd(field)) needsTableChange = true
        else {
            logs.push(`✔ Field Added - ${tableName}.${field.name}`)

            if (checkNamesNewColumn(field)) {
                needsTableChange = true
                continue
            }

            const needsTempName = occupiedAtAdd.has(field.name)
            if (needsTempName && field.check) {
                // Cannot be expressed incrementally: the name is taken, and a temporary name cannot
                // carry the check. Let the rebuild create the column with its final name.
                needsTableChange = true
                continue
            }

            const addedName = needsTempName ? field.name + '_' + randomString(5) : field.name
            if (needsTempName) {
                toRename[addedName] = field.name;
                createdTempNames.push(addedName)
            }

            createStatements.push([
                `ALTER TABLE ${tableName}
                    ADD COLUMN ${createFieldQuery({...field, name: addedName})};`,
                `ALTER TABLE ${tableName} DROP COLUMN ${addedName};`,
            ])
        }
    }

    // A column becoming json: stop the migration if existing rows aren't valid JSON (a table rebuild would copy them
    // in unchecked, and every json_contains / -> on the column would then fail). Runs first, so it reads the column
    // under its old table and column names.
    const jsonGuards = changes.alter
        .filter(([field, lastField]) => field.type === 'json' && lastField.type !== 'json')
        .map(([, lastField]) => jsonValidGuard(lastTable.name, lastField.name))

    for (const [field, lastField] of changes.alter) {
        if (field.name !== lastField.name) {
            if (field.usage) throw new Error(`Field ${tableName}:${field.name} - Field cannot be renamed - ${field.usage} usage exists`)

            // The RENAME COLUMN TO syntax changes the column-name of table table-name into new-column-name.
            // The column name is changed both within the table definition itself and also within all indexes, triggers, and views that reference the column.
            // If the column name change would result in a semantic ambiguity in a trigger or view, then the RENAME COLUMN fails with an error and no changes are applied.

            // is this required again?
            const fkCheck = others.find(t => t.fields.find(f => f.foreignKey && (f.foreignKey.table === tableName && f.foreignKey.column === lastField.name)))
            if (fkCheck) throw new Error(`Field ${tableName}:${lastField.name} - Field cannot be renamed - used in ${fkCheck.name}`)

            const tempName = field.name + '_' + randomString(5)
            toRename[tempName] = field.name;
            statements.push([
                `ALTER TABLE ${tableName} RENAME COLUMN ${lastField.name} TO ${tempName};`,
                `ALTER TABLE ${tableName} RENAME COLUMN ${tempName} TO ${lastField.name};`,
            ])
            renamedFieldNames[lastField.name] = field.name;

            logs.push(`⚠ Field Renamed - ${tableName}.${lastField.name} -> ${field.name}`)

        }

        // for other changes we need to create a new temp table, copy data, drop old table and rename back
        // see point 7 here - https://www.sqlite.org/lang_altertable.html
        const q1 = createFieldQuery({
            ...field,
            name: field.name,
        })
        const renamedTables = Object.fromEntries(others.map(o => {
            if (o.lastName) return [o.lastName, o.name]
            return [o.name, o.name]
        }))
        const q2 = createFieldQuery({
            ...lastField,
            name: field.name,
            foreignKey: lastField.foreignKey ? {
                ...lastField.foreignKey,
                table: renamedTables[lastField.foreignKey.table] ?? lastField.foreignKey.table
            } : undefined
        })
        if (q1 !== q2) {
            needsTableChange = true
        }
    }

    // `needsTableChange` is final here — the alter loop above is the last thing that can set it.
    // Emit the held-back ADD COLUMNs at their original position (right after the drops, before the
    // rename-to-temp statements), or discard them and let the rebuild create those columns.
    if (needsTableChange) {
        for (const tempName of createdTempNames) delete toRename[tempName]
    } else {
        statements.splice(createInsertAt, 0, ...createStatements)
        // drops first, as before (no point in dropping when the table is recreated without those columns anyway)
        statements.splice(dropInsertAt, 0, ...dropStatements)
    }

    for (const [tempName, actualName] of Object.entries(toRename)) {
        statements.push([
            `ALTER TABLE ${tableName} RENAME COLUMN ${tempName} TO ${actualName};`,
            `ALTER TABLE ${tableName} RENAME COLUMN ${actualName} TO ${tempName};`,
        ])
    }

    if (statements.length > 0) {
        clearIndexes = true
    }

    // todo add to logs for triggers

    if (needsTableChange) {
        const rekey = rekeyPlan(table, lastTable, others, lastOthers ?? [], renamedFieldNames)
        // the old full-text index goes first: the rebuild only drops the next config's, so a renamed table, removed
        // full-text search or a dropped indexed column would leave the old one (and triggers naming old columns) behind
        if (!rekey) {
            const lastFts = createFts5Query(lastTable)
            if (lastFts) statements.push([lastFts.sqlRevert, lastFts.sql])
        }

        // for revert
        const lastTable2 = {
            ...lastTable,
            name: tableName,
            fields: lastTable.fields.map(f => ({
                ...f, name: renamedFieldNames[f.name] ? renamedFieldNames[f.name] : f.name
            })),
            ...(lastTable.fullTextSearch ? {fullTextSearch: {...lastTable.fullTextSearch, fields: lastTable.fullTextSearch.fields.map(n => renamedFieldNames[n] ?? n)}} : {}),
        }

        // fields except the newly added ones
        const existingFields = table.fields.map(f => f.name).filter(f => !changes.create.find(f1 => f1.name === f))
        const fieldsStr = existingFields.join(', ')
        // a column that becomes NOT NULL and has a default: rows where it is NULL get the default (as Django, Rails,
        // Prisma and Atlas do) instead of failing the migration
        const selectStr = existingFields.map(name => {
            const f = table.fields.find(x => x.name === name)!
            const last = lastTable2.fields.find(x => x.name === name)
            const def = f.notNull && !last?.notNull ? fieldDefaultSql(f) : undefined
            return def && def.toUpperCase() !== 'NULL' ? `coalesce(${name}, ${def}) AS ${name}` : name
        }).join(', ')

        const bothAutoIncrement = table.fields.some(f => f.autoIncrement) && lastTable.fields.some(f => f.autoIncrement)
        statements.push([migrateTableQuery(table, fieldsStr, bothAutoIncrement, rekey, selectStr), migrateTableQuery(lastTable2, fieldsStr, bothAutoIncrement)])
        if (rekey) logs.push(`⚠ Re-keyed during the rebuild so referencing rows are kept - ${tableName}`)

        logs.push(`⚠ Recreate Table with new schema - ${tableName}`)
    }

    // if clear, then drop all
    let dropIndexes_ = clearIndexes ? lastTable.indexes : changes.indexes.drop
    let dropTriggers_ = clearTriggers ? lastTable.triggers : changes.triggers.drop
    // if clear, then create all
    // no need to create anything if we are recreating the table
    let createIndexes_ = needsTableChange ? [] : (clearIndexes ? table.indexes : changes.indexes.create)
    let createTriggers_ = needsTableChange ? [] : (clearTriggers ? table.triggers : changes.triggers.create)

    // todo add to logs for triggers, indexes
    const createIndexes = createIndexes_?.map(index => [
        createIndexQuery(table, index) + ';',
        dropIndexQuery(table, index) + ';',
    ] as [string, string])||[]
    const dropIndexes = dropIndexes_?.map(index => [
        dropIndexQuery(lastTable, index) + ';',
        createIndexQuery(lastTable, index) + ';',
    ] as [string, string])||[]
    let createTriggers = createTriggers_?.map(trigger => [
        createTriggerQuery(table, trigger) + ';',
        dropTriggerQuery(table, trigger) + ';',
    ] as [string, string])||[]
    let dropTriggers = dropTriggers_?.map(trigger => [
        dropTriggerQuery(lastTable, trigger) + ';',
        createTriggerQuery(lastTable, trigger) + ';',
    ] as [string, string])||[]

    let dropFts: [string, string][] = []
    let createFts: [string, string][] = []
    if(resetFts && !needsTableChange){ // fts and triggers are dropped and recreated on table change
        const lastFtsq = createFts5Query(lastTable)
        const ftsq = createFts5Query(table)
        if(lastFtsq) dropFts.push([lastFtsq.sqlRevert, lastFtsq.sql])
        if(ftsq) createFts.push([ftsq.sql, ftsq.sqlRevert])
    }

    statements = [...dropTriggers, ...dropIndexes, ...dropFts, ...statements]
    logs = [
        // todo better logs
        ...dropTriggers.map(t => `⚠ Trigger Dropped - ${t[0].split('TRIGGER')[1].split('ON')[0].trim()}`),
        ...dropIndexes.map(t => `⚠ Index Dropped - ${t[0].split('INDEX')[1].split('ON')[0].split('IF EXISTS').pop()!.trim()}`),
        ...dropFts.map(t => `⚠ FTS Dropped for ${lastTable.name}`),
        ...logs
    ]
    statements.push(...createIndexes, ...createTriggers, ...createFts)
    logs.push(
        // todo better logs
        ...createTriggers.map(t => `✔ Trigger Added - ${t[0].split('TRIGGER')[1].split('ON')[0].trim()}`),
        ...createIndexes.map(t => `✔ Index Added - ${t[0].split('INDEX')[1].split('ON')[0].trim()}`),
        ...createFts.map(t => `✔ FTS Added - ${t[0].split('VIRTUAL TABLE')[1].split(';')[0].trim()}`),
    )

    statements = [...jsonGuards, ...statements]
    return {sql: statements.map(s => s[0]).join('\n'), sqlRevert: statements.map(s => s[1]).join('\n'), logs}
}

/**
 * Statements that fail the migration when `table.column` holds a value that isn't valid JSON (empty strings included).
 * SQLite can't raise a custom error outside a trigger, so the check copies one invalid row into a throwaway table whose
 * CHECK constraint is named after the problem: the error reads "CHECK constraint failed: <that name>", and the whole
 * migration rolls back. The name has no ';' or double quotes, so statement splitting and quoting stay intact.
 */
export function jsonValidGuard(table: string, column: string): [string, string | undefined] {
    const message = `${table}.${column} has values that are not valid JSON - find them with SELECT rowid, ${column} FROM ${table} WHERE NOT json_valid(${column})`
    return [
        `DROP TABLE IF EXISTS _teeny_json_check;\n` +
        `CREATE TABLE _teeny_json_check (v TEXT CONSTRAINT "${message}" CHECK (json_valid(v)));\n` +
        `INSERT INTO _teeny_json_check SELECT ${column} FROM ${table} WHERE ${column} IS NOT NULL AND NOT json_valid(${column}) LIMIT 1;\n` +
        `DROP TABLE _teeny_json_check;`,
        undefined,
    ]
}

/** The messages of the {@link jsonValidGuard} checks in a migration's SQL. */
export function jsonGuardMessages(sql: string): string[] {
    return [...sql.matchAll(/CREATE TABLE _teeny_json_check \(v TEXT CONSTRAINT "([^"]+)"/g)].map(m => m[1]!)
}

/**
 * The re-key a rebuild of `table` needs (see RekeyPlan), or undefined when no reference to it has an ON DELETE action
 * that the drop would run (then the plain rebuild is already safe). References are taken from the database as it is
 * during this migration (the previous config) and from the next config (an action added in this deploy may already be
 * live when this table is rebuilt); a table new in this deploy is empty and doesn't count.
 * Refused, because the names at that moment can't be known or the re-key can't be made safe: a referencing table or
 * field that is renamed in the same deploy, a referenced column that the rebuild drops, and a referencing column with
 * an ON UPDATE action that other tables reference in turn.
 */
function rekeyPlan(table: TableData, lastTable: TableData, others: TableData[], lastOthers: TableData[], renamedFieldNames: Record<string, string>): RekeyPlan | undefined {
    const action = (a?: string) => { const x = a?.toUpperCase(); return x && x !== 'NO ACTION' && x !== 'RESTRICT' ? x : undefined }
    type Ref = {table: string, column: string, target: string, onDelete?: string, onUpdate?: string, renamed: boolean}
    const refs = new Map<string, Ref>()
    const add = (r: Ref) => {
        const k = r.table + '.' + r.column, old = refs.get(k)
        refs.set(k, old ? {...old, onDelete: old.onDelete ?? r.onDelete, onUpdate: old.onUpdate ?? r.onUpdate, renamed: old.renamed || r.renamed} : r)
    }
    for (const o of lastOthers) for (const f of o.fields) if (f.foreignKey?.table === lastTable.name)
        add({table: o.name, column: f.name, target: renamedFieldNames[f.foreignKey.column] ?? f.foreignKey.column, onDelete: action(f.foreignKey.onDelete), onUpdate: action(f.foreignKey.onUpdate), renamed: false})
    const existed = new Set(lastOthers.map(t => t.name))
    for (const o of others) {
        const oName = o.lastName ?? o.name
        if (!existed.has(oName)) continue
        for (const f of o.fields) if (f.foreignKey?.table === table.name)
            add({table: oName, column: f.lastName ?? f.name, target: f.foreignKey.column, onDelete: action(f.foreignKey.onDelete), onUpdate: action(f.foreignKey.onUpdate), renamed: oName !== o.name || (!!f.lastName && f.lastName !== f.name)})
    }
    const all = [...refs.values()]
    const keyNames = [...new Set(all.filter(r => r.onDelete).map(r => r.target))]
    if (!keyNames.length) return undefined
    const refuse = (why: string) => { throw new Error(`Table ${table.name} - this change rebuilds the table (SQLite can't make it in place), and ${why}. Do it in two deploys.`) }
    const involved = all.filter(r => keyNames.includes(r.target))
    const renamed = involved.find(r => r.renamed)
    if (renamed) refuse(`${renamed.table}.${renamed.column}, which references it, is renamed in the same deploy`)
    const keys = keyNames.map(name => {
        const field = table.fields.find(f => f.name === name)
        if (!field) refuse(`the referenced column ${name} is removed by it`)
        return {
            name, integerPrimaryKey: !!field!.primary && /^int/i.test(String(field!.sqlType)),
            children: involved.filter(r => r.target === name).map(r => ({table: r.table, column: r.column})),
        }
    })
    const detach = involved.filter(r => r.onUpdate).map(r => {
        const child = lastOthers.find(t => t.name === r.table)!
        const grand = [...lastOthers, ...others].find(t => t.fields.some(f => f.foreignKey?.table === r.table && f.foreignKey?.column === r.column))
        if (grand) refuse(`${r.table}.${r.column} (ON UPDATE ${r.onUpdate}) is itself referenced by ${grand.name}`)
        return {
            table: r.table, column: r.column,
            triggersDrop: (child.triggers ?? []).map(t => dropTriggerQuery(child, t)),
            triggersCreate: (child.triggers ?? []).map(t => createTriggerQuery(child, t)),
        }
    })
    const lastFts = createFts5Query(lastTable)
    return {
        preDrop: [...(lastTable.triggers ?? []).map(t => dropTriggerQuery(lastTable, t)), ...(lastFts ? [lastFts.sqlRevert] : [])],
        keys, detach,
    }
}
