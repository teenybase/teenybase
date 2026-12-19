import {describe, expect, it} from 'vitest'
import {DatabaseSync} from 'node:sqlite'
import {DatabaseSettings, generateMigrations} from '../src'

// A change SQLite can't make with ALTER TABLE (here: a column's type) rebuilds the table: a copy with the new schema
// replaces it. When rows of other tables reference the table, the old rebuild dropped it with foreign keys still on:
// D1 runs a migration as one transaction, where `PRAGMA foreign_keys=OFF` does nothing, so the drop failed with
// "FOREIGN KEY constraint failed", or with ON DELETE CASCADE / SET NULL silently deleted or emptied the child rows.
// Now the rows are kept aside and put back with the checks deferred; a rebuild that would run CASCADE / SET NULL
// actions is refused when the migration is generated. Runs the generated SQL against a real SQLite inside a
// transaction, as D1 applies it (foreign keys on).

const settings = (codeType: 'text' | 'integer', onDelete?: string) => ({
    appUrl: 'https://localhost', jwtSecret: 'test-secret-1234567890',
    tables: [
        {name: 'projects', fields: [
            {name: 'id', type: 'text', sqlType: 'text', primary: true, usage: 'record_uid', notNull: true},
            {name: 'code', type: codeType === 'text' ? 'text' : 'integer', sqlType: codeType},
        ], extensions: [{name: 'rules'}]},
        {name: 'tasks', fields: [
            {name: 'id', type: 'text', sqlType: 'text', primary: true, usage: 'record_uid', notNull: true},
            {name: 'project', type: 'relation', sqlType: 'text', notNull: !onDelete || onDelete === 'CASCADE', foreignKey: {table: 'projects', column: 'id', ...(onDelete ? {onDelete} : {})}},
            // a table that references itself is rebuilt with its own rows pointing at each other
            {name: 'parent', type: 'relation', sqlType: 'text', foreignKey: {table: 'tasks', column: 'id'}},
        ], extensions: [{name: 'rules'}]},
    ],
} as unknown as DatabaseSettings)
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o))

function migrateInTransaction(d: DatabaseSync, next: DatabaseSettings, last?: DatabaseSettings) {
    const {migrations} = generateMigrations(clone(next), last ? clone(last) : undefined)
    d.exec('BEGIN')
    try {
        for (const m of migrations) d.exec(m.sql)
        d.exec('COMMIT')
    } catch (e) {
        d.exec('ROLLBACK')
        throw e
    }
    return migrations
}
function seeded(onDelete?: string) {
    const d = new DatabaseSync(':memory:') // foreign keys on, as in D1
    migrateInTransaction(d, settings('text', onDelete))
    d.exec(`INSERT INTO projects (id, code) VALUES ('p1', '7'), ('p2', '8')`)
    d.exec(`INSERT INTO tasks (id, project, parent) VALUES ('t1', 'p1', NULL), ('t2', 'p1', 't1'), ('t3', 'p2', 't2')`)
    return d
}
const rows = (d: DatabaseSync, sql: string) => d.prepare(sql).all().map(r => ({...r}))

describe('rebuilding a table that other rows reference', () => {
    for (const onDelete of [undefined, 'RESTRICT']) {
        it(`keeps the referencing rows (${onDelete ?? 'no action'})`, () => {
            const d = seeded(onDelete)
            const ms = migrateInTransaction(d, settings('integer', onDelete), settings('text', onDelete))
            expect(ms.map(m => m.sql).join('\n')).toMatch(/PRAGMA defer_foreign_keys=ON/)
            expect(rows(d, `SELECT id, code, typeof(code) AS t FROM projects ORDER BY id`)).toEqual([
                {id: 'p1', code: 7, t: 'integer'}, {id: 'p2', code: 8, t: 'integer'},
            ])
            expect(rows(d, `SELECT id, project, parent FROM tasks ORDER BY id`)).toEqual([
                {id: 't1', project: 'p1', parent: null}, {id: 't2', project: 'p1', parent: 't1'}, {id: 't3', project: 'p2', parent: 't2'},
            ])
            // the references still hold, and point at the new table
            expect(rows(d, 'PRAGMA foreign_key_check')).toEqual([])
            expect(() => d.exec(`INSERT INTO tasks (id, project) VALUES ('t9', 'nope')`)).toThrow(/FOREIGN KEY/)
            expect(rows(d, `SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'projects%' ORDER BY name`)).toEqual([{name: 'projects'}])
        })
    }

    for (const onDelete of ['CASCADE', 'SET NULL']) {
        it(`keeps every referencing row in one migration (${onDelete}): the table is re-keyed before the drop`, () => {
            const d = seeded(onDelete)
            const ms = migrateInTransaction(d, settings('integer', onDelete), settings('text', onDelete))
            expect(ms.map(m => m.sql).join('\n')).toMatch(/CAST\(id AS BLOB\)/)
            expect(rows(d, `SELECT id, code, typeof(code) AS t FROM projects ORDER BY id`)).toEqual([
                {id: 'p1', code: 7, t: 'integer'}, {id: 'p2', code: 8, t: 'integer'},
            ])
            expect(rows(d, `SELECT id, project, parent FROM tasks ORDER BY id`)).toEqual([
                {id: 't1', project: 'p1', parent: null}, {id: 't2', project: 'p1', parent: 't1'}, {id: 't3', project: 'p2', parent: 't2'},
            ])
            expect(rows(d, 'PRAGMA foreign_key_check')).toEqual([])
            // the action still works afterwards
            d.exec(`DELETE FROM projects WHERE id = 'p2'`)
            expect(rows(d, `SELECT id, project FROM tasks WHERE id = 't3'`)).toEqual(onDelete === 'CASCADE' ? [] : [{id: 't3', project: null}])
        })
    }

    for (const onDelete of ['CASCADE', 'SET NULL']) {
        it(`the three-deploy workaround keeps every row (${onDelete})`, () => {
            const d = seeded(onDelete)
            // 1. remove the action, 2. make the change, 3. add the action back
            migrateInTransaction(d, settings('text'), settings('text', onDelete))
            migrateInTransaction(d, settings('integer'), settings('text'))
            migrateInTransaction(d, settings('integer', onDelete), settings('integer'))
            expect(rows(d, `SELECT id, code, typeof(code) AS t FROM projects ORDER BY id`)).toEqual([
                {id: 'p1', code: 7, t: 'integer'}, {id: 'p2', code: 8, t: 'integer'},
            ])
            expect(rows(d, `SELECT id, project, parent FROM tasks ORDER BY id`)).toEqual([
                {id: 't1', project: 'p1', parent: null}, {id: 't2', project: 'p1', parent: 't1'}, {id: 't3', project: 'p2', parent: 't2'},
            ])
            expect(rows(d, `SELECT sql FROM sqlite_master WHERE name = 'tasks'`)[0].sql).toMatch(new RegExp(`ON DELETE ${onDelete}`))
        })
    }

    it('keeps the rows when the same deploy also removes the action or the field (it is still live during the rebuild)', () => {
        const last = settings('text', 'CASCADE')
        const noField = settings('integer') as any
        noField.tables[1].fields = noField.tables[1].fields.filter((f: any) => f.name !== 'project')
        for (const next of [settings('integer'), settings('integer', 'RESTRICT'), noField as DatabaseSettings]) {
            const d = seeded('CASCADE')
            migrateInTransaction(d, next, last)
            expect(rows(d, `SELECT id, parent FROM tasks ORDER BY id`)).toEqual([{id: 't1', parent: null}, {id: 't2', parent: 't1'}, {id: 't3', parent: 't2'}])
        }
    })

    it('a referencing table created in the same deploy is empty, so it does not block the rebuild', () => {
        const d = new DatabaseSync(':memory:')
        const only = settings('text') as any
        only.tables = [only.tables[0]]
        migrateInTransaction(d, only)
        d.exec(`INSERT INTO projects (id, code) VALUES ('p1', '7')`)
        migrateInTransaction(d, settings('integer', 'CASCADE'), only)
        expect(rows(d, `SELECT id, code, typeof(code) AS t FROM projects`)).toEqual([{id: 'p1', code: 7, t: 'integer'}])
        expect(rows(d, `SELECT count(*) AS n FROM tasks`)).toEqual([{n: 0}])
    })

    it('rebuilds a table that references itself, with its rows', () => {
        const d = seeded()
        const next = settings('text')
        ;(next.tables[1].fields[2] as any).type = 'text' // relation -> text: same column, rebuilt for the type change
        ;(next.tables[1].fields[2] as any).foreignKey = {table: 'tasks', column: 'id', onUpdate: 'CASCADE'}
        migrateInTransaction(d, next, settings('text'))
        expect(rows(d, `SELECT id, parent FROM tasks ORDER BY id`)).toEqual([
            {id: 't1', parent: null}, {id: 't2', parent: 't1'}, {id: 't3', parent: 't2'},
        ])
        expect(rows(d, 'PRAGMA foreign_key_check')).toEqual([])
    })

    it('keeps rows that reference a column unique only through an index (indexes come back before the rows)', () => {
        const withSlug = (codeType: 'text' | 'integer') => {
            const c = settings(codeType) as any
            c.tables[0].fields.push({name: 'slug', type: 'text', sqlType: 'text'})
            c.tables[0].indexes = [{fields: ['slug'], unique: true}]
            c.tables[1].fields.push({name: 'project_slug', type: 'relation', sqlType: 'text', foreignKey: {table: 'projects', column: 'slug'}})
            return c as DatabaseSettings
        }
        const d = new DatabaseSync(':memory:')
        migrateInTransaction(d, withSlug('text'))
        d.exec(`INSERT INTO projects (id, code, slug) VALUES ('p1', '7', 'one')`)
        d.exec(`INSERT INTO tasks (id, project, project_slug) VALUES ('t1', 'p1', 'one')`)
        migrateInTransaction(d, withSlug('integer'), withSlug('text'))
        expect(rows(d, `SELECT id, project, project_slug FROM tasks`)).toEqual([{id: 't1', project: 'p1', project_slug: 'one'}])
        expect(rows(d, `SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_projects_slug'`).length).toEqual(1)
        expect(rows(d, 'PRAGMA foreign_key_check')).toEqual([])
    })

    it('leaves a reference that was already broken as it was', () => {
        // a rebuild copies every key unchanged, so it can't break a reference; one broken before stays broken
        const d = seeded()
        d.exec(`PRAGMA foreign_keys = OFF`)
        d.exec(`INSERT INTO tasks (id, project) VALUES ('orphan', 'gone')`)
        d.exec(`PRAGMA foreign_keys = ON`)
        migrateInTransaction(d, settings('integer'), settings('text'))
        expect(rows(d, 'PRAGMA foreign_key_check').map(r => r.parent)).toEqual(['projects'])
        expect(rows(d, `SELECT count(*) AS n FROM tasks`)).toEqual([{n: 4}])
    })
})
