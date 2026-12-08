import {afterEach, describe, expect, test, vi} from 'vitest'
import {generateNumericCode} from '../../src/security/random'
import {hmacSha256Hex} from '../../src/worker/util/hash'
import {tableAuthDataSchema} from '../../src/types/zod/tableExtensionsSchema'

describe('generateNumericCode', () => {
    afterEach(() => vi.restoreAllMocks())

    test('returns exactly `length` digits', () => {
        for (const len of [1, 6, 8, 12, 64]) {
            for (let i = 0; i < 50; i++) expect(generateNumericCode(len)).toMatch(new RegExp(`^[0-9]{${len}}$`))
        }
    })

    test('rejects invalid lengths', () => {
        for (const bad of [0, -1, 1.5, 65, NaN]) expect(() => generateNumericCode(bad)).toThrow()
    })

    test('discards bytes 250-255 (no modulo bias) and maps the rest with % 10', () => {
        // First call: 250..255 must all be skipped, then 9 and 3 used. Refill returns 0, 7, ...
        const batches = [new Uint8Array([250, 251, 252, 253, 254, 255, 9, 3]), new Uint8Array([0, 249, 17, 255])]
        vi.spyOn(crypto, 'getRandomValues').mockImplementation(((arr: Uint8Array) => {
            const next = batches.shift()!
            arr.set(next.subarray(0, arr.length))
            return arr
        }) as any)
        // 4 digits -> first buffer has 8 bytes: 6 rejected, gives "93"; second buffer (4 bytes) gives "09" -> "9309"
        expect(generateNumericCode(4)).toEqual('9309')
    })

    test('every digit position is roughly uniform', () => {
        const n = 20000
        const counts = Array.from({length: 6}, () => new Array(10).fill(0))
        for (let i = 0; i < n; i++) {
            const c = generateNumericCode(6)
            for (let p = 0; p < 6; p++) counts[p][+c[p]]++
        }
        // Chi-square, 9 degrees of freedom: P(chi2 > 50) ~ 1.1e-7, so a correct generator fails this test about
        // 6 times in 10 million runs (6 positions). It only catches gross errors (a stuck or skewed digit); the
        // subtle modulo bias (~1.6%) is pinned by the deterministic test above, not this one.
        for (const pos of counts) {
            const expected = n / 10
            const chi2 = pos.reduce((s, o) => s + (o - expected) ** 2 / expected, 0)
            expect(chi2).toBeLessThan(50)
        }
    })
})

describe('hmacSha256Hex', () => {
    test('matches the RFC 4231 test case 2', async () => {
        expect(await hmacSha256Hex('Jefe', 'what do ya want for nothing?'))
            .toEqual('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843')
    })
})

describe('emailCode config schema', () => {
    const base = {name: 'auth', jwtSecret: 's', jwtTokenDuration: 3600, maxTokenRefresh: 5}

    test('accepts a full config and the loginCode template', () => {
        const parsed = tableAuthDataSchema.parse({
            ...base,
            emailCode: {enabled: true, codeLength: 8, codeDuration: 300, maxAttempts: 3, resendInterval: 0, signUp: true},
            emailTemplates: {loginCode: {subject: 'Code {{CODE}}', variables: {message_title: 'Hi'}}},
        })
        expect(parsed.emailCode).toEqual({enabled: true, codeLength: 8, codeDuration: 300, maxAttempts: 3, resendInterval: 0, signUp: true})
        expect(parsed.emailTemplates?.loginCode?.subject).toEqual('Code {{CODE}}')
    })

    test('enabled is the only required field', () => {
        expect(tableAuthDataSchema.parse({...base, emailCode: {enabled: false}}).emailCode).toEqual({enabled: false})
        expect(tableAuthDataSchema.safeParse({...base, emailCode: {}}).success).toEqual(false)
    })

    test.each([
        ['codeLength', 5], ['codeLength', 13], ['codeLength', 6.5],
        ['codeDuration', 59], ['codeDuration', 86401], ['codeDuration', 600.5],
        ['maxAttempts', 0], ['maxAttempts', 21],
        ['resendInterval', -1], ['resendInterval', 1.5],
    ])('rejects %s = %s', (field, value) => {
        expect(tableAuthDataSchema.safeParse({...base, emailCode: {enabled: true, [field]: value}}).success).toEqual(false)
    })

    test.each([
        [{resendInterval: 601}, false], // default codeDuration 600
        [{codeDuration: 60, resendInterval: 61}, false],
        [{codeDuration: 120, resendInterval: 120}, true],
        [{codeDuration: 60}, true], // default resendInterval 60
        [{resendInterval: 600}, true],
    ])('resendInterval must not exceed codeDuration: %o -> %s', (emailCode, ok) => {
        expect(tableAuthDataSchema.safeParse({...base, emailCode: {enabled: true, ...emailCode}}).success).toEqual(ok)
    })
})
