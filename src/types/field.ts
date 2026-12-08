import {TableFieldDataType0, TableFieldSqlDataType} from './dataTypes'
import {SQLLiteral, SQLQuery} from './sql'
import {TableFieldUsage} from '../worker/usages'

export interface TableFieldData<
    NAME = string,
    TYPE extends TableFieldDataType0|string = TableFieldDataType0|string,
    SQLTYPE extends TableFieldSqlDataType|string = TableFieldSqlDataType|string,
    USAGE extends TableFieldUsage|string = TableFieldUsage|string
> {
    name: NAME
    sqlType: SQLTYPE // sql
    type: TYPE // ours
    usage?: USAGE
    // other data

    primary?: boolean,
    autoIncrement?: boolean,
    unique?: boolean,
    notNull?: boolean,
    default?: SQLLiteral | SQLQuery | string, // raw sql if string
    check?: SQLLiteral | SQLQuery | string, // raw sql if string
    foreignKey?: FieldForeignKey,
    collate?: 'BINARY' | 'NOCASE' | 'RTRIM' | string; // todo
    // updateTriggers?: Omit<SQLTrigger, 'updateOf' | 'event'>[],

    noUpdate?: boolean // value in this field cannot be updated.
    noInsert?: boolean // value in this field cannot be inserted.
    noSelect?: boolean // value in this field cannot be get(except for admins). auth_password/auth_password_salt columns are hidden from admins too, see isAuthSecretField.
    /**
     * `type: 'json'` fields only: return the value parsed (an object or array) in API responses instead of the stored
     * text. Turn it on only when the column holds plain JSON: a value that isn't (JSONC, JSON Lines, other text) is
     * returned as text, unchanged. Off by default, so clients parse the text themselves.
     */
    parseJson?: boolean
    /**
     * Left out of responses when the request sends no `select` (and not used by default), but returned when `select`
     * names it or is `*`. For large columns (big JSON, long text) that most requests don't need. Unlike `noSelect`, the
     * column stays readable.
     */
    omitByDefault?: boolean

    // this can be set to/after rename a field
    lastName?: string
    // todo
    // presentable
}

export type FieldForeignKey = {
    table: string,
    column: string,
    onUpdate?: ForeignKeyAction,
    onDelete?: ForeignKeyAction,

    // todo
    // match?: string,
    // defer
}
export type ForeignKeyAction = 'SET NULL' | 'SET DEFAULT' | 'CASCADE' | 'RESTRICT' | 'NO ACTION' | string

// [new field, last field]
export type AlterField = [TableFieldData, TableFieldData]

