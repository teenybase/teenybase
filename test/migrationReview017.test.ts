import {describe, expect, it} from 'vitest'
import {DatabaseSync} from 'node:sqlite'
import {DatabaseSettings, generateMigrations} from '../src'

// Cases from the 0.1.7 pre-push review, each applied on a real SQLite inside a transaction with foreign keys on, as D1
// applies a migration.

const S = (tables: any[]) => ({appUrl: 'https://localhost', jwtSecret: 'test-secret-1234567890', tables} as unknown as DatabaseSettings)
const id = {name: 'id', type: 'text', sqlType: 'text', primary: true, usage: 'record_uid', notNull: true}
const T = (name: string, fields: any[], extra: any = {}) => ({name, fields: [id, ...fields], extensions: [{name: 'rules'}], ...extra})
const txt = (name: string, extra: any = {}) => ({name, type: 'text', sqlType: 'text', ...extra})
const num = (name: string, sqlType: 'text' | 'integer') => ({name, type: sqlType === 'text' ? 'text' : 'integer', sqlType})
const ref = (name: string, table: string, fk: any = {}, extra: any = {}) => ({name, type: 'relation', sqlType: 'text', foreignKey: {table, column: 'id', ...fk}, ...extra})
const trig = (name: string, msg: string) => ({name, seq: 'AFTER', event: 'UPDATE', body: {q: `INSERT INTO log (id, msg) VALUES (lower(hex(randomblob(8))), '${msg}')`}})
const log = T('log', [txt('msg')])
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o))
const apply = (d: DatabaseSync, next: DatabaseSettings, last?: DatabaseSettings) => {
    const {migrations} = generateMigrations(clone(next), last ? clone(last) : undefined)
    d.exec('BEGIN')
    try { for (const m of migrations) d.exec(m.sql); d.exec('COMMIT') } catch (e) { d.exec('ROLLBACK'); throw e }
}
const rows = (d: DatabaseSync, sql: string) => d.prepare(sql).all().map(r => ({...r}))
const triggers = (d: DatabaseSync, table: string) => rows(d, `SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = '${table}' ORDER BY name`)

it('a lastName left in the config does not move or drop data on a later deploy (it fails loudly, as before)', () => {
    const d = new DatabaseSync(':memory:')
    const s0 = S([T('t', [txt('a')])]); apply(d, s0)
    d.exec(`INSERT INTO t (id, a) VALUES ('r1', 'A-data')`)
    const s1 = S([T('t', [txt('b', {lastName: 'a'})])]); apply(d, s1, s0)
    const saved1 = S([T('t', [txt('b')])])
    const s2 = S([T('t', [txt('b', {lastName: 'a'}), txt('a')])]); apply(d, s2, saved1) // lastName left in, new column a
    d.exec(`UPDATE t SET a = 'new-a'`)
    const saved2 = S([T('t', [txt('b'), txt('a')])])
    try { apply(d, s2, saved2) } catch { /* 0.1.6 failed here too */ }
    expect(rows(d, `SELECT id, b, a FROM t`)).toEqual([{id: 'r1', b: 'A-data', a: 'new-a'}])
})

describe('a referencing table changed earlier in the same deploy keeps its new triggers through the re-key', () => {
    for (const order of ['child-first', 'parent-first']) it(order, () => {
        const parent = (t: 'text' | 'integer') => T('p', [num('code', t)])
        // the referencing table also stops referencing (so its change runs first) and changes its triggers
        const kid = (v: string, extra: any[], keepRef: boolean) => T('kid', [keepRef ? ref('pid', 'p', {onDelete: 'CASCADE', onUpdate: 'CASCADE'}) : txt('pid'), txt('note')], {triggers: [trig('aud', v), ...extra]})
        const s0 = S([kid('v1', [trig('gone', 'gone')], true), parent('text'), log])
        const s1 = S(order === 'child-first' ? [kid('v2', [trig('added', 'added')], false), parent('integer'), log] : [parent('integer'), kid('v2', [trig('added', 'added')], false), log])
        const d = new DatabaseSync(':memory:')
        apply(d, s0)
        d.exec(`INSERT INTO p (id, code) VALUES ('p1', '1'); INSERT INTO kid (id, pid) VALUES ('k1', 'p1')`)
        apply(d, s1, s0)
        expect(rows(d, `SELECT id, pid FROM kid`)).toEqual([{id: 'k1', pid: 'p1'}])
        expect(rows(d, `SELECT count(*) AS n FROM log`)).toEqual([{n: 0}])
        const t = triggers(d, 'kid')
        expect(t.map(x => x.name)).toEqual(['tgr_kid_added', 'tgr_kid_aud'])
        expect(String(t[1].sql)).toMatch(/'v2'/)
    })
})

it('two set-aside columns in one table with a trigger, and a referencing column added or dropped in the same deploy', () => {
    const parent = (t: 'text' | 'integer') => T('users', [num('code', t)])
    const msgs = (cols: any[]) => T('msgs', cols, {triggers: [trig('aud', 'msg updated')]})
    const from = ref('sender', 'users', {onDelete: 'CASCADE', onUpdate: 'CASCADE'}), to = ref('recipient', 'users', {onDelete: 'SET NULL', onUpdate: 'CASCADE'})
    const cc = ref('cc', 'users', {onDelete: 'SET NULL', onUpdate: 'CASCADE'})
    const s0 = S([parent('text'), msgs([from, to, cc]), log])
    const d = new DatabaseSync(':memory:')
    apply(d, s0)
    d.exec(`INSERT INTO users (id, code) VALUES ('u1', '1'), ('u2', '2'); INSERT INTO msgs (id, sender, recipient, cc) VALUES ('m1', 'u1', 'u2', 'u1')`)
    // cc dropped and bcc added in the same deploy
    const bcc = ref('bcc', 'users', {onDelete: 'SET NULL', onUpdate: 'CASCADE'})
    apply(d, S([parent('integer'), msgs([from, to, bcc]), log]), s0)
    expect(rows(d, `SELECT id, sender, recipient, bcc FROM msgs`)).toEqual([{id: 'm1', sender: 'u1', recipient: 'u2', bcc: null}])
    expect(rows(d, `SELECT count(*) AS n FROM log`)).toEqual([{n: 0}])
})

it('a reference moved off a column the referenced table drops, whichever table the config lists first', () => {
    for (const rev of [false, true]) {
        const a = [T('kid', [ref('pk', 'p', {}, {}), txt('x')].map((f: any) => f.name === 'pk' ? {...f, foreignKey: {table: 'p', column: 'slug'}} : f)), T('p', [txt('slug', {unique: true})])]
        const b = [T('kid', [ref('pk', 'p'), txt('x')]), T('p', [])]
        const s0 = S(rev ? [...a].reverse() : a), s1 = S(rev ? [...b].reverse() : b)
        const d = new DatabaseSync(':memory:')
        apply(d, s0)
        d.exec(`INSERT INTO p (id, slug) VALUES ('p1', 'one'); INSERT INTO kid (id, pk) VALUES ('k1', NULL)`)
        apply(d, s1, s0)
        expect(rows(d, `SELECT id, pk FROM kid`)).toEqual([{id: 'k1', pk: null}])
    }
})

it('dropping a column named in another table\'s trigger statement is allowed', () => {
    const d = new DatabaseSync(':memory:')
    const t = {name: 'copy', seq: 'AFTER', event: 'INSERT', body: {q: "INSERT INTO log (id, msg) VALUES (new.id, 'posted')"}}
    const s0 = S([T('posts', [txt('msg'), txt('title')], {triggers: [t]}), log]); apply(d, s0)
    apply(d, S([T('posts', [txt('title')], {triggers: [t]}), log]), s0)
    expect(rows(d, `SELECT name FROM pragma_table_info('posts')`).map(r => r.name)).toEqual(['id', 'title'])
})

it('dropping b and renaming a to b in a change that also rebuilds the table (and with an index on the new b)', () => {
    for (const indexed of [false, true]) {
        const d = new DatabaseSync(':memory:')
        const s0 = S([T('t', [txt('a'), txt('b'), num('n', 'text')])]); apply(d, s0)
        d.exec(`INSERT INTO t (id, a, b, n) VALUES ('x', 'A', 'B', '1')`)
        apply(d, S([T('t', [txt('b', {lastName: 'a'}), num('n', 'integer')], indexed ? {indexes: [{fields: 'b'}]} : {})]), s0)
        expect(rows(d, `SELECT id, b, n FROM t`)).toEqual([{id: 'x', b: 'A', n: 1}])
    }
})

it('an INTEGER PRIMARY KEY parent changing to text is re-keyed on its old type; a one-to-one integer key is refused clearly', () => {
    const intId = {name: 'id', type: 'integer', sqlType: 'integer', primary: true}
    const p = (t: 'integer' | 'text') => ({name: 'p', fields: [{...intId, type: t === 'text' ? 'text' : 'integer', sqlType: t}], extensions: [{name: 'rules'}]})
    const kid = (t: 'integer' | 'text') => ({name: 'kid', fields: [id, {name: 'pid', type: 'relation', sqlType: t, foreignKey: {table: 'p', column: 'id', onDelete: 'CASCADE'}}], extensions: [{name: 'rules'}]})
    const d = new DatabaseSync(':memory:')
    apply(d, S([p('integer'), kid('integer')]))
    d.exec(`INSERT INTO p (id) VALUES (1), (2); INSERT INTO kid (id, pid) VALUES ('k1', 2)`)
    apply(d, S([p('text'), kid('text')]), S([p('integer'), kid('integer')]))
    expect(rows(d, `SELECT id, CAST(pid AS TEXT) AS pid FROM kid`)).toEqual([{id: 'k1', pid: '2'}])
    const profile = {name: 'profile', fields: [{...intId, foreignKey: {table: 'p', column: 'id', onDelete: 'CASCADE', onUpdate: 'CASCADE'}}], extensions: [{name: 'rules'}]}
    const c = (t: 'text' | 'integer') => S([{name: 'p', fields: [intId, num('code', t)], extensions: [{name: 'rules'}]}, profile])
    expect(() => generateMigrations(clone(c('integer')), clone(c('text')))).toThrow(/profile\.id \(ON UPDATE CASCADE\) is that table's INTEGER PRIMARY KEY/)
})

describe('Codex review of 0.1.7', () => {
    const keyed = (keyType: string, codeType: 'text' | 'integer', kid: any, extra: any = {}) => S([
        {name: 'p', fields: [{name: 'id', type: keyType === 'blob' ? 'blob' : keyType === 'real' ? 'number' : 'text', sqlType: keyType, primary: true, notNull: true}, num('code', codeType), ...(extra.pFields ?? [])], extensions: [{name: 'rules'}], ...(extra.p ?? {})},
        {name: 'kid', fields: [id, kid], extensions: [{name: 'rules'}]},
    ])
    it('BLOB keys where one key is another with 0xFF in front: set-aside children are not deleted', () => {
        const kid = {name: 'pid', type: 'blob', sqlType: 'blob', foreignKey: {table: 'p', column: 'id', onDelete: 'CASCADE', onUpdate: 'CASCADE'}}
        const d = new DatabaseSync(':memory:')
        apply(d, keyed('blob', 'text', kid))
        d.exec(`INSERT INTO p (id, code) VALUES (x'01', '1'), (x'FF01', '2'); INSERT INTO kid (id, pid) VALUES ('a', x'01'), ('b', x'FF01')`)
        apply(d, keyed('blob', 'integer', kid), keyed('blob', 'text', kid))
        expect(rows(d, `SELECT id, hex(pid) AS pid FROM kid ORDER BY id`)).toEqual([{id: 'a', pid: '01'}, {id: 'b', pid: 'FF01'}])
    })
    it('REAL keys that differ only in the last bit stay distinct', () => {
        const kid = {name: 'pid', type: 'number', sqlType: 'real', foreignKey: {table: 'p', column: 'id', onDelete: 'CASCADE'}}
        const d = new DatabaseSync(':memory:')
        apply(d, keyed('real', 'text', kid))
        d.exec(`INSERT INTO p (id, code) VALUES (1.0, '1'), (1.0000000000000002, '2'); INSERT INTO kid (id, pid) VALUES ('a', 1.0), ('b', 1.0000000000000002)`)
        apply(d, keyed('real', 'integer', kid), keyed('real', 'text', kid))
        expect(rows(d, `SELECT id, printf('%!.17g', pid) AS pid FROM kid ORDER BY id`)).toEqual([{id: 'a', pid: '1.0'}, {id: 'b', pid: '1.0000000000000002'}])
    })
    it('a key unique only through an index, while another column is renamed in the same rebuild', () => {
        const mk = (codeType: 'text' | 'integer', renamed: boolean) => S([
            {name: 'p', fields: [id, txt('code'), renamed ? txt('label', {lastName: 'name'}) : txt('name'), num('size', codeType)], indexes: [{fields: 'code', unique: true}], extensions: [{name: 'rules'}]},
            {name: 'kid', fields: [id, {...ref('pc', 'p', {onDelete: 'CASCADE'}), foreignKey: {table: 'p', column: 'code', onDelete: 'CASCADE'}}], extensions: [{name: 'rules'}]},
        ])
        const d = new DatabaseSync(':memory:')
        apply(d, mk('text', false))
        d.exec(`INSERT INTO p (id, code, name, size) VALUES ('p1', 'A', 'n', '1'); INSERT INTO kid (id, pc) VALUES ('k1', 'A')`)
        apply(d, mk('integer', true), mk('text', false))
        expect(rows(d, `SELECT id, pc FROM kid`)).toEqual([{id: 'k1', pc: 'A'}])
        expect(rows(d, `SELECT id, label, size FROM p`)).toEqual([{id: 'p1', label: 'n', size: 1}])
    })
    it('dropping a column named like an index word (desc) is allowed when no index uses that column', () => {
        const d = new DatabaseSync(':memory:')
        const s0 = S([T('items', [txt('title'), txt('desc')], {indexes: [{fields: 'title DESC'}]})]); apply(d, s0)
        apply(d, S([T('items', [txt('title')], {indexes: [{fields: 'title DESC'}]})]), s0)
        expect(rows(d, `SELECT name FROM pragma_table_info('items')`).map(r => r.name)).toEqual(['id', 'title'])
    })
    it('setting aside a large referencing table is fast (rows are put back by key, not by scanning)', () => {
        const kid = ref('pid', 'p', {onDelete: 'CASCADE', onUpdate: 'CASCADE'})
        const d = new DatabaseSync(':memory:')
        apply(d, keyed('text', 'text', kid))
        d.exec(`INSERT INTO p (id, code) VALUES ('p1', '1')`)
        d.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 20000) INSERT INTO kid (id, pid) SELECT 'k' || i, 'p1' FROM n`)
        const t = Date.now()
        apply(d, keyed('text', 'integer', kid), keyed('text', 'text', kid))
        expect(Date.now() - t).toBeLessThan(1000) // ~30 ms; scanning the copy for each row took ~2 s
        expect(rows(d, `SELECT count(*) AS n FROM kid WHERE pid = 'p1'`)).toEqual([{n: 20000}])
    })
})

it('user tables named like the migration\'s check tables survive (the checks use names of their own)', () => {
    const d = new DatabaseSync(':memory:')
    const keep = [T('_teeny_rekey_check', [txt('note')]), T('_teeny_json_check', [txt('note')])]
    const s = (codeType: 'text' | 'integer', jsonType: 'text' | 'json') => S([
        T('p', [num('code', codeType), {name: 'meta', type: jsonType, sqlType: 'text'}]),
        T('kid', [ref('pid', 'p', {onDelete: 'CASCADE'})]),
        ...keep,
    ])
    apply(d, s('text', 'text'))
    d.exec(`INSERT INTO p (id, code, meta) VALUES ('p1', '1', '{}'); INSERT INTO kid (id, pid) VALUES ('k1', 'p1');
            INSERT INTO _teeny_rekey_check (id, note) VALUES ('r', 'mine'); INSERT INTO _teeny_json_check (id, note) VALUES ('j', 'mine')`)
    apply(d, s('integer', 'json'), s('text', 'text'))
    expect(rows(d, `SELECT id, note FROM _teeny_rekey_check`)).toEqual([{id: 'r', note: 'mine'}])
    expect(rows(d, `SELECT id, note FROM _teeny_json_check`)).toEqual([{id: 'j', note: 'mine'}])
    expect(rows(d, `SELECT id, pid FROM kid`)).toEqual([{id: 'k1', pid: 'p1'}])
})
