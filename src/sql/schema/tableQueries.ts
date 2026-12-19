import {TableFieldData} from '../../types/field'
import {TableData} from '../../types/table'
import {randomString} from '../../security/random'
import {literalToQuery, logSQLQuery} from '../build/query'
import {SQLIndex, SQLLiteral, SQLQuery, SQLTrigger} from '../../types/sql'
import {TABLE_REF_TOKEN} from '../../scaffolds/fields'

// todo
function buildSql(q?: SQLLiteral|SQLQuery|string){
    return (q||typeof q === 'string')? logSQLQuery(literalToQuery(typeof q === 'string' ? {q} : q, false)) : undefined
}

/** The SQL of a field's default (as in its DEFAULT clause), or undefined. */
export function fieldDefaultSql(field: TableFieldData) {
    return buildSql(field.default)
}

export function createFieldQuery(opts: TableFieldData): string {
    const def = buildSql(opts.default)
    if(opts.notNull) {
        const isNull = def?.toUpperCase() === 'NULL'
        if(isNull) throw new Error(`Field ${opts.name} cannot be notNull with default null`)
    }
    let suffix = opts.sqlType.toUpperCase() ?? 'TEXT'
    if(opts.primary) suffix += ' PRIMARY KEY'
    if(opts.autoIncrement) suffix += ' AUTOINCREMENT'
    if(opts.unique) suffix += ' UNIQUE' // todo conflict-clause
    if(opts.notNull) suffix += ' NOT NULL' // todo conflict-clause
    if(opts.collate) suffix += ` COLLATE ${opts.collate}`
    if(def) suffix += ` DEFAULT ${def}`
    if(opts.check) {
        const chk = buildSql(opts.check)!
        suffix += ` CHECK(${chk})`
    }
    if(opts.foreignKey) {
        const {table, column, onUpdate, onDelete} = opts.foreignKey
        suffix += ` REFERENCES ${table}(${column})` + (onUpdate ? ` ON UPDATE ${onUpdate}` : '') + (onDelete ? ` ON DELETE ${onDelete}` : '')
        // todo match, defer
    }
    // todo generated
    return `${opts.name} ${suffix}`
}

export function createFieldsQuery(Type: TableFieldData[]): string {
    return `(\n\t${Type.map(createFieldQuery).join(', \n\t')}\n)`
}

export function indexName(index: SQLIndex){
    const fields = (Array.isArray(index.fields) ? index.fields : index.fields.split(','))
    const name = index.name ?? fields.map(f=>f.trim().toLowerCase().split(' ')[0]!.replace(/[^a-z0-9]/g, '_')).join('_')
    return {name, fields}
}
export function createIndexQuery(table: TableData, index: SQLIndex){
    const where= buildSql(index.where)
    const {name, fields} = indexName(index)
    return `CREATE ${index.unique ? 'UNIQUE ' : ''}INDEX idx_${table.name}_${name} ON ${table.name} (${fields.join(', ')})${where ? ` WHERE ${where}` : ''}`
}
export function dropIndexQuery(table: TableData, index: SQLIndex){
    const {name, fields} = indexName(index)
    return `DROP INDEX IF EXISTS idx_${table.name}_${name}`
}
export function createTriggerQuery(table: TableData, trigger: SQLTrigger){
    const body= (Array.isArray(trigger.body) ? trigger.body : [trigger.body]).map(b=>buildSql(b)?.trim().replace(/;+$/g, '').replaceAll(TABLE_REF_TOKEN, table.name)).filter(b=>b).join(';\n') + ';'
    const seq= trigger.seq ? (trigger.seq+' ') : ''
    const when= trigger.when ? `WHEN ${buildSql(trigger.when)} ` : ''
    const updateOf = trigger.updateOf ? `OF ${Array.isArray(trigger.updateOf) ? trigger.updateOf.join(', ') : trigger.updateOf} ` : ''
    const forEach = trigger.forEach ? `FOR EACH ${trigger.forEach} ` : ''
    return `CREATE TRIGGER tgr_${table.name}_${trigger.name} ${seq}${trigger.event} ${updateOf}ON ${table.name} ${forEach}${when}BEGIN ${body} END`
}
export function dropTriggerQuery(table: TableData, trigger: SQLTrigger){
    return `DROP TRIGGER IF EXISTS tgr_${table.name}_${trigger.name}`
}

export function fts5TableName(name: string){
    return `fts5_${name}_idx`
}

export function createFts5Query(data: TableData){
    if(!data.fullTextSearch) return null

    let options = []
    if(data.fullTextSearch.tokenize) options.push(`tokenize=${data.fullTextSearch.tokenize}`)
    if(data.fullTextSearch.prefix) options.push(`prefix=${data.fullTextSearch.prefix}`)
    // if(data.fullTextSearch.content) options.push(`content=${data.fullTextSearch.content}`)
    if(data.fullTextSearch.contentless??true) options.push(`content="${data.name}"`)
    if(data.fullTextSearch.content_rowid) options.push(`content_rowid=${data.fullTextSearch.content_rowid}`)
    if(data.fullTextSearch.columnsize) options.push(`columnsize=${data.fullTextSearch.columnsize}`)
    if(data.fullTextSearch.detail) options.push(`detail=${data.fullTextSearch.detail}`)

    const tableName = fts5TableName(data.name)
    let sql = `CREATE VIRTUAL TABLE ${tableName} USING fts5(${[...data.fullTextSearch.fields, ...options].map(f=>f).join(', ')});`
    let sqlRevert = `DROP TABLE IF EXISTS ${tableName};`
    const fields = data.fullTextSearch.fields.map(f=>f.split(' ')[0]).filter(f=>f)
    const invalidFields = fields.filter(f=>!data.fields.find(f1=>f1.name === f))
    if(invalidFields.length) throw new Error(`Invalid fields for fts - ${invalidFields.join(', ')}`)

    const rowId = data.fullTextSearch.content_rowid || 'rowid'
    if(fields.includes(rowId)) throw new Error(`Invalid fields for fts - rowid/content_rowid cannot be included in fields`)

    // insert any existing data. this is required because of migrateTableQuery
    // INSERT INTO fts_idx(rowid, b, c) VALUES (new.a, new.b, new.c);
    sql += '\n' + `INSERT INTO ${tableName}(rowid, ${fields.join(', ')}) SELECT ${rowId}, ${fields.join(', ')} FROM ${data.name};`

    // triggers
    // -- Create a table. And an external content fts5 table to index it.
    // CREATE TABLE t1(a INTEGER PRIMARY KEY, b, c);
    // CREATE VIRTUAL TABLE fts_idx USING fts5(b, c, content='t1', content_rowid='a');
    //
    // -- Triggers to keep the FTS index up to date.
    // CREATE TRIGGER t1_ai AFTER INSERT ON t1 BEGIN
    //   INSERT INTO fts_idx(rowid, b, c) VALUES (new.a, new.b, new.c);
    // END;
    // CREATE TRIGGER t1_ad AFTER DELETE ON t1 BEGIN
    //   INSERT INTO fts_idx(fts_idx, rowid, b, c) VALUES('delete', old.a, old.b, old.c);
    // END;
    // CREATE TRIGGER t1_au AFTER UPDATE ON t1 BEGIN
    //   INSERT INTO fts_idx(fts_idx, rowid, b, c) VALUES('delete', old.a, old.b, old.c);
    //   INSERT INTO fts_idx(rowid, b, c) VALUES (new.a, new.b, new.c);
    // END;
    sql += `
CREATE TRIGGER ${tableName}_ai AFTER INSERT ON ${data.name} BEGIN
    INSERT INTO ${tableName}(rowid, ${fields.join(', ')}) VALUES (new.${rowId}, new.${fields.join(', new.')});
END;`
    sql += `
CREATE TRIGGER ${tableName}_ad AFTER DELETE ON ${data.name} BEGIN
    INSERT INTO ${tableName}(${tableName}, rowid, ${fields.join(', ')}) VALUES ('delete', old.${rowId}, old.${fields.join(', old.')});
END;`
    sql += `
CREATE TRIGGER ${tableName}_au AFTER UPDATE ON ${data.name} BEGIN
    INSERT INTO ${tableName}(${tableName}, rowid, ${fields.join(', ')}) VALUES ('delete', old.${rowId}, old.${fields.join(', old.')});
    INSERT INTO ${tableName}(rowid, ${fields.join(', ')}) VALUES (new.${rowId}, new.${fields.join(', new.')});
END;`

    sqlRevert = `DROP TRIGGER IF EXISTS ${tableName}_au;\n` + sqlRevert
    sqlRevert = `DROP TRIGGER IF EXISTS ${tableName}_ad;\n` + sqlRevert
    sqlRevert = `DROP TRIGGER IF EXISTS ${tableName}_ai;\n` + sqlRevert

    return {sql, sqlRevert}
}

export function createTableQuery(data: TableData, _rnd?: string, tempTableName?: string) {
    const fields = data.fields
    // note - dont use WITHOUT ROWID, as it would break fts5
    let sql = `CREATE TABLE ${tempTableName ?? data.name} ${createFieldsQuery(fields)};`
    let sqlRevert = `DROP TABLE IF EXISTS ${data.name};`

    // for triggers, indexes etc
    let sql2 = ''

    if(data.indexes){
        for (const index of data.indexes) {
            sql2 += '\n' + createIndexQuery(data, index) + ';'
        }
    }
    // a rebuild needs the indexes before the rows go back (a reference to a column that is unique only through an
    // index fails with "foreign key mismatch" without it), and the triggers after (so they don't fire on the copy)
    const sqlIndexes = sql2

    if(data.triggers){
        for (const trigger of data.triggers) {
            sql2 += '\n' + createTriggerQuery(data, trigger) + ';'
        }
    }

    if(data.fullTextSearch){
        const fts = createFts5Query(data)
        if(fts) {
            sql2 += fts.sql
            sqlRevert += fts.sqlRevert
        }
    }

    return {sql, sql2, sqlRevert, sqlIndexes, sqlAfterIndexes: sql2.slice(sqlIndexes.length)}
}

/**
 * What a rebuild of X does so that dropping X runs no ON DELETE action of the tables that reference it (D1 can't turn
 * foreign keys off inside a migration, and deferring the checks doesn't stop the actions):
 * - `preDrop`: X's own triggers and full-text index are dropped first, so the re-key UPDATE fires nothing;
 * - `keys`: just before the drop, every column of X that such a reference points to gets a value no reference holds
 *   (text and numbers: the same bytes as a BLOB, a BLOB: the same bytes as TEXT, which never equal; an INTEGER PRIMARY KEY:
 *   shifted below every existing key and referencing value), so the drop matches no referencing row. The rows go back
 *   with their original keys, and the deferred checks at commit still catch a really broken reference;
 * - `detach`: referencing columns with an ON UPDATE action would follow the re-key, so they get a value that matches
 *   nothing first (0xFF + their bytes) and are put back after the rows; their triggers are dropped and created again
 *   around it, so `updated` timestamps and the like don't change.
 */
export interface RekeyPlan {
    preDrop: string[]
    keys: {name: string, integerPrimaryKey: boolean, children: {table: string, column: string, onDelete?: string}[]}[]
    detach: {table: string, columns: string[], blobTargets: boolean[], rowid: string, triggersDrop: string[], triggersCreate: string[]}[]
}

export function migrateTableQuery(table: TableData, existingFields: string, keepSequence = false, rekey?: RekeyPlan, selectFields = existingFields) {
    // If foreign key constraints are enabled, disable them using PRAGMA foreign_keys=OFF.
    // Start a transaction.
    // Remember the format of all indexes, triggers, and views associated with table X. This information will be needed in step 8 below. One way to do this is to run a query like the following: SELECT type, sql FROM sqlite_schema WHERE tbl_name='X'.
    // Use CREATE TABLE to construct a new table "new_X" that is in the desired revised format of table X. Make sure that the name "new_X" does not collide with any existing table name, of course.
    // Transfer content from X into new_X using a statement like: INSERT INTO new_X SELECT ... FROM X.
    // Drop the old table X: DROP TABLE X.
    // Change the name of new_X to X using: ALTER TABLE new_X RENAME TO X.
    // Use CREATE INDEX, CREATE TRIGGER, and CREATE VIEW to reconstruct indexes, triggers, and views associated with table X. Perhaps use the old format of the triggers, indexes, and views saved from step 3 above as a guide, making changes as appropriate for the alteration.
    // If any views refer to table X in a way that is affected by the schema change, then drop those views using DROP VIEW and recreate them with whatever changes are necessary to accommodate the schema change using CREATE VIEW.
    // If foreign key constraints were originally enabled then run PRAGMA foreign_key_check to verify that the schema change did not break any foreign key constraints.
    // Commit the transaction started in step 2.
    // If foreign keys constraints were originally enabled, reenable them now.

    // Inside a transaction (D1 runs every migration as one) `PRAGMA foreign_keys=OFF` does nothing, and SQLite then
    // changes the references in other tables when X is renamed, and checks them when X is dropped. So the rows are
    // kept aside in a plain table, X is dropped and created again under its own name, and the rows go back in:
    // - `defer_foreign_keys=ON`: the references to X are checked when the transaction commits; each row put back
    //   into X answers the references to it, so they hold again by then. A change that really breaks a reference
    //   still fails the migration at commit. (Not turned off again: OFF would drop the pending checks.)
    // - The drop still runs ON DELETE CASCADE / SET NULL / SET DEFAULT actions of tables that reference X (deferring
    //   doesn't stop them), so when there are such references X is re-keyed first (`rekey`, see RekeyPlan).
    // `foreign_keys=OFF/ON` stay for a plain SQLite outside a transaction, where they take effect.
    const keptName = table.name + '_rows_' + randomString(5)
    const createTable = createTableQuery(table)
    // An AUTOINCREMENT table's counter lives in sqlite_sequence, and the drop removes it; putting the rows back would
    // restart it at the largest id left, so ids of deleted rows would be handed out again. It is kept and put back.
    const seqName = keptName + '_seq'
    // only when the old table had one too: otherwise sqlite_sequence may not exist yet
    const autoIncrement = keepSequence && table.fields.some(f => f.autoIncrement)
    const seqKeep = autoIncrement ? `CREATE TABLE ${seqName} AS SELECT seq FROM sqlite_sequence WHERE name = '${table.name}';` : ''
    const seqRestore = autoIncrement ? [
        `UPDATE sqlite_sequence SET seq = (SELECT max(seq) FROM ${seqName}) WHERE name = '${table.name}' AND seq < (SELECT max(seq) FROM ${seqName});`,
        `INSERT INTO sqlite_sequence (name, seq) SELECT '${table.name}', max(seq) FROM ${seqName} WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = '${table.name}') HAVING max(seq) IS NOT NULL;`,
        `DROP TABLE ${seqName};`,
    ].join('\n') : ''
    let rekeyBefore = '', rekeyAfter = ''
    if (rekey && rekey.keys.length) {
        const x = table.name
        const detachKept = (i: number) => `${keptName}_d${i}`
        const intKeys = rekey.keys.filter(k => k.integerPrimaryKey)
        const minName = keptName + '_min'
        const sets = rekey.keys.map(k => k.integerPrimaryKey
            ? `${k.name} = (SELECT m FROM ${minName}) - 1 - (${k.name} - (SELECT lo FROM ${minName}))`
            // TEXT and numbers become a BLOB (a REAL through its exact 17-digit text, so distinct values stay distinct), a
            // BLOB becomes TEXT: SQLite never treats a BLOB and a TEXT as equal
            : `${k.name} = CASE typeof(${k.name}) WHEN 'blob' THEN CAST(${k.name} AS TEXT) WHEN 'real' THEN CAST(printf('%!.17g', ${k.name}) AS BLOB) ELSE CAST(${k.name} AS BLOB) END`)
        rekeyBefore = [
            ...rekey.preDrop.map(s => s.trim().replace(/;?$/, ';')),
            // all new integer keys end up below every existing key and every value that references it, and are distinct
            ...intKeys.map(k => `CREATE TABLE ${minName} AS SELECT (SELECT min(v) FROM (${[`SELECT min(${k.name}) AS v FROM ${x}`, ...k.children.map(c => `SELECT min(${c.column}) FROM ${c.table}`)].join(' UNION ALL ')})) AS m, (SELECT min(${k.name}) FROM ${x}) AS lo;`),
            ...rekey.detach.flatMap((d, i) => [
                // positional names only (rid, v0, v1...): a user column named like an alias would otherwise be shadowed; rid is
                // the copy's INTEGER PRIMARY KEY, so putting each row back is a lookup, not a scan
                `CREATE TABLE ${detachKept(i)} (rid INTEGER PRIMARY KEY, ${d.columns.map((_, j) => `v${j}`).join(', ')});`,
                `INSERT INTO ${detachKept(i)} SELECT ${d.rowid}, ${d.columns.join(', ')} FROM ${d.table};`,
                ...d.triggersDrop.map(s => s.trim().replace(/;?$/, ';')),
            ]),
            'PRAGMA ignore_check_constraints=ON;',
            // a value no key can equal: 0xFF + the bytes (no TEXT key starts with 0xFF, and a BLOB stays a BLOB in any column);
            // for a BLOB key, whose values may start with 0xFF, a REAL from the row id (unique per row) instead
            ...rekey.detach.map(d => `UPDATE ${d.table} SET ${d.columns.map((c, j) => `${c} = CASE WHEN ${c} IS NULL THEN NULL ELSE ${d.blobTargets[j] ? `-(${d.rowid}) - 0.5` : `unhex('FF' || hex(${c}))`} END`).join(', ')};`),
            `UPDATE ${x} SET ${sets.join(', ')};`,
            'PRAGMA ignore_check_constraints=OFF;',
            ...(intKeys.length ? [`DROP TABLE ${minName};`] : []),
            // The safety net: if a reference with an ON DELETE action still matches a key (a column can hold values of any
            // type, so a stand-in can't be ruled out for every value), the drop below would run that action. Stop here
            // instead, before anything is deleted: the migration fails and rolls back.
            ...rekey.keys.flatMap(k => k.children.filter(c => c.onDelete).map(c => {
                const message = `re-key: ${c.table}.${c.column} still matches a key of ${x} - the migration stopped before deleting anything`
                // a name of its own (no DROP ... IF EXISTS first): a fixed name could be a user's table, which would be dropped
                const checkTable = `${keptName}_chk`
                return `CREATE TABLE ${checkTable} (v INTEGER CONSTRAINT "${message}" CHECK (v = 0));\n` +
                    `INSERT INTO ${checkTable} SELECT 1 FROM ${c.table} WHERE EXISTS (SELECT 1 FROM ${x} WHERE ${x}.${k.name} = ${c.table}.${c.column}) LIMIT 1;\n` +
                    `DROP TABLE ${checkTable};`
            })),
        ].join('\n')
        rekeyAfter = rekey.detach.flatMap((d, i) => [
            // a correlated subquery, not UPDATE ... FROM with an alias that a table could be named
            `UPDATE ${d.table} SET ${d.columns.map((c, j) => `${c} = (SELECT ${detachKept(i)}.v${j} FROM ${detachKept(i)} WHERE ${detachKept(i)}.rid = ${d.table}.${d.rowid})`).join(', ')} WHERE ${d.rowid} IN (SELECT rid FROM ${detachKept(i)});`,
            `DROP TABLE ${detachKept(i)};`,
            ...d.triggersCreate.map(s => s.trim().replace(/;?$/, ';')),
        ]).join('\n')
    }
    return `
        PRAGMA foreign_keys=OFF;
        PRAGMA defer_foreign_keys=ON;
        CREATE TABLE ${keptName} AS SELECT ${existingFields} FROM ${table.name};
        ${seqKeep}
        ${rekeyBefore}
        ${createTable.sqlRevert /* drops X and its full-text table; sqlAfterIndexes creates and fills that again */}
        ${createTable.sql}
        ${createTable.sqlIndexes}
        INSERT INTO ${table.name} (${existingFields})
         SELECT ${selectFields} FROM ${keptName};
        DROP TABLE ${keptName};
        ${rekeyAfter}
        ${seqRestore}
        ${createTable.sqlAfterIndexes}
        PRAGMA foreign_key_check;
        PRAGMA foreign_keys=ON;
    `.split('\n').map(s => s.trim()).join('\n')
}

export function sqliteSupportedColumnAdd(field: TableFieldData) {
    // The ADD COLUMN syntax is used to add a new column to an existing table. The new column is always appended to the end of the list of existing columns. The column-def rule defines the characteristics of the new column. The new column may take any of the forms permissible in a CREATE TABLE statement, with the following restrictions:
    //
    // The column may not have a PRIMARY KEY or UNIQUE constraint.
    // The column may not have a default value of CURRENT_TIME, CURRENT_DATE, CURRENT_TIMESTAMP, or an expression in parentheses.
    // If a NOT NULL constraint is specified, then the column must have a default value other than NULL.
    // If foreign key constraints are enabled and a column with a REFERENCES clause is added, the column must have a default value of NULL.
    // The column may not be GENERATED ALWAYS ... STORED, though VIRTUAL columns are allowed.
    // When adding a column with a CHECK constraint, or a NOT NULL constraint on a generated column, the added constraints are tested against all preexisting rows in the table and the ADD COLUMN fails if any constraint fails. The testing of added constraints against preexisting rows is a new enhancement as of SQLite version 3.37.0 (2021-11-27).
    //
    // The ALTER TABLE command works by modifying the SQL text of the schema stored in the sqlite_schema table. No changes are made to table content for renames or column addition without constraints. Because of this, the execution time of such ALTER TABLE commands is independent of the amount of data in the table and such commands will run as quickly on a table with 10 million rows as on a table with 1 row. When adding new columns that have CHECK constraints, or adding generated columns with NOT NULL constraints, or when deleting columns, then all existing data in the table must be either read (to test new constraints against existing rows) or written (to remove deleted columns). In those cases, the ALTER TABLE command takes time that is proportional to the amount of content in the table being altered.
    //
    // After ADD COLUMN has been run on a database, that database will not be readable by SQLite version 3.1.3 (2005-02-20) and earlier.
    const def = buildSql(field.default)
    const unsupported = field.primary || field.unique ||
        (def && (def.startsWith('(') || def.includes('CURRENT_'))) ||
        // (field.notNull && def === 'NULL') ||
        (field.foreignKey && field.notNull) ||
        (field.foreignKey && def?.toUpperCase() !== 'NULL')
    return !unsupported
}

