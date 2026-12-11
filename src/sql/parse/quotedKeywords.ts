import type jsep from 'jsep'
import {DatabaseSettings} from '../../types/config'
import {isTextSqlType} from '../build/query'
import {jsepParse, setupJsep} from './jsep'

/**
 * Rules and action filters that compare a text column with a quoted 'true', 'false' or 'null'. Up to 0.1.2 that meant
 * the constant, now it means the text, so a `!=` can let more rows through than before.
 */
export function quotedKeywordsOnText(settings: Pick<DatabaseSettings, 'tables' | 'actions'>): {at: string, expression: string}[] {
    setupJsep()
    const found: {at: string, expression: string}[] = []
    const check = (at: string, expression: unknown, tableName?: string) => {
        const table = settings.tables?.find(t => t?.name === tableName)
        if (typeof expression !== 'string' || !table) return
        let tree: jsep.Expression
        try { tree = jsepParse(expression) } catch { return } // reported when it is used
        if (comparesTextWithKeyword(tree, name => isTextSqlType(table.fields?.find(f => f?.name === name)?.sqlType))) found.push({at, expression})
    }
    for (const table of settings.tables ?? []) {
        const rules = table?.extensions?.find(e => e?.name === 'rules') as Record<string, unknown> | undefined
        for (const rule of ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule']) check(`${table?.name}.${rule}`, rules?.[rule], table?.name)
    }
    for (const action of settings.actions ?? []) {
        const steps = [(action as {steps?: unknown})?.steps ?? []].flat() as ({table?: string, where?: unknown} | null)[]
        for (const step of steps) check(`action ${action.name}`, step?.where, step?.table)
    }
    return found
}

function comparesTextWithKeyword(tree: jsep.Expression, isText: (column: string) => boolean): boolean {
    const node = tree as any
    if (!node || typeof node !== 'object') return false
    if (node.type === 'BinaryExpression') {
        for (const [a, b] of [[node.left, node.right], [node.right, node.left]]) {
            const column = b?.type === 'Identifier' ? b.name : b?.type === 'MemberExpression' && b.object?.name !== 'auth' ? b.property?.name : undefined
            if (a?.type === 'Literal' && ['true', 'false', 'null', 'TRUE', 'FALSE', 'NULL'].includes(a.value) && column && isText(column)) return true
        }
    }
    return [node.left, node.right, node.argument, ...(node.arguments ?? []), ...(Array.isArray(node.body) ? node.body : [])]
        .some(child => comparesTextWithKeyword(child, isText))
}
