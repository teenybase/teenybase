import {createExecutionContext, env, waitOnExecutionContext} from 'cloudflare:test'
import {afterEach, beforeAll, beforeEach, expect, test, vi} from 'vitest'
import * as jwt from '@tsndr/cloudflare-worker-jwt'
import app from './sampleHonoApp'
import {EmailSendClient} from '../../src/worker/email/send-email'
import {hmacSha256Hex} from '../../src/worker/util/hash'
import {setup} from '../data/drive1/setup'
import {TableAuthExtension} from '../../src/worker/extensions/tableAuthExtension'

// Email code (passwordless OTP) login: /auth/request-login-code + /auth/login-with-code.
//
// request-login-code issues the code in waitUntil (after the response), so these tests call the app directly
// with their own ExecutionContext and wait on it, instead of SELF.fetch: when call() returns, the code is
// stored and the email "sent". The mock email provider cannot put a post-response email in the X-Mock-Email
// header, so emails are captured by spying on EmailSendClient.sendEmail (call-through) and on the
// [MockEmail] console line, which carries the rendered plain-text body.

let base: any
beforeAll(async () => {
    base = await setup()
})

type SentEmail = {to: string, subject: string, code: string, text: string}
let sent: SentEmail[]
beforeEach(() => {
    sent = []
    const logs: string[] = []
    const realSend = EmailSendClient.prototype.sendEmail
    vi.spyOn(console, 'log').mockImplementation((...args: any[]) => { logs.push(args.map(String).join(' ')) })
    vi.spyOn(EmailSendClient.prototype, 'sendEmail').mockImplementation(function (this: EmailSendClient, prop: any) {
        const before = logs.length
        const ret = realSend.call(this, prop)
        const line = logs.slice(before).find(l => l.startsWith('[MockEmail]')) ?? ''
        sent.push({to: prop.to, subject: line.match(/subject="([^"]*)"/)?.[1] ?? '', code: prop.variables?.CODE, text: line})
        return ret
    })
})
afterEach(() => {
    vi.restoreAllMocks()
})

const mockEmail = {
    mock: true,
    from: 'test@example.com',
    variables: {
        company_name: 'Test',
        company_url: 'https://example.com',
        company_address: '123 Test St',
        company_copyright: '2024 Test',
        support_email: 'support@example.com',
    },
}

/** drive1 settings with emailCode enabled on `users` and the mock email provider. */
function codeSettings(emailCode: Record<string, any> = {}, extra: Record<string, any> = {}) {
    const s = structuredClone(base)
    const auth = s.tables.find((t: any) => t.name === 'users').extensions.find((e: any) => e.name === 'auth')
    auth.emailCode = {enabled: true, ...emailCode}
    return {...s, email: mockEmail, ...extra}
}


/** `body` is sent as JSON unless `rawBody` is given (then `headers` must set the Content-Type). */
async function call(path: string, body: any, opts: {settings?: any, headers?: Record<string, string>, rawBody?: string} = {}) {
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        '$DB_TEST_DATABASE_SETTINGS': JSON.stringify(opts.settings ?? codeSettings()),
        ...opts.headers,
    }
    const ctx = createExecutionContext()
    const res = await app.fetch(new Request('https://example.com/api/v1/' + path, {
        method: 'POST', body: opts.rawBody ?? JSON.stringify(body), headers,
    }), env, ctx)
    await waitOnExecutionContext(ctx)
    return res
}

async function requestCode(email: string, settings?: any) {
    const res = await call('table/users/auth/request-login-code', {email}, {settings})
    expect(res.status).toEqual(200)
    expect(await res.json()).toEqual({sent: true})
    return res
}

const loginWithCode = (email: string, code: any, settings?: any, headers?: Record<string, string>) =>
    call('table/users/auth/login-with-code', {email, code}, {settings, headers})

async function expectInvalid(res: Response) {
    expect(res.status).toEqual(400)
    expect((await res.json() as any).message).toEqual('Invalid or expired code')
}

async function signUpWithPassword(email: string, username: string, settings?: any) {
    const res = await call('table/users/auth/sign-up', {
        username, email, password: '12345678', passwordConfirm: '12345678', name: 'Pass User',
    }, {settings})
    expect(res.status).toEqual(200)
    return await res.json() as any
}

const loginPassword = (email: string, password = '12345678', settings?: any) =>
    call('table/users/auth/login-password', {email, password}, {settings})

const codeKey = (email: string) => '@login_code:users:' + email
const sentKey = (email: string) => '@login_code_sent:users:' + email

async function kvRow(key: string) {
    return await env.PRIMARY_DB.prepare(`SELECT key, value, expiry FROM "_ddb_internal_kv" WHERE key = ?`).bind(key).first<{key: string, value: string, expiry: number}>()
}
async function expireKv(key: string) {
    await env.PRIMARY_DB.prepare(`UPDATE "_ddb_internal_kv" SET expiry = unixepoch(CURRENT_TIMESTAMP) - 1 WHERE key = ?`).bind(key).run()
}
async function userRow(email: string) {
    return await env.PRIMARY_DB.prepare(`SELECT id, email, email_verified, username, name, role FROM users WHERE email = ?`).bind(email).first<any>()
}

test('happy path: request a code, log in with it, the code is consumed', async () => {
    const user = await signUpWithPassword('happy@example.com', 'happy')
    await requestCode('happy@example.com')

    expect(sent.length).toEqual(1)
    expect(sent[0].to).toEqual('happy@example.com')
    expect(sent[0].code).toMatch(/^[0-9]{6}$/)
    expect(sent[0].subject).toEqual('Your Teeny App login code')
    // rendered plain-text body (logged by the mock provider) carries the code and the duration
    expect(sent[0].text).toContain(sent[0].code)
    expect(sent[0].text).toContain('It expires in 10 minutes')

    // stored hashed, never in plain text
    const row = await kvRow(codeKey('happy@example.com'))
    expect(row).toBeTruthy()
    expect(row!.value).not.toContain(sent[0].code)
    expect(JSON.parse(row!.value)).toMatchObject({a: 0})

    const res = await loginWithCode('happy@example.com', sent[0].code)
    expect(res.status).toEqual(200)
    const json = await res.json() as any
    expect(json.token).toBeTruthy()
    expect(json.refresh_token).toHaveLength(22)
    expect(json.record.id).toEqual(user.record.id)
    expect(json.record.email).toEqual('happy@example.com')
    expect(json.record.email_verified).toEqual(true)
    expect(json.verified).toBeUndefined()

    const authExt = base.tables.find((t: any) => t.name === 'users').extensions.find((e: any) => e.name === 'auth')
    await jwt.verify(json.token, base.jwtSecret + authExt.jwtSecret, {throwError: true})
    const payload = jwt.decode(json.token).payload as any
    expect(payload.sub).toEqual('happy@example.com')
    expect(payload.verified).toEqual(true)

    // the token works for an authenticated request
    const me = await call('table/users/auth/request-verification', {}, {headers: {Authorization: 'Bearer ' + json.token}})
    expect((await me.json() as any).message).toEqual('Already verified')

    // single use
    expect(await kvRow(codeKey('happy@example.com'))).toBeNull()
    await expectInvalid(await loginWithCode('happy@example.com', sent[0].code))
})

test('wrong code is rejected and the right code still works afterwards', async () => {
    await signUpWithPassword('wrong@example.com', 'wrong')
    await requestCode('wrong@example.com')
    const code = sent[0].code
    const wrong = code === '000000' ? '000001' : '000000'

    await expectInvalid(await loginWithCode('wrong@example.com', wrong))
    expect(JSON.parse((await kvRow(codeKey('wrong@example.com')))!.value).a).toEqual(1)

    const res = await loginWithCode('wrong@example.com', code)
    expect(res.status).toEqual(200)
})

test('malformed codes are rejected without using an attempt', async () => {
    await signUpWithPassword('format@example.com', 'format')
    await requestCode('format@example.com')
    for (const bad of ['12345', '1234567', 'abcdef', '', 123456, null]) {
        await expectInvalid(await loginWithCode('format@example.com', bad))
    }
    expect(JSON.parse((await kvRow(codeKey('format@example.com')))!.value).a).toEqual(0)
    // surrounding whitespace is tolerated (copy-paste from the email)
    expect((await loginWithCode('format@example.com', ` ${sent[0].code} `)).status).toEqual(200)
})

test('attempts exhausted: the code is deleted and even the right code fails', async () => {
    const settings = codeSettings({maxAttempts: 3})
    await signUpWithPassword('attempts@example.com', 'attempts', settings)
    await requestCode('attempts@example.com', settings)
    const code = sent[0].code
    const wrong = code === '000000' ? '000001' : '000000'

    for (let i = 0; i < 3; i++) await expectInvalid(await loginWithCode('attempts@example.com', wrong, settings))
    expect(await kvRow(codeKey('attempts@example.com'))).toBeNull()
    await expectInvalid(await loginWithCode('attempts@example.com', code, settings))
})

test('once maxAttempts is used up, even the correct code is refused (limit enforced before the compare)', async () => {
    // Puts the live row at the limit without deleting it, so this fails if the attempt limit is not enforced
    // by the atomic increment itself (the burn-on-last-attempt delete is not involved here).
    await signUpWithPassword('limit@example.com', 'limitx')
    await requestCode('limit@example.com')
    await env.PRIMARY_DB.prepare(`UPDATE "_ddb_internal_kv" SET value = json_set(value, '$.a', 5) WHERE key = ?`).bind(codeKey('limit@example.com')).run()
    await expectInvalid(await loginWithCode('limit@example.com', sent[0].code))
    expect(JSON.parse((await kvRow(codeKey('limit@example.com')))!.value).a).toEqual(5)
})

test('concurrent wrong guesses cannot exceed maxAttempts', async () => {
    const settings = codeSettings({maxAttempts: 3})
    await signUpWithPassword('race@example.com', 'race', settings)
    await requestCode('race@example.com', settings)
    const code = sent[0].code
    const wrong = code === '000000' ? '000001' : '000000'

    const results = await Promise.all(Array.from({length: 8}, () => loginWithCode('race@example.com', wrong, settings)))
    for (const r of results) await expectInvalid(r)
    expect(await kvRow(codeKey('race@example.com'))).toBeNull()
    await expectInvalid(await loginWithCode('race@example.com', code, settings))
})

test('concurrent logins with the right code: exactly one succeeds', async () => {
    await signUpWithPassword('double@example.com', 'double')
    await requestCode('double@example.com')
    const results = await Promise.all([1, 2, 3].map(() => loginWithCode('double@example.com', sent[0].code)))
    expect(results.map(r => r.status).sort()).toEqual([200, 400, 400])
})

test('expired code is rejected', async () => {
    await signUpWithPassword('expired@example.com', 'expired')
    await requestCode('expired@example.com')
    const row = await kvRow(codeKey('expired@example.com'))
    // expiry = now + codeDuration (600 by default); allow a few seconds of test runtime
    expect(row!.expiry - Math.floor(Date.now() / 1000)).toBeGreaterThan(590)
    expect(row!.expiry - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(600)

    await expireKv(codeKey('expired@example.com'))
    await expectInvalid(await loginWithCode('expired@example.com', sent[0].code))
})

test('resend interval: a second request inside it sends nothing and keeps the first code', async () => {
    await signUpWithPassword('resend@example.com', 'resend')
    await requestCode('resend@example.com')
    await requestCode('resend@example.com')
    expect(sent.length).toEqual(1)
    const sentRow = await kvRow(sentKey('resend@example.com'))
    expect(sentRow!.expiry - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(60)

    // once the interval has passed a new code is sent and replaces the first
    await expireKv(sentKey('resend@example.com'))
    await requestCode('resend@example.com')
    expect(sent.length).toEqual(2)

    if (sent[0].code !== sent[1].code) await expectInvalid(await loginWithCode('resend@example.com', sent[0].code))
    expect((await loginWithCode('resend@example.com', sent[1].code)).status).toEqual(200)
})

test('resend interval: inside it the first code stays valid', async () => {
    await signUpWithPassword('resend2@example.com', 'resend2')
    await requestCode('resend2@example.com')
    await requestCode('resend2@example.com')
    expect(sent.length).toEqual(1)
    expect((await loginWithCode('resend2@example.com', sent[0].code)).status).toEqual(200)
})

test('newest code wins', async () => {
    const settings = codeSettings({resendInterval: 0})
    await signUpWithPassword('newest@example.com', 'newest', settings)
    await requestCode('newest@example.com', settings)
    // 1 in a million the two codes are equal; request again until they differ
    for (let i = 0; i < 5 && (sent.length < 2 || sent[sent.length - 1].code === sent[0].code); i++)
        await requestCode('newest@example.com', settings)
    const first = sent[0].code
    const newest = sent[sent.length - 1].code
    expect(newest).not.toEqual(first)

    await expectInvalid(await loginWithCode('newest@example.com', first, settings))
    expect((await loginWithCode('newest@example.com', newest, settings)).status).toEqual(200)
})

test('unknown email with signUp false: 200, no email, no user, no code', async () => {
    const res = await call('table/users/auth/request-login-code', {email: 'nobody@example.com'})
    expect(res.status).toEqual(200)
    expect(await res.json()).toEqual({sent: true})
    expect(sent.length).toEqual(0)
    expect(await userRow('nobody@example.com')).toBeNull()
    expect(await kvRow(codeKey('nobody@example.com'))).toBeNull()

    // same answer as a wrong code for a real account
    await expectInvalid(await loginWithCode('nobody@example.com', '123456'))
    expect(await userRow('nobody@example.com')).toBeNull()
})

test('unknown and known emails get the same response', async () => {
    await signUpWithPassword('known@example.com', 'known')
    const known = await call('table/users/auth/request-login-code', {email: 'known@example.com'})
    const unknown = await call('table/users/auth/request-login-code', {email: 'unknown@example.com'})
    expect(known.status).toEqual(unknown.status)
    expect(await known.text()).toEqual(await unknown.text())
    expect(known.headers.get('X-Mock-Email')).toBeNull()
    expect(unknown.headers.get('X-Mock-Email')).toBeNull()
    expect(sent.map(s => s.to)).toEqual(['known@example.com'])
})

test('signUp true: first code login creates a verified user with field defaults', async () => {
    const settings = codeSettings({signUp: true})
    await requestCode('new.person@example.com', settings)
    expect(sent.length).toEqual(1)
    expect(sent[0].to).toEqual('new.person@example.com')
    expect(await userRow('new.person@example.com')).toBeNull() // not created until the code is used

    const res = await loginWithCode('new.person@example.com', sent[0].code, settings)
    expect(res.status).toEqual(200)
    const json = await res.json() as any
    expect(json.record.email).toEqual('new.person@example.com')
    expect(json.record.email_verified).toEqual(true)

    const row = await userRow('new.person@example.com')
    expect(row).toMatchObject({id: json.record.id, email_verified: 1, username: 'newperson', name: 'User', role: 'guest'})

    // the next login finds the same user
    await expireKv(sentKey('new.person@example.com'))
    await requestCode('new.person@example.com', settings)
    const res2 = await loginWithCode('new.person@example.com', sent[1].code, settings)
    expect((await res2.json() as any).record.id).toEqual(json.record.id)
})

test('signUp turned off after the code was sent: no user is created', async () => {
    const on = codeSettings({signUp: true})
    await requestCode('late@example.com', on)
    await expectInvalid(await loginWithCode('late@example.com', sent[0].code, codeSettings({signUp: false})))
    expect(await userRow('late@example.com')).toBeNull()
})

test('auth cookie is set when authCookie is configured, and not otherwise', async () => {
    const withCookie = codeSettings({}, {authCookie: {name: 'teeny_auth'}})
    await signUpWithPassword('cookie@example.com', 'cookie', withCookie)
    await requestCode('cookie@example.com', withCookie)
    const res = await loginWithCode('cookie@example.com', sent[0].code, withCookie)
    expect(res.status).toEqual(200)
    const json = await res.json() as any
    const setCookie = res.headers.get('Set-Cookie') ?? ''
    expect(setCookie).toContain(`teeny_auth=${json.token}`)
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('Secure')
    expect(setCookie).toContain('SameSite=Lax')

    await signUpWithPassword('nocookie@example.com', 'nocookie')
    await requestCode('nocookie@example.com')
    const res2 = await loginWithCode('nocookie@example.com', sent[sent.length - 1].code)
    expect(res2.status).toEqual(200)
    expect(res2.headers.get('Set-Cookie')).toBeNull()
})

test('login CSRF: form and text/plain bodies are refused, nothing is consumed, no cookie', async () => {
    const withCookie = codeSettings({}, {authCookie: {name: 'teeny_auth'}})
    await signUpWithPassword('csrf@example.com', 'csrf', withCookie)
    await requestCode('csrf@example.com', withCookie)
    const code = sent[0].code

    const form = await call('table/users/auth/login-with-code', null, {
        settings: withCookie, rawBody: `email=csrf%40example.com&code=${code}`,
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    })
    expect(form.status).toEqual(415)
    expect(form.headers.get('Set-Cookie')).toBeNull()

    // the classic enctype="text/plain" form trick produces a JSON-looking body with a text/plain type
    const plain = await call('table/users/auth/login-with-code', null, {
        settings: withCookie, rawBody: JSON.stringify({email: 'csrf@example.com', code}),
        headers: {'Content-Type': 'text/plain'},
    })
    expect(plain.status).toEqual(415)
    expect(plain.headers.get('Set-Cookie')).toBeNull()

    expect(JSON.parse((await kvRow(codeKey('csrf@example.com')))!.value).a).toEqual(0)
    expect((await loginWithCode('csrf@example.com', code, withCookie)).status).toEqual(200)
})

test('login CSRF: a cross-site fetch gets the tokens but not the cookie', async () => {
    const withCookie = codeSettings({}, {authCookie: {name: 'teeny_auth'}})
    await signUpWithPassword('xsite@example.com', 'xsite', withCookie)
    await requestCode('xsite@example.com', withCookie)
    const res = await loginWithCode('xsite@example.com', sent[0].code, withCookie, {'Sec-Fetch-Site': 'cross-site'})
    expect(res.status).toEqual(200)
    expect((await res.json() as any).token).toBeTruthy()
    expect(res.headers.get('Set-Cookie')).toBeNull()

    await expireKv(sentKey('xsite@example.com'))
    await requestCode('xsite@example.com', withCookie)
    const same = await loginWithCode('xsite@example.com', sent[1].code, withCookie, {'Sec-Fetch-Site': 'same-origin'})
    expect(same.status).toEqual(200)
    expect(same.headers.get('Set-Cookie')).toContain('teeny_auth=')
})

test('email_verified is set, and an unverified account is claimed: old password and sessions stop working', async () => {
    const attacker = await signUpWithPassword('victim@example.com', 'victim')
    expect(attacker.verified).toEqual(false)
    expect((await userRow('victim@example.com')).email_verified).toEqual(0)

    await requestCode('victim@example.com')
    const res = await loginWithCode('victim@example.com', sent[0].code)
    expect(res.status).toEqual(200)
    expect((await res.json() as any).record.email_verified).toEqual(true)
    expect((await userRow('victim@example.com')).email_verified).toEqual(1)

    // the password set before the address was proven no longer works
    expect((await loginPassword('victim@example.com')).status).toEqual(400)
    // and the session created at sign-up is gone
    const refresh = await call('table/users/auth/refresh-token', {refresh_token: attacker.refresh_token}, {
        headers: {Authorization: 'Bearer ' + attacker.token},
    })
    expect(refresh.status).toEqual(401)
})

test('an already verified account keeps its password and sessions', async () => {
    const user = await signUpWithPassword('verified@example.com', 'verified')
    await env.PRIMARY_DB.prepare(`UPDATE users SET email_verified = 1 WHERE id = ?`).bind(user.record.id).run()

    await requestCode('verified@example.com')
    expect((await loginWithCode('verified@example.com', sent[0].code)).status).toEqual(200)

    expect((await loginPassword('verified@example.com')).status).toEqual(200)
    const refresh = await call('table/users/auth/refresh-token', {refresh_token: user.refresh_token}, {
        headers: {Authorization: 'Bearer ' + user.token},
    })
    expect(refresh.status).toEqual(200)
})

test('email is normalised the same way as everywhere else', async () => {
    await signUpWithPassword('adm.in+3.hello@gmail.com', 'gmailuser') // stored as admin@gmail.com
    expect(await userRow('admin@gmail.com')).toBeTruthy()

    await requestCode('ADM.IN+other@GMAIL.com')
    expect(sent.length).toEqual(1)
    expect(sent[0].to).toEqual('admin@gmail.com')

    const res = await loginWithCode('a.d.m.i.n@gmail.com', sent[0].code)
    expect(res.status).toEqual(200)
    expect((await res.json() as any).record.email).toEqual('admin@gmail.com')
})

test('invalid email is a 400, before any lookup', async () => {
    const res = await call('table/users/auth/request-login-code', {email: 'not-an-email'})
    expect(res.status).toEqual(400)
    const res2 = await call('table/users/auth/request-login-code', {})
    expect(res2.status).toEqual(400)
})

test('custom loginCode template and codeLength', async () => {
    const settings = codeSettings({codeLength: 8, codeDuration: 300}, {})
    const auth = settings.tables.find((t: any) => t.name === 'users').extensions.find((e: any) => e.name === 'auth')
    auth.emailTemplates = {loginCode: {subject: '{{CODE}} is your {{APP_NAME}} code', variables: {message_description: 'Valid for {{CODE_DURATION_MINUTES}} min.'}}}
    await signUpWithPassword('template@example.com', 'template', settings)
    await requestCode('template@example.com', settings)
    expect(sent[0].code).toMatch(/^[0-9]{8}$/)
    expect(sent[0].subject).toEqual(`${sent[0].code} is your Teeny App code`)
    expect(sent[0].text).toContain('Valid for 5 min.')
    expect((await loginWithCode('template@example.com', sent[0].code, settings)).status).toEqual(200)
})

test('routes are not registered when emailCode is not enabled', async () => {
    const off = codeSettings()
    delete off.tables.find((t: any) => t.name === 'users').extensions.find((e: any) => e.name === 'auth').emailCode
    expect((await call('table/users/auth/request-login-code', {email: 'a@example.com'}, {settings: off})).status).toEqual(404)
    expect((await call('table/users/auth/login-with-code', {email: 'a@example.com', code: '123456'}, {settings: off})).status).toEqual(404)

    const disabled = codeSettings({enabled: false})
    expect((await call('table/users/auth/request-login-code', {email: 'a@example.com'}, {settings: disabled})).status).toEqual(404)
})

test('request-login-code without an email provider is a 500 for every address', async () => {
    const noEmail = codeSettings()
    delete noEmail.email
    for (const email of ['a@example.com', 'nobody2@example.com']) {
        const res = await call('table/users/auth/request-login-code', {email}, {settings: noEmail})
        expect(res.status).toEqual(500)
        expect((await res.json() as any).message).toEqual('Email not configured')
    }
})

test('request-login-code with email settings but no provider is a 500, before any lookup', async () => {
    const noProvider = codeSettings()
    noProvider.email = {from: mockEmail.from, variables: mockEmail.variables} // not mock, no mailgun/resend/cloudflare
    await signUpWithPassword('noprov@example.com', 'noprov', noProvider)
    for (const email of ['noprov@example.com', 'nobody3@example.com']) {
        const res = await call('table/users/auth/request-login-code', {email}, {settings: noProvider})
        expect(res.status).toEqual(500)
        expect((await res.json() as any).message).toEqual('Email provider not configured')
    }
    expect(await kvRow(codeKey('noprov@example.com'))).toBeNull()
})

test('invalid emailCode config is rejected by the auth extension schema', async () => {
    await signUpWithPassword('badcfg@example.com', 'badcfg')
    for (const emailCode of [{codeLength: 4}, {resendInterval: 700}]) {
        const res = await call('table/users/auth/request-login-code', {email: 'badcfg@example.com'}, {settings: codeSettings(emailCode)})
        expect(res.status).toEqual(400)
        const text = await res.text()
        expect(text).toContain(Object.keys(emailCode)[0])
    }
    expect(sent.length).toEqual(0)
    expect(await kvRow(codeKey('badcfg@example.com'))).toBeNull()
})

test('onSignIn hooks run with provider email-code, created true on the first sign-up and false after', async () => {
    await env.PRIMARY_DB.prepare('CREATE TABLE IF NOT EXISTS _test_signin_events (event TEXT NOT NULL)').run()
    await env.PRIMARY_DB.prepare('DELETE FROM _test_signin_events').run()
    const settings = codeSettings({signUp: true, resendInterval: 0})
    const hook = {'$DB_TEST_SIGNIN_HOOK': 'record'}
    for (const created of [true, false]) {
        sent = []
        await requestCode('hooked@example.com', settings)
        const res = await loginWithCode('hooked@example.com', sent[0].code, settings, hook)
        expect(res.status).toEqual(200)
    }
    const events = (await env.PRIMARY_DB.prepare('SELECT event FROM _test_signin_events ORDER BY rowid').all<any>()).results.map(r => JSON.parse(r.event))
    expect(events.map(e => [e.provider, e.created, e.user.email])).toEqual([['email-code', true, 'hooked@example.com'], ['email-code', false, 'hooked@example.com']])
})

test('a hook that throws blocks the code sign-in: no tokens, no cookie', async () => {
    await env.PRIMARY_DB.prepare('CREATE TABLE IF NOT EXISTS _test_signin_events (event TEXT NOT NULL)').run()
    const settings = codeSettings({}, {authCookie: {name: 'teeny_auth'}})
    await signUpWithPassword('blocked@example.com', 'blockedcode', settings)
    await requestCode('blocked@example.com', settings)
    const res = await loginWithCode('blocked@example.com', sent[0].code, settings, {'$DB_TEST_SIGNIN_HOOK': 'throw'})
    expect(res.status).toEqual(403)
    expect(res.headers.get('set-cookie') ?? '').not.toContain('teeny_auth=')
})

test('saveIdentities: a code sign-in records an email-code identity', async () => {
    await env.PRIMARY_DB.prepare('CREATE TABLE IF NOT EXISTS "_auth_identities" (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, provider TEXT NOT NULL, provider_id TEXT, identity_data TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, provider))').run()
    const settings = codeSettings({signUp: true})
    settings.tables.find((t: any) => t.name === 'users').extensions.find((e: any) => e.name === 'auth').saveIdentities = true
    await requestCode('identity@example.com', settings)
    const res = await loginWithCode('identity@example.com', sent[0].code, settings)
    expect(res.status).toEqual(200)
    const id = ((await res.json()) as any).record.id
    const rows = (await env.PRIMARY_DB.prepare('SELECT provider FROM "_auth_identities" WHERE user_id = ?').bind(id).all<any>()).results
    expect(rows).toEqual([{provider: 'email-code'}])
})

test('the stored code hash is keyed with the global + table JWT secret, not the table secret alone', async () => {
    const settings = codeSettings()
    await signUpWithPassword('keyed@example.com', 'keyeduser', settings)
    await requestCode('keyed@example.com', settings)
    const {h, n} = JSON.parse((await kvRow(codeKey('keyed@example.com')))!.value)
    const auth = settings.tables.find((t: any) => t.name === 'users').extensions.find((e: any) => e.name === 'auth')
    const message = `login_code:users:keyed@example.com:${n}:${sent[0].code}`
    expect(h).toEqual(await hmacSha256Hex(settings.jwtSecret + auth.jwtSecret, message))
    expect(h).not.toEqual(await hmacSha256Hex(auth.jwtSecret, message))
})

test('maxDailyFailures: after that many wrong codes (across codes) even a correct new code fails until the window ends', async () => {
    const settings = codeSettings({maxDailyFailures: 3, resendInterval: 0})
    await signUpWithPassword('capped@example.com', 'cappeduser', settings)
    await requestCode('capped@example.com', settings)
    const wrong = (c: string) => String((Number(c) + 1) % 10 ** c.length).padStart(c.length, '0')
    for (let i = 0; i < 2; i++) await expectInvalid(await loginWithCode('capped@example.com', wrong(sent[0].code), settings))
    sent = []
    await requestCode('capped@example.com', settings) // a new code doesn't reset the daily count
    await expectInvalid(await loginWithCode('capped@example.com', wrong(sent[0].code), settings))
    sent = []
    await requestCode('capped@example.com', settings)
    await expectInvalid(await loginWithCode('capped@example.com', sent[0].code, settings))
    // every attempt counts (4 here: 3 wrong, then the refused correct one)
    const counter = await kvRow('@login_code_fail:users:capped@example.com')
    expect(counter?.value).toEqual('4')
    const now = Math.floor(Date.now() / 1000)
    expect(counter!.expiry).toBeGreaterThan(now + 86000)
    expect(counter!.expiry).toBeLessThanOrEqual(now + 86400 + 5)
})

test('without maxDailyFailures a correct code still works after wrong ones, and nothing is counted', async () => {
    const settings = codeSettings({resendInterval: 0})
    await signUpWithPassword('uncapped@example.com', 'uncappeduser', settings)
    await requestCode('uncapped@example.com', settings)
    const wrong = String((Number(sent[0].code) + 1) % 10 ** 6).padStart(6, '0')
    for (let i = 0; i < 3; i++) await expectInvalid(await loginWithCode('uncapped@example.com', wrong, settings))
    expect((await loginWithCode('uncapped@example.com', sent[0].code, settings)).status).toEqual(200)
    expect(await kvRow('@login_code_fail:users:uncapped@example.com')).toBeNull()
})

// request-password-reset answers the same for every valid address (no account enumeration) and sends after the response
test('request-password-reset: same answer for known and unknown addresses; the email goes out after the response, once per interval', async () => {
    const settings = codeSettings()
    await signUpWithPassword('resetme@example.com', 'resetmeuser', settings)
    sent = []
    const known = await call('table/users/auth/request-password-reset', {email: 'resetme@example.com'}, {settings})
    expect(known.status).toEqual(200)
    expect(await known.json()).toEqual({success: true})
    expect(sent.map(s => s.to)).toEqual(['resetme@example.com'])
    expect(sent[0].subject).toContain('Reset')
    expect(sent[0].text).toContain('/reset-password/')

    sent = []
    const unknown = await call('table/users/auth/request-password-reset', {email: 'nobody-here@example.com'}, {settings})
    expect(unknown.status).toEqual(200)
    expect(await unknown.json()).toEqual({success: true})
    expect(sent).toEqual([])

    const again = await call('table/users/auth/request-password-reset', {email: 'resetme@example.com'}, {settings})
    expect(again.status).toEqual(200)
    expect(sent).toEqual([])
})

test('maxDailyFailures: a successful login clears the count; unknown addresses are counted the same way', async () => {
    const settings = codeSettings({maxDailyFailures: 3, resendInterval: 0})
    await signUpWithPassword('clears@example.com', 'clearsuser', settings)
    await requestCode('clears@example.com', settings)
    const wrong = String((Number(sent[0].code) + 1) % 10 ** 6).padStart(6, '0')
    for (let i = 0; i < 2; i++) await expectInvalid(await loginWithCode('clears@example.com', wrong, settings))
    expect((await loginWithCode('clears@example.com', sent[0].code, settings)).status).toEqual(200)
    expect(await kvRow('@login_code_fail:users:clears@example.com')).toBeNull()
    // an address with no account and no code: the same counter work, so neither count nor timing marks real accounts
    await expectInvalid(await loginWithCode('no-account-here@example.com', '123456', settings))
    expect((await kvRow('@login_code_fail:users:no-account-here@example.com'))?.value).toEqual('1')
})

test('maxDailyFailures: concurrent attempts can not get past the cap', async () => {
    const settings = codeSettings({maxDailyFailures: 3, resendInterval: 0})
    await signUpWithPassword('racecap@example.com', 'racecapuser', settings)
    await requestCode('racecap@example.com', settings)
    const wrong = String((Number(sent[0].code) + 1) % 10 ** 6).padStart(6, '0')
    await Promise.all(Array.from({length: 6}, () => loginWithCode('racecap@example.com', wrong, settings)))
    // the stored code saw at most 3 attempts (the rest were refused at the cap, before the code)
    const row = await kvRow(codeKey('racecap@example.com'))
    expect(JSON.parse(row!.value).a).toBeLessThanOrEqual(3)
})

test('request-password-reset: concurrent requests send one email (the interval is claimed atomically)', async () => {
    const settings = codeSettings()
    await signUpWithPassword('racereset@example.com', 'raceresetuser', settings)
    sent = []
    const res = await Promise.all(Array.from({length: 5}, () => call('table/users/auth/request-password-reset', {email: 'racereset@example.com'}, {settings})))
    expect(res.map(r => r.status)).toEqual([200, 200, 200, 200, 200])
    expect(sent.map(s => s.to)).toEqual(['racereset@example.com'])
})

test('request-password-reset with email settings but no provider is a 500 before answering', async () => {
    const settings = codeSettings({}, {email: {...mockEmail, mock: false}})
    const res = await call('table/users/auth/request-password-reset', {email: 'anyone@example.com'}, {settings})
    expect(res.status).toEqual(500)
    expect((await res.json() as any).message).toEqual('Email provider not configured')
})

test('a failed reset send frees the interval, so a retry sends', async () => {
    const settings = codeSettings()
    await signUpWithPassword('flaky@example.com', 'flakyuser', settings)
    const spy = vi.mocked(EmailSendClient.prototype.sendEmail)
    const original = spy.getMockImplementation()!
    spy.mockImplementationOnce(async () => { throw new Error('provider down') })
    sent = []
    expect((await call('table/users/auth/request-password-reset', {email: 'flaky@example.com'}, {settings})).status).toEqual(200)
    expect(sent).toEqual([])
    spy.mockImplementation(original)
    expect((await call('table/users/auth/request-password-reset', {email: 'flaky@example.com'}, {settings})).status).toEqual(200)
    expect(sent.map(s => s.to)).toEqual(['flaky@example.com'])
})

test('a negative passwordResetEmailDuration means no interval', async () => {
    const settings = codeSettings()
    settings.tables.find((t: any) => t.name === 'users').extensions.find((e: any) => e.name === 'auth').passwordResetEmailDuration = -1
    await signUpWithPassword('nointerval@example.com', 'nointervaluser', settings)
    sent = []
    for (let i = 0; i < 2; i++) expect((await call('table/users/auth/request-password-reset', {email: 'nointerval@example.com'}, {settings})).status).toEqual(200)
    expect(sent.map(s => s.to)).toEqual(['nointerval@example.com', 'nointerval@example.com'])
})

// The answer must not wait for the account lookup: if it did, its timing would tell whether the address has an account
test.each(['request-password-reset', 'request-login-code'])('%s answers before the account lookup finishes', async (route) => {
    const settings = codeSettings()
    let release!: () => void
    const held = new Promise<void>(r => { release = r })
    const realFind = (TableAuthExtension.prototype as any).findUser
    const spy = vi.spyOn(TableAuthExtension.prototype as any, 'findUser').mockImplementation(async function (this: any, ...args: any[]) {
        await held
        return realFind.apply(this, args)
    })
    try {
        const ctx = createExecutionContext()
        const res = await Promise.race([
            app.fetch(new Request('https://example.com/api/v1/table/users/auth/' + route, {
                method: 'POST', body: JSON.stringify({email: 'held@example.com'}),
                headers: {'Content-Type': 'application/json', '$DB_TEST_DATABASE_SETTINGS': JSON.stringify(settings)},
            }), env, ctx),
            new Promise<'waited'>(r => setTimeout(() => r('waited'), 2000)),
        ])
        expect(res === 'waited' ? res : (res as Response).status).toEqual(200)
        release()
        await waitOnExecutionContext(ctx)
    } finally {
        release()
        spy.mockRestore()
    }
})

test('the reset link works when the email goes out: the token is saved before sending', async () => {
    const settings = codeSettings()
    await signUpWithPassword('order@example.com', 'orderuser', settings)
    const spy = vi.mocked(EmailSendClient.prototype.sendEmail)
    const original = spy.getMockImplementation()!
    let tokensAtSend = -1
    spy.mockImplementationOnce(async function (this: any, prop: any) {
        tokensAtSend = (await env.PRIMARY_DB.prepare(`SELECT count(*) AS n FROM "_ddb_internal_kv" WHERE key LIKE '@token_%' AND value LIKE '%reset_password%' AND value LIKE '%order@example.com%'`).first<any>()).n
        return original.call(this, prop)
    })
    expect((await call('table/users/auth/request-password-reset', {email: 'order@example.com'}, {settings})).status).toEqual(200)
    expect(tokensAtSend).toEqual(1)
})

test('refresh-token with a malformed token answers 401, not 500', async () => {
    for (const bad of ['null', 'abc', 'a.b.c', 'eyJ.eyJ.x']) {
        const res = await call('table/users/auth/refresh-token', {refresh_token: 'x'}, {headers: {Authorization: 'Bearer ' + bad}})
        expect([bad, res.status]).toEqual([bad, 401])
    }
})

test('the verification link works when the email goes out: the token is saved before sending', async () => {
    const settings = codeSettings()
    const user = await signUpWithPassword('verifyorder@example.com', 'verifyorder', settings)
    const spy = vi.mocked(EmailSendClient.prototype.sendEmail)
    const original = spy.getMockImplementation()!
    let tokensAtSend = -1
    spy.mockImplementationOnce(async function (this: any, prop: any) {
        tokensAtSend = (await env.PRIMARY_DB.prepare(`SELECT count(*) AS n FROM "_ddb_internal_kv" WHERE key LIKE '@token_%' AND value LIKE '%verify_email%' AND value LIKE '%verifyorder@example.com%'`).first<any>()).n
        return original.call(this, prop)
    })
    const res = await call('table/users/auth/request-verification', {}, {settings, headers: {Authorization: 'Bearer ' + user.token}})
    expect(res.status).toEqual(200)
    expect(tokensAtSend).toEqual(1)
})
