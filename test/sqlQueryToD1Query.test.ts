import {describe, expect, it} from 'vitest'
import {sqlQueryToD1Query} from '../src/sql/build/d1'

describe('equal values are bound once', () => {
    it('gives equal values one number, in the order they are first used', () => {
        expect(sqlQueryToD1Query({q: 'a IS {:x} OR b IS {:y} OR c IS {:z}', p: {x: 'open', y: 'closed', z: 'open'}}))
            .toEqual({q: 'a IS ?1 OR b IS ?2 OR c IS ?1', v: ['open', 'closed']})
    })
    it("keeps 1, '1', true and null apart", () => {
        expect(sqlQueryToD1Query({q: '{:a},{:b},{:c},{:d},{:e}', p: {a: 1, b: '1', c: true, d: null, e: 1}}))
            .toEqual({q: '?1,?2,?3,?4,?1', v: [1, '1', true, null]})
    })
    it('compares objects by the JSON they are stored as', () => {
        expect(sqlQueryToD1Query({q: '{:a}, {:b}', p: {a: {x: 1}, b: '{"x":1}'}})).toEqual({q: '?1, ?1', v: ['{"x":1}']})
    })
    it('takes placeholders one space apart, and text that looks like a replacement pattern', () => {
        expect(sqlQueryToD1Query({q: '{:a} {:b}', p: {a: '$&', b: '?'}})).toEqual({q: '?1 ?2', v: ['$&', '?']})
    })
    it('names a missing value', () => {
        expect(() => sqlQueryToD1Query({q: '{:a}', p: {b: 1}})).toThrow('Missing parameter a')
    })
})
