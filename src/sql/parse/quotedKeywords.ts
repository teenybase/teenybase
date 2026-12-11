import type jsep from 'jsep'
import {DatabaseSettings} from '../../types/config'
import {isTextSqlType} from '../build/query'
import {jsepParse, setupJsep} from './jsep'

/**
 * Rules that compare a text column or a JSON value with a quoted 'true', 'false' or 'null' (also '0' and '1' for JSON).
 * Up to 0.1.2 that meant the constant, now it means the text, so a `!=` rule can let more rows through than before.
 * Next to a column of any other type the quoted word still means the constant.
 */
export function rulesWithQuotedKeywords(settings: Pick<DatabaseSettings, 'tables'>): {table: string, rule: string, expression: string}[] {
    setupJsep()
    const found: {table: string, rule: string, expression: string}[] = []
    for (const table of settings.tables ?? []) {
        const rules = table.extensions?.find(e => e.name === 'rules') as Record<string, unknown> | undefined
        for (const rule of ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule']) {
            const expression = rules?.[rule]
            if (typeof expression !== 'string') continue
            let tree: jsep.Expression
            try { tree = jsepParse(expression) } catch { continue } // reported when the rule is used
            if (hasQuotedKeyword(tree, name => table.fields.find(f => f.name === name)?.sqlType)) found.push({table: table.name, rule, expression})
        }
    }
    return found
}

function hasQuotedKeyword(tree: jsep.Expression, sqlType: (column: string) => string | undefined): boolean {
    const node = tree as any
    if (!node || typeof node !== 'object') return false
    if (node.type === 'BinaryExpression' && node.operator !== '->' && node.operator !== '->>') {
        for (const [a, b] of [[node.left, node.right], [node.right, node.left]]) {
            if (a?.type !== 'Literal' || typeof a.value !== 'string') continue
            const json = b?.type === 'BinaryExpression' && (b.operator === '->' || b.operator === '->>')
            const column = b?.type === 'Identifier' ? b.name : b?.type === 'MemberExpression' ? b.property?.name : undefined
            const type = column === undefined ? undefined : sqlType(column)
            if (/^(true|false|null)$/i.test(a.value) && (json || (type !== undefined && isTextSqlType(type)))) return true
            if (/^[01]$/.test(a.value) && json) return true
        }
    }
    return [node.left, node.right, node.argument, ...(node.arguments ?? []), ...(Array.isArray(node.body) ? node.body : [])]
        .some(child => hasQuotedKeyword(child, sqlType))
}
