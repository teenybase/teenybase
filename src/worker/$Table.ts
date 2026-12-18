import {TableExtension} from './tableExtension'
import {InsertQuery} from '../sql/build/insert'
import {extensions, ExtensionsKeys, TableExtensions} from './extensions'
import {
    appendJoin,
    appendOrderBy,
    appendWhere,
    buildSelectQuery,
    getSubSelectQueries,
    SelectQuery,
    SelectQueryJoin,
    SelectQuerySelect
} from '../sql/build/select'
import {DeleteQuery} from '../sql/build/delete'
import {UpdateQuery} from '../sql/build/update'
import {HTTPException} from 'hono/http-exception'
import {parseUpdateQuery} from '../sql/parse/update'
import {parseInsertQuery} from '../sql/parse/insert'
import {parseSelectQuery} from '../sql/parse/select'
import {parseDeleteQuery} from '../sql/parse/delete'
import {z} from 'zod'
import {TableFieldUsage} from './usages'
import {generateUid} from '../security/random'
import {$Database} from './$Database'
import {D1Error, D1ColumnError, ProcessError, D1ErrorData, parseD1ErrorMessage} from './util/error'
import {TableCrudExtension} from './extensions/tableCrudExtention'
import {TableRulesExtension} from './extensions/tableRulesExtension'
import {TableFieldData} from '../types/field'
import {TableData} from '../types/table'
import {columnify, ident, JsepContext, uncolumnify} from '../sql/parse/jsep'
import {
    SQLLiteral,
    SQLQuery,
    TableDeleteParams,
    TableEditParams,
    TableInsertParams,
    TableSelectParams,
    TableUpdateParams,
    TableViewParams
} from '../types/sql'
import {$Env} from './env'
import {TableFieldDataType0} from '../types/dataTypes'
import {LinearRouter} from 'hono/router/linear-router'
import {HttpRoute, RawRouterHandlerFunction} from '../types/route'
import {normalizeFileName} from './util/string'
import {fts5TableName} from '../sql/schema/tableQueries'
import {D1PreparedQuery} from './util/sql'
import {sqlQueryToD1Query} from '../sql/build/d1'
import {sqlValSchemaFile2, sqlValSchemaFile3, sqlValSchemaRecord} from '../types/zod/sqlSchemas';
import {tableFieldTypeToZod} from '../types/zod/dataTypesSchemas'
import {isFieldSelectable} from '../types/config/isFieldSelectable'

/** The words literalToQuery reads as constants; a value that is exactly one of them keeps that meaning. */
const CONSTANT_WORDS: Record<string, boolean | null> = {null: null, NULL: null, true: true, TRUE: true, false: false, FALSE: false}

export class $Table<T extends $Env = any>{
    extensions: TableExtension[] = []
    /** When true, the rules extension is skipped and noInsert/noUpdate field restrictions are bypassed. Used by actions with applyTableRules: false. */
    _skipRulesExtension = false

    readonly fileFields?: string[]
    // jsonFields?: string[]
    // editorFields?: string[]

    readonly mapping
    readonly fields: Record<string, TableFieldData>
    /** `type: 'json'` fields with `parseJson`: returned parsed in query results (see {@link parseJsonFields}) */
    readonly jsonParseFields: string[]
    /**
     * Columns whose bound values must never be rendered into a logged or echoed statement:
     * password hashes, salts, and anything the config marks as not selectable.
     */
    readonly redactedFields: ReadonlySet<string>
    /**
     * Maps usage strings to field name/array of field names(for multiple)
     */
    readonly fieldsUsage: Record<TableFieldUsage, string|string[]|undefined>

    readonly autoDeleteR2Files: boolean
    readonly allowMultipleFileRef: boolean
    readonly allowWildcard: boolean // this is allow direct wildcard in select/returning instead of expanding it automatically. todo maybe this should be renamed

    extension<T extends ExtensionsKeys>(key: T): TableExtensions[T]{
        const ext = this.findExtension(key)
        if(!ext) throw new ProcessError('Extension not found', 500)
        return ext
    }

    /** Like {@link extension}, but returns undefined when the extension isn't present
     * instead of throwing. Use when the extension is optional. */
    findExtension<T extends ExtensionsKeys>(key: T): TableExtensions[T] | undefined {
        return this.extensions.find(e => e.name === key) as TableExtensions[T] | undefined
    }

    get name(){
        return this.data.name
    }
    // get id(){
    //     return this.data.id
    // }

    constructor(public data: TableData, public jc: JsepContext, public readonly $db: $Database<T>) {
        this.fieldsUsage = data.fields.reduce((acc: any, f)=>{
            if(!f.usage) return acc
            let v = acc[f.usage]
            if(!v) v = f.name
            else if(Array.isArray(v)) v.push(f.name)
            else v = [v, f.name]
            acc[f.usage] = v
            return acc
        }, {} as Record<TableFieldUsage, string|string[]>)
        // todo generic error for any non array usages
        if(Array.isArray(this.fieldsUsage.record_uid)) throw new ProcessError('Multiple fields for record_uid not supported', 500)
        if(Array.isArray(this.fieldsUsage.record_created)) throw new ProcessError('Multiple fields for record_created not supported', 500)
        if(Array.isArray(this.fieldsUsage.record_updated)) throw new ProcessError('Multiple fields for record_updated not supported', 500)
        this.mapping = {
            uid: z.string().optional().parse(this.fieldsUsage.record_uid), // uid. this is for unique id(used in view route, auth etc).
            created: z.string().optional().parse(this.fieldsUsage.record_created), // created
            updated: z.string().optional().parse(this.fieldsUsage.record_updated), // updated
        } as const
        this.allowWildcard = data.allowWildcard ?? false

        this.fields = Object.fromEntries(this.data.fields.map(f => [f.name, f]))
        this.jsonParseFields = this.data.fields.filter(f => f.type === 'json' && f.parseJson).map(f => f.name)

        this.redactedFields = new Set(this.data.fields
            .filter(f => f.noSelect || f.type === 'password'
                || f.usage === 'auth_password' || f.usage === 'auth_password_salt')
            .map(f => f.name))

        this.fileFields = this.data.fields.filter(f=>f.type==='file').map(f=>f.name)

        this.extensions.push(new TableCrudExtension({name: 'crud'}, this, jc))
        for (const ext of data.extensions) {
            const extClass = (extensions as any)[ext.name]
            // todo dont pass $db.c here, remove dep from TableAuthExtension
            if (extClass) this.extensions.push(new extClass(ext as any, this, jc, $db.c))
            else throw new ProcessError('Invalid extension ' + ext.name + ' for table ' + data.name + ' - ' + JSON.stringify(ext), 500)
        }

        // Default-deny: a table without a rules extension behaves exactly like one whose rules are all
        // null - every list/view/insert/update/delete is rejected with 403 unless the request is admin
        // (TableRulesExtension skips admins, and _skipRulesExtension still applies to actions with
        // applyTableRules: false). `public: true` is the explicit opt-out that leaves the table open.
        if (!this.data.public && !this.extensions.some(e => e.name === TableRulesExtension.name))
            this.extensions.push(new TableRulesExtension({
                name: TableRulesExtension.name,
                listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
            }, this, jc))

        if(this.data.idInR2 && (!this.mapping.uid || !this.fields[this.mapping.uid].noUpdate)) throw new ProcessError('Invalid Configuration for idInR2 - uid field must be present and set to noUpdate', 500)

        this.autoDeleteR2Files = this.data.autoDeleteR2Files !== undefined ? this.data.autoDeleteR2Files : true
        this.allowMultipleFileRef = this.data.allowMultipleFileRef !== undefined ? this.data.allowMultipleFileRef : false

        if(this.allowMultipleFileRef && this.data.idInR2) throw new ProcessError('Invalid Configuration for idInR2 - allowMultipleFileRef cannot be true', 500)
        if(this.allowMultipleFileRef && this.autoDeleteR2Files) throw new ProcessError('Invalid Configuration for autoDeleteR2Files - allowMultipleFileRef cannot be true', 500)
    }

    // setup db etc
    async setup(version: number){
        // for (const ext of this.extensions) {
        //     ext.setup && ext.setup()
        // }
        return this
    }

    // todo why is initialize required?
    // if it needs to be initialized then wait for it in any function call.
    initialize() {
        for (const ext of this.extensions) {
            ext.initialize && ext.initialize()
        }
        return this
    }

    // crud

    async edit(data: TableEditParams, id: string) {
        return await (await this.rawEdit(data, id))?.run()
    }
    async view(data: TableViewParams, id: string) {
        return await (await this.rawView(data, id))?.run()
    }
    async select(data: TableSelectParams, then?: (r: any[])=>any): Promise<any>
    async select(data: TableSelectParams, countTotal: boolean): Promise<{ items: any[], total: number } >
    async select(data: TableSelectParams, countTotal?: boolean|((r: any[])=>any)) {
        return typeof countTotal === 'boolean' ?
            await (await this.rawSelect(data, countTotal))?.run() :
            await (await this.rawSelect(data, countTotal))?.run()
    }

    // todo add routes and tests for this
    async selectCount(data: Pick<TableSelectParams, 'where'|'select'>) {
        return await (await this.rawSelectCount(data))?.run()
    }
    // todo add routes and tests for this
    async selectRaise(data: Pick<TableSelectParams, 'where'> & {
        message: string,
        code?: 'ROLLBACK'|'ABORT'|'FAIL',
    }) {
        return await (await this.rawSelectRaise(data))?.run()
    }
    async update<T1 = any, TRet=T1[]>(data: TableUpdateParams, then?: (r:T1[])=>TRet) {
        return await (await this.rawUpdate<T1, TRet>(data, then))?.run()
    }
    async insert<T1=any,TRet=T1[]>(data: TableInsertParams, then?: (r:T1[])=>TRet) {
        return await (await this.rawInsert<T1, TRet>(data, then))?.run()
    }
    async delete<T1 = any, TRet=T1[]>(data: TableDeleteParams, then?: (r:T1[])=>TRet) {
        return await (await this.rawDelete<T1, TRet>(data, then))?.run()
    }

    async rawDelete<T1 = any, TRet=T1[]>(data: TableDeleteParams, then?: (r:T1[])=>TRet) {

        let query

        try {
            query = parseDeleteQuery(data, this.jc)
        }catch (e){
            throw new ProcessError('Error parsing DELETE data', 400, {input: data}, e)
        }

        await this.onDeleteParse(query)

        // const filesToDelete = await this.filesToDelete(query)
        const fileFields = this.fileFields

        const res = this.$db.rawDelete(this, query, fileFields, then)

        return res
    }

    async rawInsert<T1 = any, TRet=T1[]>(data: TableInsertParams, then?: (r:T1[])=>TRet) {
        // console.error('insert', data)
        const values = Array.isArray(data.values) ? data.values : data.values ? [data.values] : undefined
        let filesToUpload = {} as Record<string, File>
        let filesToRef: string[] = []
        const processedValues = [] as z.infer<typeof sqlValSchemaRecord>[]

        // todo - make beforeInsertParse

        if(values) {
            for (const setValues of values) {
                if(!setValues) continue
                this.checkNewRecordValues(setValues)

                const {values: _values} = this.filesToUpload(setValues, filesToUpload, filesToRef)
                processedValues.push(_values)
            }
        }
        const data2 = {
            ...data,
            ...(values ? {values: processedValues} : {}),
        } as const

        let query: InsertQuery
        try {
            query = parseInsertQuery(data2, this.jc)
        }catch (e){
            throw new ProcessError('Error parsing INSERT data', 400, this.redactParams(data), e)
        }

        await this.onInsertParse(query)

        const values0 = Array.isArray(data2.values) ? data2.values[0] : data2.values
        const fileFields = values0 && this.fileFields?.filter(f => values0[f] !== undefined)

        const res = this.$db.rawInsert(this, query, filesToUpload, filesToRef, fileFields, then)

        return res
    }

    async rawUpdate<T1 = any, TRet=T1[]>(data: TableUpdateParams, then?: (r:T1[])=>TRet) {
        const set = data.set
        if(set && this.fileFields) for (const [key, val] of Object.entries(set)) {
            if(this.fileFields.includes(key)) throw new ProcessError('File fields can only be set using setValues')
        }

        // todo - make beforeUpdateParse

        this.checkNewRecordValues(data.setValues)

        const {filesToUpload, filesToRef, values} = data.setValues ? this.filesToUpload(data.setValues) : {}
        const data2 = {
            ...data,
            setValues: values,
        } as const

        let updateQuery

        try {
            updateQuery = parseUpdateQuery(data2, this.jc)
        }catch (e){
            throw new ProcessError('Error parsing UPDATE data', 400, this.redactParams(data), e)
        }

        await this.onUpdateParse(updateQuery)

        const fileFields = this.fileFields?.filter(f => updateQuery.set[f] !== undefined)
        // const filesToDelete = fileFields ? await this.filesToDelete(updateQuery, fileFields) : undefined

        const res = this.$db.rawUpdate(this, updateQuery, filesToUpload, filesToRef, [], fileFields, then)
        return res
    }

    async rawView(data: TableViewParams, id: string) {
        if(!this.mapping.uid) throw new HTTPException(404, {message: 'Not supported without uidField.'})

        let query

        try {
            // `where` is parsed on its own and the id is a bound value. Joined into one expression string, a where like
            // `true) | (true` closed the brackets and matched records other than `id`.
            query = parseSelectQuery({where: data.where, limit: 1, select: data.select}, this.jc)
            appendWhere(query, {q: `${ident(this.mapping.uid, this.jc)} = {:viewId}`, p: {viewId: id}, _readOnly: true})
        }catch(e){
            throw new ProcessError('Error parsing SELECT(view) data', 400, data, e)
        }

        await this.onViewParse(query, id)

        const res = this.$db.rawSelect(this, query, (r)=>r?.length?r[0]:null)
        return res
    }

    async rawEdit(data: TableEditParams, id: string) {
        if(!this.mapping.uid) throw new HTTPException(404, {message: 'Not supported without uidField.'})
        const res = data.or !== 'INSERT' ? await this.rawUpdate({
            where: `${this.data.name}.${this.mapping.uid}=${JSON.stringify(id)}`,
            setValues: data.setValues,
            returning: data.returning,
            or: data.or,
        }, r=>r?.length ? r[0] : null) : await this.rawInsert({
            values: {
                ...data.setValues,
                [this.mapping.uid]: id,
            },
            returning: data.returning,
            or: 'REPLACE',
        }, r=>r?.length ? r[0] : null)

        return res
    }

    async rawSelect(data: TableSelectParams, then?: (r: any[])=>any): Promise<D1PreparedQuery<any, any, 'select'>|null>
    async rawSelect(data: TableSelectParams, countTotal: boolean): Promise<D1PreparedQuery<any, { items: any[], total: number }, 'select'>|null>
    async rawSelect(data: TableSelectParams, countTotal?: boolean|((r: any[])=>any)) {
        let query
        try {
            query = parseSelectQuery(data, this.jc)
        }catch (e) {
            throw new ProcessError('Error parsing SELECT data', 400, data, e)
            // throw new ProcessErrore: 'Invalid query')
        }

        // checked here rather than in the settings schema, so a saved action with an odd limit doesn't fail every request
        for (const k of ['limit', 'offset'] as const)
            if(query[k] !== undefined && query[k] !== null && !Number.isInteger(query[k])) throw new ProcessError(`${k} must be a whole number`, 400)
        query.limit = this._effectiveLimit(query.limit)
        await this.onSelectParse(query)

        if(countTotal === undefined || typeof countTotal === 'function')
            return this.$db.rawSelect(this, query, countTotal)

        return this.$db.rawSelect(this, query, countTotal)
    }

    /**
     * The `limit` a top-level select runs with: the request's, else the table's (or database's) `defaultLimit`, else its
     * `maxLimit`; never more than `maxLimit`. Not applied to sub-queries. With neither set, the request's limit as is.
     */
    private _effectiveLimit(limit: number | undefined) {
        // admin and service-token requests (Pocket UI, admin tooling) aren't limited
        if(this.jc.globals.auth?.admin) return limit
        const max = this.data.maxLimit ?? this.$db.settings.maxLimit
        const def = this.data.defaultLimit ?? this.$db.settings.defaultLimit
        // a negative limit means "no limit" in SQLite (LIMIT -1): treat it as none sent, so the default and cap apply
        const sent = limit !== undefined && limit >= 0 ? limit : undefined
        const l = sent ?? def ?? max
        return l !== undefined && max !== undefined && l > max ? max : (l ?? limit)
    }

    async rawSelectCount(data: Pick<TableSelectParams, 'where'|'select'>) {
        let query

        try {
            query = parseSelectQuery(data, this.jc)
        }catch(e){
            throw new ProcessError('Error parsing SELECT data', 400, data, e)
        }

        await this.onSelectParse(query)

        if(query.selects?.length??0 > 1) throw new ProcessError('Invalid select count query, only 1 field allowed')
        const countField = query.selects?.length === 1 ? query.selects[0] :
            this.mapping.uid ? `${this.data.name}.${columnify(this.mapping.uid)}` : '*'

        const res = this.$db.rawSelect(this, {
            ...query,
            selects: [`count(${countField}) as total`],
            limit: undefined,
            offset: undefined,
            orderBy: undefined,
            groupBy: undefined,
            distinct: false,
        }, r=>r?.length ? r[0].total : -1)

        return res
    }

    async rawSelectRaise(data: Pick<TableSelectParams, 'where'> & {
        message: string,
        code?: 'ROLLBACK'|'ABORT'|'FAIL',
    }){
        const {message, code} = z.object({
            message: z.string(),
            code: z.enum(['ROLLBACK', 'ABORT', 'FAIL']).optional().default('FAIL'),
        }).parse(data)
        // RAISE() only works inside triggers. Instead, use the json trick:
        // json('') throws "malformed JSON" → D1 batch aborts & rolls back.
        // If rows match the WHERE condition, json('') fires; otherwise json('1') succeeds.
        const data2 = {
            ...data,
            select: '1',
        } as TableSelectParams

        let query
        try {
            query = parseSelectQuery(data2, this.jc)
        }catch(e){
            throw new ProcessError('Error parsing SELECT data', 400, data, e)
        }

        await this.onSelectParse(query)

        // todo why not using rawSelect here?
        const selectSql = buildSelectQuery(query, this.jc.autoSimplifyExpr)
        const d1Expr = sqlQueryToD1Query({
            q: `SELECT json(CASE WHEN EXISTS(${selectSql.q}) THEN '' ELSE '1' END)`,
            p: selectSql.p,
        })
        return this.$db.rawSQL(d1Expr, {
            type: 'select' as const,
            table: this,
            crudQuery: query,
            query: selectSql,
            errorMessage: message,
            onError: async () => { throw new ProcessError(message, 409, {code: code}) },
        })
    }

    // hooks

    /**
     * The column kind whose written values must be numbers: 'bool' (field type bool or SQL type boolean) or 'number'
     * (field type number or integer, or a numeric SQL type, so integer relations and selects too). Undefined otherwise.
     */
    private numericKind(field?: TableFieldData): 'bool' | 'number' | undefined {
        if(!field) return undefined
        const sqlType = String(field.sqlType ?? '').toLowerCase()
        if(field.type === 'bool') return 'bool'
        // a BOOLEAN column of another type (number, integer, select, relation) stores numbers like any numeric column
        if(field.type === 'number' || field.type === 'integer' || sqlType === 'boolean' || /int|real|floa|doub|num|dec/.test(sqlType)) return 'number'
        return undefined
    }

    /**
     * Written values for number and yes/no columns, in place, before any rule sees them. Text is compared as text, so
     * `{"amt": "-5"}` passed `new.amt >= 0` and SQLite then stored -5. Text that SQLite would store as a number becomes
     * that number, true/false/1/0 text a boolean, empty text NULL (a blank form field); other text is refused. An
     * expression is wrapped in CAST(… AS NUMERIC), so rules compare its result as a number (text that isn't one becomes
     * its leading number or 0).
     */
    private numericValues(values: Record<string, SQLQuery | SQLLiteral>) {
        for (const key of Object.keys(values)) {
            const field = this.fields[key], kind = this.numericKind(field)
            if(!kind) continue
            const value = values[key]
            if((value as SQLLiteral).l === undefined) {
                const q = value as SQLQuery
                if(typeof q.q === 'string') values[key] = {...q, q: `CAST((${q.q}) AS NUMERIC)`}
                continue
            }
            const v = value as SQLLiteral
            if(typeof v.l !== 'string') continue // numbers, booleans and null are already what SQLite stores
            // the words literalToQuery reads as constants keep that meaning ('null' in a `set` expression is NULL)
            // own keys only: a plain-object lookup would also find '__proto__', 'constructor', 'toString'...
            const constant = Object.hasOwn(CONSTANT_WORDS, v.l) ? CONSTANT_WORDS[v.l] : undefined
            if(constant !== undefined) { values[key] = {...v, l: constant === null || kind === 'bool' ? constant : Number(constant)}; continue }
            const text = v.l.trim()
            if(text === '') { values[key] = {...v, l: null}; continue }
            // a BOOLEAN column of another type took true/false in any case in 0.1.5 (it was treated as yes/no); keep that
            if(kind === 'number' && String(field?.sqlType ?? '').toLowerCase() === 'boolean' && /^(true|false)$/i.test(text)) { values[key] = {...v, l: text.toLowerCase() === 'true' ? 1 : 0}; continue }
            if(kind === 'bool') {
                const t = text.toLowerCase()
                if(t === 'true' || t === '1') values[key] = {...v, l: true}
                else if(t === 'false' || t === '0') values[key] = {...v, l: false}
                else throw new ProcessError(`${key} must be true or false`, 400)
                continue
            }
            // the literals SQLite turns into numbers for a numeric column: optional sign, digits with a dot, exponent.
            // Each run of digits has one way to match, so a long input that fails costs linear time, not quadratic.
            if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) throw new ProcessError(`${key} must be a number`, 400)
            const n = Number(text)
            // past ~1.8e308 a JS number is Infinity, which D1 would store as NULL
            if(!Number.isFinite(n)) throw new ProcessError(`${key} is too large: send it as a smaller number`, 400)
            // SQLite keeps plain digits up to 2^63 as an exact integer (outside REAL columns); a JS number can't past 2^53.
            // With a dot or an exponent, or past 2^63, SQLite stores a decimal number too, so nothing is lost.
            // The range is checked on the text: near 2^63 the JS number has already rounded up to it.
            if(/^[+-]?\d+$/.test(text) && !Number.isSafeInteger(n) && BigInt(text) >= -(2n ** 63n) && BigInt(text) < 2n ** 63n && !/real|floa|doub/.test(String(field.sqlType ?? '').toLowerCase()))
                throw new ProcessError(`${key} is too large to store exactly: send it as a smaller number`, 400)
            values[key] = {...v, l: n}
        }
    }

    protected async onInsertParse(query: InsertQuery) {
        let v = Array.isArray(query.values) ? query.values : [query.values]
        for (const row of v) if(row) this.numericValues(row)
        $Table.checkSameKeys(v)
        if(v.length && v[0]) {
            const setKeys = Object.keys(v[0]) // every row has the same keys (checkSameKeys)
            for (const key of setKeys) {
                const field = this.fields[key]
                // if (!field) throw new ProcessError: 'Invalid field ' + key}) // this check is moved below.
                if (!field) continue
                // if (field.usage && noInsertSetUsages.includes(field.usage)) throw new ProcessError('Cannot insert ' + key + ' field')
                if (!this._skipRulesExtension && field.noInsert) throw new ProcessError('Cannot insert ' + key + ' field', this.jc.globals.auth?.uid ? 403 : 401)
            }
            if (this.mapping.uid && this.data.autoSetUid) {
                for (const val of v) {
                    if (!val[this.mapping.uid]) val[this.mapping.uid] = {l: generateUid()}
                }
            }
        }

        // todo notNull check

        if(query.returning) query.returning = this.checkColsWildcard(Array.isArray(query.returning) ? query.returning : [query.returning])

        for (const ext of this.extensions) {
            if(this._skipRulesExtension && ext.name === 'rules') continue
            ext.onInsertParse && await ext.onInsertParse(query)
        }

        // todo check for notNull fields so we dont hit the db

        v = Array.isArray(query.values) ? query.values : [query.values]
        if(v.length && v[0]) {
            const setKeys = Object.keys(v[0])
            for (const key of setKeys) {
                const field = this.fields[key]
                if (!field) throw new ProcessError('Invalid field ' + key)
            }
        }
    }

    /**
     * A multi-row insert is one INSERT with one column list, so every row must set the same columns. Checked on the
     * request's rows (a client mistake, 400 naming the row and field), before anything adds columns to them.
     */
    static checkSameKeys(rows: Record<string, unknown>[]) {
        if(rows.length < 2) return
        const first = Object.keys(rows[0] ?? {})
        for (let i = 1; i < rows.length; i++) {
            const keys = Object.keys(rows[i] ?? {})
            const missing = first.filter(k => !keys.includes(k))
            const extra = keys.filter(k => !first.includes(k))
            if(!missing.length && !extra.length) continue
            const problems = [
                missing.length ? `is missing ${missing.join(', ')}` : '',
                extra.length ? `has ${extra.join(', ')}, which row 1 does not` : '',
            ].filter(Boolean).join(' and ')
            throw new ProcessError(`Every row in values must set the same fields: row ${i + 1} ${problems}. Set the field to null in rows that don't need a value`, 400)
        }
    }

    protected async onDeleteParse(query: DeleteQuery) {
        if(query.returning) query.returning = this.checkColsWildcard(Array.isArray(query.returning) ? query.returning : [query.returning])

        for (const ext of this.extensions) {
            if(this._skipRulesExtension && ext.name === 'rules') continue
            ext.onDeleteParse && await ext.onDeleteParse(query, this.jc.globals.auth?.admin??false)
        }
    }

    protected async onUpdateParse(query: UpdateQuery) {
        this.numericValues(query.set) // in place: the rules read `new.*` from this object
        let setKeys = Object.keys(query.set)
        for (const key of setKeys) {
            const field = this.fields[key]
            if(!field) continue
            // if(field.usage && noUpdateSetUsages.includes(field.usage)) throw new ProcessError('Cannot update ' + key + ' field')
            if(!this._skipRulesExtension && field.noUpdate) throw new ProcessError('Cannot update ' + key + ' field', this.jc.globals.auth?.uid ? 403 : 401)
        }
        // todo notNull check

        // todo autodate?
        if(this.mapping.updated) query.set[this.mapping.updated] = {q: 'CURRENT_TIMESTAMP'}

        if(query.returning) query.returning = this.checkColsWildcard(Array.isArray(query.returning) ? query.returning : [query.returning])

        for (const ext of this.extensions) {
            if(this._skipRulesExtension && ext.name === 'rules') continue
            ext.onUpdateParse && await ext.onUpdateParse(query)
        }

        setKeys = Object.keys(query.set) // again, could have been changed
        for (const key of setKeys) {
            const field = this.fields[key]
            if(!field) throw new ProcessError('Invalid field ' + key)
        }
    }

    protected async onSelectParse(query: SelectQuery) {
        // console.log('query', query)

        // todo make data.allowSubqueries and check
        const allowSubqueries = true

        // blank (`select=%20`, `[]`) is the same as no select
        query.selects = query.selects?.length ?
            this.checkColsWildcard(Array.isArray(query.selects) ? query.selects : [query.selects], allowSubqueries) :
            this.checkColsWildcard(['*'], allowSubqueries, true)

        this.handleSelectDeps(query)

        // extensions
        for (const ext of this.extensions) {
            if(this._skipRulesExtension && ext.name === 'rules') continue
            ext.onSelectParse && await ext.onSelectParse(query)
        }
        await this.handleSelectSubQueries(query, allowSubqueries)
    }

    protected async onViewParse(query: SelectQuery, id: string) {
        // todo make data.allowSubqueries and check
        const allowSubqueries = true

        // blank (`select=%20`, `[]`) is the same as no select
        query.selects = query.selects?.length ?
            this.checkColsWildcard(Array.isArray(query.selects) ? query.selects : [query.selects], allowSubqueries) :
            this.checkColsWildcard(['*'], allowSubqueries, true)

        this.handleSelectDeps(query)

        for (const ext of this.extensions) {
            ext.onViewParse && await ext.onViewParse(query, id)
        }

        await this.handleSelectSubQueries(query, allowSubqueries)
    }

    private handleSelectDeps(query: SelectQuery) {
        // sql query dependencies. todo move to a function or extension
        const allQueries = [query.where, query.having].flat()
        for (const sqlQuery of allQueries) {
            if(!sqlQuery) continue
            const deps = (sqlQuery as SQLQuery).dependencies
            if (!deps?.length) continue

            for (const dep of deps) {
                if (dep.type === 'fts') {
                    const {table, column} = dep
                    if (table !== this.jc.tableName) throw new ProcessError('Invalid FTS dependency table ' + table)
                    if (!this.data.fullTextSearch || this.data.fullTextSearch.enabled === false) throw new ProcessError('FTS not available or disabled on table ' + table)
                    if (column && !this.data.fullTextSearch.fields.map(f => columnify(f)).includes(column)) throw new ProcessError('Invalid FTS column ' + column)
                    const content_rowid = this.data.fullTextSearch.content_rowid ?? 'rowid'
                    // add join
                    // SELECT main_table.uuid, main_table.content
                    // FROM main_table
                    // JOIN fts_table ON main_table.rowid = fts_table.rowid
                    // WHERE fts_table MATCH 'search_term';
                    const ftsTable = columnify(fts5TableName(this.name))
                    const join: SelectQueryJoin = {
                        table: ftsTable,
                        on: {q: `${columnify(this.name)}.${content_rowid} = ${ftsTable}.rowid`},
                    }
                    appendJoin(query, join)
                    appendOrderBy(query, `${ftsTable}.rank`)
                    continue
                }
                throw new ProcessError('Invalid SQLQuery dependency type ' + dep.type)
            }
        }
    }

    private async handleSelectSubQueries(query: SelectQuery, allowSubqueries: boolean) {
        const subQueries = getSubSelectQueries(query)
        for (const subQuery of subQueries) {
            if (!allowSubqueries) throw new ProcessError('Subqueries not allowed')
            if (typeof subQuery.from !== 'string') throw new ProcessError('Subquery from must be a string')
            const table = this.$db.table(uncolumnify(subQuery.from))
            if (!table) throw new ProcessError('Subquery table not found')
            await table.onSelectParse(subQuery) // todo use Promise.all? shouldnt matter actually
        }
    }

    private checkNewRecordValues(setValues?: z.infer<typeof sqlValSchemaFile2>) {
        if(!setValues) return
        for (const [key, val] of Object.entries(setValues)) { // todo
            const field = this.fields[key]
            // A json field takes an array or object directly (a JSON body); it is stored as JSON text.
            if (field?.type === 'json' && val !== null && typeof val === 'object' && !(val instanceof File) && !(val instanceof Blob)) {
                setValues[key] = JSON.stringify(val)
                continue
            }
            if (Array.isArray(val)) throw new ProcessError('Array values not supported at the moment')

            // if(!field) throw new ProcessError('Invalid field ' + key)
            if (!field) continue // field check is done in onUpdateParse

            // for these types, any string "null" will be coersed to null(this is required for FormData as it only sends strings)
            // todo relation, password, editor, text, select
            const directNullableTypes: TableFieldDataType0[] = ['file', 'number', 'bool', 'email', 'url', 'date', 'json', 'integer', 'blob']
            if (directNullableTypes.includes(field.type as any) && val === 'null') {
                // todo notnull check required?
                setValues[key] = null // any existing file will be deleted in filesToDelete
                continue
            }

            if (field.type === 'json') {
                if (typeof val === 'string' && val !== '') {
                    try {
                        // this should return null if val is "null"
                        const l = JSON.parse(val)
                        if (l === null) setValues[key] = l
                    } catch (e) {
                        throw new ProcessError('Invalid JSON value for ' + key)
                    }
                }
            }
        }
    }

    /**
     * Blank out values of redacted columns in a raw request-params object before it goes into an
     * error (and therefore into the response and console.error). These are PRE-hash values: the
     * INSERT parse error fires before onInsertParse hashes the password, so without this the
     * cleartext password submitted to /auth/sign-up is echoed straight back to the caller.
     */
    private redactParams<T extends Record<string, any>>(data: T): T {
        if(!this.redactedFields.size) return data
        const isRedacted = (k: string) => this.redactedFields.has(k)
            // the password-confirm sibling is not a column, so it is not in redactedFields
            || [...this.redactedFields].some(f => k.startsWith(f) && k !== f)
        const scrub = (rec: any) => rec && typeof rec === 'object' && !Array.isArray(rec)
            ? Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, isRedacted(k) ? '***' : v]))
            : rec
        const out: any = {...data}
        if('values' in out) out.values = Array.isArray(out.values) ? out.values.map(scrub) : scrub(out.values)
        if('set' in out) out.set = scrub(out.set)
        if('setValues' in out) out.setValues = scrub(out.setValues)
        return out as T
    }

    // D1 Helpers

    /**
     * Turn a D1Error's raw SQLite message into per-column error data on `e.data`.
     * Message shapes are documented on parseD1ErrorMessage(), which does the parsing so that it
     * can be unit-tested against every real format without a worker runtime.
     */
    parseD1Error(e: D1Error){
        const msg: string = e?.errorMessage
        const p = parseD1ErrorMessage(msg, (n) => !!this.fields[n])
        if(p.columns.length){
            const data: D1ErrorData = {}
            for (const column of p.columns) {
                const dat = {
                    code: p.code,
                    message: p.mapped ?? p.head,
                    errorMessage: msg, // verbatim, suffixes included
                } as D1ColumnError
                if(p.extendedCode) dat.extendedCode = p.extendedCode
                if(p.constraint?.length) dat.constraint = p.constraint
                data[column] = dat
            }
            e.data = data
        }else if(p.mapped){
            e.message += ' - ' + p.mapped
        }
        return e
    }

    // R2 Helpers

    // private async filesToDelete(desQuery: UpdateQuery|DeleteQuery, fileFields?: string[]) {
    //     if(!fileFields) fileFields = this.fileFields || []
    //     if (!fileFields.length) return undefined
    //     if(desQuery.table !== this.jc.tableName) throw new ProcessError('Invalid table for filesToDelete')
    //     const selects = fileFields.map(f => ident(f, this.jc))
    //     // const res = await this.run<any>(selectQuery, 'Failed to run select query')
    //     const res = await this.$db.rawSelect(this, {
    //         from: desQuery.table,
    //         where: desQuery.where, // this will have the rule as well.
    //         selects,
    //         // limit: desQuery.limit,
    //         params: desQuery.params,
    //     })?.run() || []
    //     return res.flatMap(r => Object.values(r)).filter(v => !!v) as string[]
    // }

    // returning is not used, todo remove?
    private filesToUpload(values: z.infer<typeof sqlValSchemaFile3>, filesToUpload?: Record<string, File>, filesToRef?: string[], returning?: string[]) {
        filesToUpload = filesToUpload ?? {} as Record<string, File>
        filesToRef = filesToRef ?? [] as string[]
        returning = returning ?? []
        if(!values || !this.fileFields) return {filesToUpload, filesToRef, values: sqlValSchemaRecord.parse(values), returning}
        const transformed: z.infer<typeof sqlValSchemaRecord> = {}

        for (let [key, val] of Object.entries(values)) {
            const isFileField = this.fileFields.includes(key)

            // ignore file field. This is done because file fields in html form set value to empty string when no file is set. we dont want to send the file every time we are updating some record, so empty string is set in autoform
            //  so empty string when passed in update for file fields means NO CHANGE
            //  to delete a file, set it to null
            if (isFileField && Array.isArray(val)) { // remove extra empty string values
                val = val.filter(v=>v!=='')
                if(val.length === 1) val = val[0]
            }
            if (isFileField && val === '') continue

            if (!(val instanceof File)) {
                transformed[key] = val
            }
            if (!isFileField || val === null || val === undefined) continue

            // when deleting file, null should be passed.
            if(val === '@null') { // todo global constant
                transformed[key] = null
                continue
            }

            if (typeof val === 'string') {
                // todo
                const allowArbitraryStringsInFile = false
                if(allowArbitraryStringsInFile){
                    transformed[key] = val
                    continue
                }

                if(this.allowMultipleFileRef){
                    // todo check if file exists?
                    const name = normalizeFileName(val, '')

                    // todo this will fail if normalizeFileName implementation changes, we should just check for the file in the bucket or could that open up for security issues?
                    if(name !== val) throw new ProcessError('Invalid file name ' + val)
                    // values[key] = name // not needed
                    filesToRef.push(name)
                    continue
                }
                // todo check if the string value is same as the current value in db.

                // todo try to download file?
                throw new ProcessError('File URLs not supported. Set "allowMultipleFileRef" to refer to files from other records.')
            }
            if (val instanceof File) {
                const name = normalizeFileName(val.name)
                filesToUpload[name] = val
                transformed[key] = name
                if(!returning.includes(key))
                    returning.push(key) // we will return the file name to be sure it was updated in db
                continue
            }
            throw new ProcessError('File or string expected in file field ' + key)
        }
        return {filesToUpload, filesToRef, values: sqlValSchemaRecord.parse(transformed), returning}
    }

    fileRoute(key: string, recordId: string){
        // todo hardcoded api path
        return `/api/v1/files/${this.name}/${recordId}/${key}`
    }

    // todo record id like in pocketbase? not using right now because id can change which would break.
    fileKey(key: string, _recordId?: string){
        let basePath = this.data.r2Base/*??this.data.id*/??this.data.name
        if(this.data.idInR2) {
            if(!_recordId) throw new HTTPException(500, {message: 'Record id required when idInR2 is true'})
            basePath += '/' + _recordId
        }
        return `${basePath}/${key}`
    }

    async getFile(key: string, _recordId?: string){
        const fileKey = this.fileKey(key, _recordId)
        const object = await this.$db.getFileObject(fileKey).catch(e=> {
            console.error('Failed to get file', key, e)
            throw new HTTPException(500, {message: 'Failed to get file'});
        })
        if(!object) throw new HTTPException(404, {message: 'File not found'})
        return object
    }

    // todo rename, as it also does other column checks
    /** @param fromDefault - the request sent no select: apply `omitByDefault` and `selectAll: false` (primary key only) */
    checkColsWildcard(cols: SelectQuerySelect[], allowSubqueries?: false, fromDefault?: boolean): string[];
    checkColsWildcard(cols: SelectQuerySelect[], allowSubqueries: true, fromDefault?: boolean): SelectQuerySelect[];
    checkColsWildcard(cols: SelectQuerySelect[], allowSubqueries = false, fromDefault = false) {
        const res = []
        const isAdmin = !!this.jc.globals.auth?.admin
        // const hidden = isAdmin ? [] : this.data.fields.filter(f=>!f.noSelect).map(f=>f.name)
        // console.log('select ', cols, hidden)
        const aliases = new Set<string>()
        const addAlias = (alias: string)=>{
            if(aliases.has(alias)) throw new ProcessError('Duplicate field access ' + alias)
            aliases.add(alias)
        }
        for (const col of cols) {
            if(col === '*') {
                if(this.data.selectAll === false && !fromDefault) throw new ProcessError(`Table ${this.name} doesn't allow select * (selectAll: false): list the columns`, 400)
                if(!this.allowWildcard/* || hidden.length*/) {
                    let fields = Object.entries(this.fields).filter(f => isFieldSelectable(f[1], isAdmin))
                    if(fromDefault && this.data.selectAll === false) {
                        const pk = this.mapping.uid ?? this.data.fields.find(f => f.primary)?.name
                        if(!pk) throw new ProcessError(`Table ${this.name} has selectAll: false but no primary key to return`, 500)
                        fields = fields.filter(f => f[0] === pk)
                    } else if(fromDefault) {
                        fields = fields.filter(f => !f[1].omitByDefault)
                    }
                    const fieldsSql = fields.map(s => ident(s[0], this.jc))
                    res.push(...fieldsSql)
                    fields.forEach(f=> addAlias(f[0]))
                    continue;
                }
                res.push('*')
                addAlias('*')
                continue
            }
            if(typeof col === 'string' || typeof col.q === 'string') {
                const strCol = typeof col === 'string' ? col : col.q
                // a `*` inside a quoted JSON path is part of the path, not a wildcard
                if (strCol.replace(/'(?:[^']|'')*'/g, "''").includes('*') && strCol !== 'COUNT(*)') throw new ProcessError('Invalid column ' + strCol)
                const alias = typeof col !== 'string' ? col.as ?? strCol : strCol
                addAlias(alias)
                // const column = col.split(' AS')[0]
                // if(hidden.includes(column)) throw new ProcessError('Cannot query ' + col)
            }else {
                if(!allowSubqueries) throw new ProcessError('Subqueries not allowed')
                if(!col.as) throw new Error('Subquery must have an alias')
                addAlias(col.as)
                // subquery
                // it will be checked in its own table
            }
            res.push(col)
        }
        // an empty list would build `SELECT table.*`: every column, also the hidden ones
        if(allowSubqueries && !res.length) throw new ProcessError('No readable columns to select', 400)
        return res
    }

    // Routing (separate from $Database so we only init the routes for the table when required)

    private router: LinearRouter<RawRouterHandlerFunction> | undefined
    protected _routesInit = false
    private routes: HttpRoute[] = []

    protected _initRoutes(){
        if(!this.router) this.router = new LinearRouter()
        if(this._routesInit) return this.router

        this.routes.push(
            ...this.extensions.flatMap(e=>e.routes),
        )

        for (const route of this.routes) {
            this.router.add(route.method.toUpperCase(), route.path, this.$db.rawRouteHandler(route))
        }
        this._routesInit = true
        return this.router
    }

    async route(path: string){
        const router = this._initRoutes()
        const match = router.match(this.$db.requestMethod, path)
        const [handler, params] = match[0]?.[0] ?? [undefined]
        if(!handler) return undefined
        return await handler(params as Record<string, string>, path)
    }

    getRoutes(){
        this._initRoutes()
        return this.routes
    }

    private _zodSchema: z.ZodObject<any> | undefined
    get zodSchema(){
        if(this._zodSchema) return this._zodSchema
        const schema = {} as Record<string, z.ZodType<any>>
        for (const field of this.data.fields) {
            schema[field.name] = tableFieldTypeToZod[field.type as keyof typeof tableFieldTypeToZod]
                ?? tableFieldTypeToZod[field.sqlType as keyof typeof tableFieldTypeToZod]
        }
        this._zodSchema = z.object(schema)
        return this._zodSchema
    }

}

/**
 * Parses the given json fields in result rows, in place. A value that isn't plain JSON (JSONC, JSON Lines, other text)
 * stays as the stored text: `parseJson` is opt-in for columns known to hold JSON, and one odd row must not fail a query.
 */
export function parseJsonFields(rows: unknown, fields: string[]) {
    if(!Array.isArray(rows)) return
    for (const row of rows) {
        if(!row || typeof row !== 'object') continue
        for (const f of fields) {
            const v = (row as Record<string, unknown>)[f]
            if(typeof v !== 'string') continue
            try { (row as Record<string, unknown>)[f] = JSON.parse(v) } catch { /* not plain JSON: returned as stored */ }
        }
    }
}
