import {expect, test} from 'vitest'
import {tableDataSchema} from '../src/types/zod/tableDataSchema'

test('selectAll: false needs a primary key', () => {
    const table = (fields: any[]) => ({name: 't', fields, extensions: [], selectAll: false})
    expect(tableDataSchema.safeParse(table([{name: 'a', sqlType: 'text', type: 'text'}])).success).toBe(false)
    expect(tableDataSchema.safeParse(table([{name: 'id', sqlType: 'integer', type: 'integer', primary: true}, {name: 'a', sqlType: 'text', type: 'text'}])).success).toBe(true)
})
