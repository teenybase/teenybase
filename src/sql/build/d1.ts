import {SQLQuery} from '../../types/sql'

export interface D1Query{
    q: string,
    v: any[]
}

const placeholder = /(?<![a-zA-Z0-9_])\{:([a-zA-Z0-9_]+)\}(?![a-zA-Z0-9_])/g

/**
 * `{:name}` placeholders to numbered parameters (`?1`, `?2`, ...), and their values. Equal values share a number: D1 takes at most 100 bound
 * values in a statement, and a rule that compares a column with a few names many times would use them up.
 */
// todo check cf when they support named parameters - https://developers.cloudflare.com/d1/worker-api/prepared-statements/#guidance
// todo benchmark and optimise, might be slow when inserting lots of values
export function sqlQueryToD1Query(query: SQLQuery): D1Query{
    const {p, q} = query
    if(!p) return {q, v: []}
    // a Map keeps 1, '1' and true apart: SQLite compares and stores them differently
    const numbers = new Map<any, number>()
    const sql = q.replace(placeholder, (_, key: string) => {
        let v = p[key]
        if(v === undefined) {
            console.warn('Missing parameter', key, 'in params.', q, p)
            throw new Error(`Missing parameter ${key} in params.`)
        }

        // for d1. todo, should this be moved to literalToQuery
        if(v !== null && (typeof v === 'object' || Array.isArray(v))) {
            v = JSON.stringify(v)
        }

        let n = numbers.get(v)
        if(n === undefined) numbers.set(v, n = numbers.size + 1)
        return '?' + n
    })
    return {q: sql, v: [...numbers.keys()]}
}
