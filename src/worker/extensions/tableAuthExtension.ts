import {z, ZodError} from 'zod'
import {TableExtension} from '../tableExtension'
import {TableAuthExtensionData} from '../../types/tableExtensions'
import {HTTPException} from 'hono/http-exception'
import {$Table} from '../$Table'
import {ident, JsepContext} from '../../sql/parse/jsep'
import {InsertQuery} from '../../sql/build/insert'
import {literalToQuery} from '../../sql/build/query'
import {UpdateQuery} from '../../sql/build/update'
import {DeleteQuery} from '../../sql/build/delete'
import {appendWhere, SelectQuery} from '../../sql/build/select'
import {recordToSqlValues} from '../../sql/parse/parse'
import {JWTPayload, JWTPayload2} from '../../types/jwt'
import {generateNumericCode, generateUid, randomString} from '../../security/random'
import {timingSafeEqual} from '../../security/encryption'
import {InsertParams, SQLLiteral, SQLQuery} from '../../types/sql'
import {passwordProcessors} from '../util/passwordProcessors'
import {Context} from 'hono'
import {normalizeEmail} from '../util/normalizeEmail'
import {checkBlocklist} from '../email/block-list'
import {sqlValSchema} from '../../types/zod/sqlSchemas'
import {tableAuthDataSchema} from '../../types/zod/tableExtensionsSchema'
import {decode} from '@tsndr/cloudflare-worker-jwt'
import {defaultSchema, jwtTokenSchema, uidTokenSchema} from './tableAuthExtension.schema'
import {setupTableAuthExtensionRoutes} from './tableAuthExtension.routes'
import {isUniqueViolationOn} from '../util/sqlConstraintError'
import {FieldError} from '../util/error'
import {hmacSha256Hex, sha256Hex} from '../util/hash'
import {zParseWithPath} from '../../utils/zod'
import {deleteCookie, getCookie, setCookie} from 'hono/cookie'
import {AuthProvider, OAuthExchangeResult} from '../../types/config'
import {envBool} from '../env'
import {isFieldSelectable} from '../../types/config/isFieldSelectable'
import type {SignInEvent} from '../$Database'

type OAuthPreset = Pick<AuthProvider, 'authorizeUrl' | 'tokenUrl' | 'userinfoUrl' | 'scopes' | 'mapping' | 'authorizeParams' | 'userinfoHeaders' | 'userinfoField' | 'trustEmailVerified'>

const OAUTH_PRESETS: Record<string, OAuthPreset> = {
    google: {
        authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl: 'https://oauth2.googleapis.com/token',
        scopes: ['openid', 'email', 'profile'],
        mapping: {avatar: 'picture'},
        authorizeParams: {include_granted_scopes: 'true'},
        // Google ID token always carries email_verified: true for OAuth flows; trust as fallback.
        trustEmailVerified: true,
    },
    github: {
        authorizeUrl: 'https://github.com/login/oauth/authorize',
        tokenUrl: 'https://github.com/login/oauth/access_token',
        userinfoUrl: 'https://api.github.com/user',
        scopes: ['user:email', 'read:user'],
        mapping: {avatar: 'avatar_url', username: 'login'},
        userinfoHeaders: {'User-Agent': 'Teenybase'},
        // GitHub uses a custom exchange handler that filters /user/emails by `verified: true`
        // and returns verified=true explicitly. trustEmailVerified is only used by the generic
        // path, which GitHub doesn't take.
    },
    discord: {
        authorizeUrl: 'https://discord.com/oauth2/authorize',
        tokenUrl: 'https://discord.com/api/oauth2/token',
        userinfoUrl: 'https://discord.com/api/oauth2/@me',
        scopes: ['identify', 'email'],
        userinfoField: 'user',
        // Discord's user object has `verified: boolean` (email verification). Map it.
        mapping: {verified: 'verified'},
    },
    linkedin: {
        authorizeUrl: 'https://www.linkedin.com/oauth/v2/authorization',
        tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
        userinfoUrl: 'https://api.linkedin.com/v2/userinfo',
        scopes: ['openid', 'email', 'profile'],
        mapping: {avatar: 'picture', verified: 'email_verified'},
        // LinkedIn requires email verification at account creation; trust as fallback.
        trustEmailVerified: true,
    },
}

/** Custom exchange handler for providers with non-standard OAuth flows (e.g., GitHub emails, Facebook Graph API, X/Twitter PKCE).
 *  CSRF verification, login, cookie setting, and redirect are handled by the framework — the handler only does token exchange + user info. */
export type OAuthExchangeHandler = (ctx: {
    c: Context,
    code: string,
    callbackUrl: string,
    clientId: string,
    clientSecret: string,
    provider: AuthProvider & {name: string, clientId: string, clientSecret: string, scopes: string[]},
}) => Promise<OAuthExchangeResult>

type UserFields = {
    emailVerified?: boolean
    id: string
    email?: string
    username?: string
    audience?: string[] // roles
    metadata?: string
    // password?: string
    // passwordSalt?: string
}

type UserFieldsAdmin = UserFields & {
    password?: string
    passwordSalt?: string
}

const SALT_LENGTH = 20

/**
 * fetch() to an OAuth provider during the callback. If the provider can't be reached, that is an upstream failure,
 * not a server bug: 502 naming the step, instead of the raw network error as a 500.
 */
async function oauthProviderFetch(step: string, url: string, init?: RequestInit): Promise<Response> {
    try {
        return await fetch(url, init)
    } catch (e) {
        throw new HTTPException(502, {message: `OAuth provider ${step} request failed`, cause: e})
    }
}
/** Parses a provider response body as JSON; a body that isn't JSON (an HTML error page, an empty body) is a 502. */
async function oauthProviderJson<T>(step: string, res: Response): Promise<T> {
    try {
        return await res.json<T>()
    } catch (e) {
        throw new HTTPException(502, {message: `OAuth provider ${step} response is not JSON (HTTP ${res.status})`, cause: e})
    }
}

export class TableAuthExtension extends TableExtension<TableAuthExtensionData> {
    static readonly name = 'auth'
    /** Registry for custom OAuth exchange handlers. Keyed by provider name. */
    static oauthExchangeHandlers: Record<string, OAuthExchangeHandler> = {
        // GitHub needs a separate /user/emails call because /user often returns email: null for private emails
        github: async ({code, callbackUrl, clientId, clientSecret}) => {
            const tokenRes = await oauthProviderFetch('token', 'https://github.com/login/oauth/access_token', {
                method: 'POST',
                headers: {'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json'},
                body: new URLSearchParams({code, client_id: clientId, client_secret: clientSecret, redirect_uri: callbackUrl}),
            })
            const tokenData = await oauthProviderJson<Record<string, any>>('token', tokenRes)
            if (!tokenRes.ok || tokenData.error) throw new HTTPException(400, {message: `Token exchange failed: ${tokenData.error_description || tokenData.error || tokenRes.statusText}`})

            const headers = {'Authorization': `Bearer ${tokenData.access_token}`, 'Accept': 'application/json', 'User-Agent': 'Teenybase'}
            const [userRes, emailsRes] = await Promise.all([
                oauthProviderFetch('userinfo', 'https://api.github.com/user', {headers}),
                oauthProviderFetch('userinfo', 'https://api.github.com/user/emails', {headers}),
            ])
            if (!userRes.ok) throw new HTTPException(400, {message: 'Failed to fetch GitHub user info'})
            const user = await oauthProviderJson<Record<string, any>>('userinfo', userRes)

            let email = user.email as string | null
            if (emailsRes.ok) {
                const emails = await oauthProviderJson<{email: string, primary: boolean, verified: boolean}[]>('userinfo', emailsRes)
                const primary = emails.find(e => e.primary && e.verified) ?? emails.find(e => e.verified)
                if (primary) email = primary.email
            }

            return {
                provider: 'github',
                providerId: String(user.id),
                email: email!,
                name: user.name,
                avatar: user.avatar_url,
                username: user.login,
                verified: true,
                rawData: user,
            }
        },
    }

    readonly mapping
    /**
     * Columns only an admin may write: the audience fields (the JWT `aud` claim, read as `auth.role` in rules),
     * email_verified (the `verified` claim) and the password salt. See {@link _rejectPrivilegedWrites}.
     */
    readonly privilegedFields: string[]
    /** Resolves the auth extension's JWT secret. Public so callers (e.g. platform
     * gateways verifying tokens externally) can sign/verify auth JWTs without
     * going through `_loginWithToken`. */
    jwtSecret: ()=>Promise<string>

    // todo remove c from here
    constructor(data: TableAuthExtensionData, table: $Table, jc: JsepContext, private c: Context) {
        super(tableAuthDataSchema.parse(data), table, jc)
        if (data.name !== TableAuthExtension.name) throw new HTTPException(500, {message: 'Invalid Configuration'})
        if(!this.table.mapping.uid) throw new HTTPException(500, {message: 'Invalid Configuration - id field required'})
        this.jwtSecret = this.table.$db.secretResolver.resolver(this.data.jwtSecret, true, `JWT_SECRET for ${data.name}`)
        const aud = this.table.fieldsUsage.auth_audience
        this.mapping = {
            uid: this.table.mapping.uid,
            username: z.string().optional().parse(this.table.fieldsUsage.auth_username),
            email: z.string().optional().parse(this.table.fieldsUsage.auth_email),
            emailVerified: z.string().optional().parse(this.table.fieldsUsage.auth_email_verified),
            password: z.string().optional().parse(this.table.fieldsUsage.auth_password),
            passwordSalt: z.string().optional().parse(this.table.fieldsUsage.auth_password_salt),
            name: z.string().optional().parse(this.table.fieldsUsage.auth_name),
            avatar: z.string().optional().parse(this.table.fieldsUsage.auth_avatar),
            audience: (aud && !Array.isArray(aud)) ? [z.string().parse(aud)] : aud as string[] | undefined,
            metadata: z.string().optional().parse(this.table.fieldsUsage.auth_metadata),
            // resetSentAt: z.string().optional().parse(this.table.fieldsUsage.auth_reset_sent_at),
            // verificationSentAt: z.string().optional().parse(this.table.fieldsUsage.auth_verification_sent_at),
        } as const
        if(this.mapping.emailVerified && !this.mapping.email) throw new HTTPException(500, {message: 'Invalid Configuration - email field required for emailVerified'})
        if(this.mapping.passwordSalt && !this.mapping.password) throw new HTTPException(500, {message: 'Invalid Configuration - passwordSalt field required for password'})
        this.privilegedFields = [...this.mapping.audience ?? [], this.mapping.emailVerified, this.mapping.passwordSalt]
            .filter((f): f is string => !!f)
        if(this.data.emailCode?.enabled && !this.mapping.email) throw new HTTPException(500, {message: 'Invalid Configuration - email field required for emailCode'})

        setupTableAuthExtensionRoutes.call(this)
    }

    /** OR REPLACE deletes the conflicting user row (e.g. on email), which onDeleteParse forbids for non-admins. */
    private _rejectReplace(query: {or?: string}) {
        if(!this.jc.globals.auth?.admin && query.or?.trim().toUpperCase() === 'REPLACE')
            throw new HTTPException(403, {message: `OR REPLACE is not allowed on the auth table "${this.table.name}"`})
    }

    /**
     * A non-admin request may not write {@link privilegedFields} - not at sign-up, not through insert, update or
     * edit - whatever the table's rules and noInsert/noUpdate flags allow. Otherwise anyone could sign up with
     * `role: "admin"` (or update their own row to it) and pass every `auth.role == 'admin'` rule.
     * Rejected rather than ignored, like noInsert/noUpdate: on these routes the body is the record, so dropping a
     * key would return 200 with a row the client didn't ask for.
     * Admin tokens can write them (e.g. to promote a user), and so can action steps with `applyTableRules: false`,
     * which already bypass rules and noInsert/noUpdate. OAuth/token sign-up builds its own values and never copies
     * client keys. See docs/security.md "Privileged auth fields".
     */
    private _rejectPrivilegedWrites(record: Record<string, unknown>) {
        if(this.jc.globals.auth?.admin || this.table._skipRulesExtension) return
        const denied = this.privilegedFields.filter(f => record[f] !== undefined)
        if(!denied.length) return
        const message = `${denied.join(', ')} can only be set by an admin`
        throw new FieldError(message, Object.fromEntries(denied.map(f => [f, `${f} can only be set by an admin`])), undefined, 403)
    }

    async onInsertParse(query: InsertQuery) {
        this._rejectReplace(query)
        const v = query.values
        const records = Array.isArray(v) ? v : [v]

        for (const record of records) {
            this._rejectPrivilegedWrites(record)

            await this._parsePasswordFieldsInsert(record)

            this._parseUsername(record)

            if (this.mapping.email) this._parseEmail(record)
            if (this.mapping.name) zParseWithPath(defaultSchema.name, (record[this.mapping.name] as SQLLiteral)?.l, [this.mapping.name])

            if (this.mapping.emailVerified) {
                const ev = this.mapping.emailVerified
                // only an admin (or an applyTableRules: false action) can get here with a value, see _rejectPrivilegedWrites
                if (record[ev] !== undefined) zParseWithPath(defaultSchema.emailVerified, (record[ev] as SQLLiteral).l, [ev])
                else if (!this.jc.globals.auth?.admin) record[ev] = {l: false}
            }
        }

        // todo send verification email after insert?
    }

    async onUpdateParse(query: UpdateQuery) {
        this._rejectReplace(query)
        const record = query.set
        this._rejectPrivilegedWrites(record)
        if (this.mapping.email && record[this.mapping.email] !== undefined && !this.jc.globals.auth?.admin)
            this._parseEmailUpdate(record)
        await this._parsePasswordFieldUpdate(record as any, query)
    }

    /**
     * A non-admin changing the email (only possible when the config doesn't set noUpdate on it): validate and
     * normalize it like sign-up, and un-verify the row unless the address is unchanged - otherwise the verified
     * flag would carry over to an address nobody verified. Computed in the UPDATE itself (SET expressions read
     * the old row), so it also holds for multi-row updates. The current session's JWT still carries the old
     * address, so the next refresh-token call fails and the user logs in again with the new one.
     */
    private _parseEmailUpdate(record: Record<string, SQLQuery | SQLLiteral>) {
        const email = this._parseEmail(record)
        const ev = this.mapping.emailVerified
        if(!ev || record[ev] !== undefined) return // applyTableRules: false action that sets it explicitly
        const val = literalToQuery({l: email})
        record[ev] = {
            q: `CASE WHEN ${ident(this.mapping.email!, this.jc)} IS ${val.q} THEN ${ident(ev, this.jc)} ELSE ${literalToQuery({l: false}).q} END`,
            p: val.p,
        }
    }

    async onDeleteParse(query: DeleteQuery, admin?: boolean) {
        // todo
        if(!admin) throw new HTTPException(400, {message: `Not allowed`})
    }

    async onSelectParse(query: SelectQuery) {
        // do nothing
    }

    async onViewParse(query: SelectQuery) {
        return this.onSelectParse(query)
    }

    // why is this required? because this returns a token...
    async signUp(data: Required<InsertParams>['values']){
        if(!this.mapping.username || !this.mapping.password) throw new HTTPException(500, {message: 'Invalid Configuration'})

        const created = await this._createUser(data)
        const {user, session} = await this._signIn(created, {provider: 'password', created: true})

        const ret: {
            token: string,
            refresh_token: string,
            record: Record<string, z.infer<typeof sqlValSchema>>,
            verified?: boolean,
        } = {
            ...session,
            record: this._userToFields(user),
        }
        if(this.mapping.emailVerified) {
            ret.verified = user.emailVerified
            if(!user.emailVerified && this.data.autoSendVerificationEmail){
                await this._afterResponse(this._requestVerification(user).catch((e) => {
                    // inside emailVerifyEmailDuration the extra email is just skipped
                    if(e instanceof HTTPException && e.message === 'Verification email already sent') return
                    console.error(`sign-up: failed to send a verification email for table ${this.table.name}`, e)
                }))
            }
        }

        return ret
    }

    /**
     * The configured email sender. Without one the verification and password-reset routes can't work at all, which is
     * a server capability, not a client mistake or a crash: 501 with a message that says what to configure.
     */
    private _requireEmail() {
        const email = this.table.$db.email
        if(!email) throw new HTTPException(501, {message: 'Email not configured: add an `email` provider to the config to send verification and password reset emails'})
        return email
    }

    async requestVerification(){
        if(!this.mapping.email || !this.mapping.emailVerified) throw new HTTPException(500, {message: 'Invalid Configuration'})
        const auth = this.jc.globals.auth
        if(!auth?.uid) throw new HTTPException(403, {message: 'Unauthorized'})
        if(auth.verified) throw new HTTPException(400, {message: 'Already verified'})
        this._requireEmail()

        const user = await this.getUser(auth.uid)
        if(!user) throw new HTTPException(400, {message: 'User not found'})

        await this._requestVerification(user)
        return this.c.json({success: true})
    }

    confirmRequiresAuth = false // todo make setting
    async confirmVerification(){
        const data = await this.table.$db.getRequestBody()
        if (!data) throw new HTTPException(400, {message: 'Usage: POST /auth/confirm-verification {data} in JSON/FormData'})
        // console.log(data.token)
        const token = uidTokenSchema.parse(data.token)
        if(!token) throw new HTTPException(400, {message: 'Token required'})

        const auth = this.jc.globals.auth
        if(this.confirmRequiresAuth && (!auth || !auth.uid || !auth.sid)) throw new HTTPException(403, {message: 'Unauthorized'})
        const uid = this.confirmRequiresAuth ? auth!.uid! : undefined

        let user = await this._confirmVerification(token, uid)
        // without a session the link signs the user in
        let session: {token: string, refresh_token: string} | undefined
        if(!auth?.sid) ({user, session} = await this._signIn(user, {provider: 'email', created: false}))
        const ret: {
            token?: string,
            refresh_token?: string,
            record: Record<string, z.infer<typeof sqlValSchema>>,
        } = {
            ...session,
            record: this._userToFields(user),
        }
        return this.c.json(ret)
    }

    async requestPasswordReset(){
        if(!this.mapping.email || !this.mapping.password) throw new HTTPException(500, {message: 'Invalid Configuration'})
        // before looking the user up, so the answer doesn't depend on whether the account exists
        this._requireEmail()

        const data = await this.table.$db.getRequestBody()
        if(!data) throw new HTTPException(400, {message: 'Usage: POST /auth/request-password-reset {data} in JSON/FormData'})

        const record = recordToSqlValues(data)
        const email = this._parseEmail(record)

        const auth = this.jc.globals.auth
        // auth is optional here; a signed-in caller can only reset their own password. todo make this configurable
        if(auth?.uid && auth.email !== email) throw new HTTPException(403, {message: 'Unauthorized'})

        // Checked before answering: it doesn't depend on the account, and after the response it could only be logged
        if(!this._requireEmail().hasProvider) throw new HTTPException(500, {message: 'Email provider not configured'})

        // The same answer for every valid address, sent before the lookup: the body and the response time don't tell a
        // caller whether the address has an account. The lookup, the "already sent" interval and the email run after it.
        await this._afterResponse((async () => {
            const user = await this.findUser(email, true)
            if(!user || (auth?.uid && auth.uid !== user.id)) return
            await this._requestPasswordReset(user)
        })().catch((e) => {
            // "already sent" inside passwordResetEmailDuration is expected; anything else is logged for the operator
            if(e instanceof HTTPException && e.message === 'Password reset email already sent') return
            console.error(`request-password-reset: failed to send a reset email for table ${this.table.name}`, e)
        }))

        return this.c.json({success: true})
    }

    async confirmPasswordReset(){
        if(!this.mapping.email || !this.mapping.password) throw new HTTPException(500, {message: 'Invalid Configuration'})
        const data = await this.table.$db.getRequestBody()
        if (!data) throw new HTTPException(400, {message: 'Usage: POST /auth/confirm-password-reset {data} in JSON/FormData'})
        const token = uidTokenSchema.parse(data.token)
        if(!token) throw new HTTPException(400, {message: 'Token required'})
        delete data.token

        const record = recordToSqlValues(data)
        const password = await this._parsePasswordFieldsInsert(record)
        if(!password) throw new HTTPException(400, {message: 'Invalid password'})

        const {user, session} = await this._signIn(await this._confirmPasswordReset(token, record), {provider: 'email', created: false})
        const ret = {
            ...session,
            record: this._userToFields(user),
        } as {
            token: string,
            refresh_token: string,
            record: Record<string, z.infer<typeof sqlValSchema>>,
        }
        return this.c.json(ret)
    }

    async loginWithPassword(data?: Record<string, z.infer<typeof sqlValSchema>>){
        if(!this.mapping.password) throw new HTTPException(500, {message: 'Invalid Configuration'})

        if (!data) throw new HTTPException(400, {message: 'Usage: POST /auth/login-password {data} in JSON'})

        const record = recordToSqlValues(data)
        const username = (this.mapping.email && record[this.mapping.email]) ? this._parseEmail(record) :
            record['identity'] ? zParseWithPath(defaultSchema.identity, record['identity'].l, ["identity"]) :
            this._parseUsername(record)

        const invalid = ()=> new HTTPException(400, {message: 'Invalid username or password'})
        const found = username ? await this.findUser(username, false, true) : null

        const salt = found?.passwordSalt || ''

        const password = await this._parsePasswordFieldsLogin(record as any, salt).catch(e=>{
            if (envBool(this.c.env?.RESPOND_WITH_ERRORS)) throw e
            if (e instanceof HTTPException && e.status >= 500) throw e
            if (!(e instanceof HTTPException) && !(e instanceof z.ZodError)) throw e
            return null
        })

        if(!found || !password || !found.password || !timingSafeEqual(password, found.password)) throw invalid()

        // todo
        // if(this.mapping.emailVerified && !user.emailVerified) throw new HTTPException(400, {message: 'Email not verified'})

        const {user, session} = await this._signIn(found, {provider: 'password', created: false}, true)
        const ret: {
            token: string,
            record: Record<string, z.infer<typeof sqlValSchema>>,
            refresh_token: string,
            verified?: false
        } = {
            ...session,
            record: this._userToFields(user),
        }
        if(this.mapping.emailVerified && !user.emailVerified) ret.verified = false
        return ret
    }

    /**
     * validates token from google, github etc or self(disabled for now) and creates a new session
     */
    async loginWithToken(){
        const tok = this.c.req.header('Authorization')?.replace(/^Bearer /, '')
        if (!tok) throw new HTTPException(400, {message: 'Authorization header required'})
        return this._loginWithToken(tok)
    }

    /**
     * Google One Tap / Sign In with Google: receives credential via form POST, verifies CSRF, logs in and sets auth cookie
     */
    async loginWithGoogleToken(){
        const contentType = this.c.req.header('Content-Type')
        if (!contentType?.includes('application/x-www-form-urlencoded'))
            throw new HTTPException(400, {message: 'Content-Type must be application/x-www-form-urlencoded'})

        const body = await this.c.req.parseBody()
        const credential = body.credential
        const bodyCsrf = body.g_csrf_token

        if (!credential || typeof credential !== 'string') throw new HTTPException(400, {message: 'credential is required'})
        if (!bodyCsrf || typeof bodyCsrf !== 'string') throw new HTTPException(400, {message: 'g_csrf_token is required'})

        const cookieCsrf = getCookie(this.c, 'g_csrf_token')
        if (!cookieCsrf || cookieCsrf !== bodyCsrf) throw new HTTPException(403, {message: 'CSRF token mismatch'})

        const ret = await this._loginWithToken(credential)
        this._setAuthCookie(ret.token)
        return ret
    }

    private async _loginWithToken(tok: string) {
        // The verifier's own errors say what is wrong with the token (unknown issuer, bad signature, wrong audience, no
        // email claim), which is what an integrator needs; anything else (a token that doesn't even decode) is a plain 401.
        const payload = await this.table.$db.jwt.decodeAuth(tok, await this.jwtSecret(), false).catch((e) => {
            if (e instanceof HTTPException) throw e
            return null
        })
        if (!payload) throw new HTTPException(401, {message: 'Unauthorized'})

        if(payload.iss === this.table.$db.jwt.issuer){
            // do nothing
            // todo throw error or refresh session?
            throw new HTTPException(400, {message: 'Use refresh-token endpoint instead'})
        }

        // JWTTokenHelper returns a boolean: the token's email_verified/verified claim, or the issuer's trustEmailVerified.
        // An email the issuer doesn't vouch for must not sign in: it could be anyone's address (pre-account takeover).
        if(payload.verified !== true) throw new HTTPException(400, {message: 'Email not verified: the token must carry email_verified: true, or the issuer must be configured with trustEmailVerified: true'})
        if(!payload.iss) throw new HTTPException(401, {message: 'Unauthorized'})

        return this._loginWithExternalUser(payload.sub, payload.issData ?? {}, payload.iss)
    }

    /**
     * Signs in the owner of a provider-verified email: OAuth callback, google-login, login-token. Callers refuse
     * unverified emails first, so `email` is proven to belong to whoever is signing in.
     * - No row with that email: create one, email_verified true.
     * - A row whose email is verified, or that an earlier external sign-in owns: sign in to it, as before.
     * - A row whose email was never proven (a password sign-up with that address): take it over, see
     *   {@link _takeOverUnprovenUser}. Linking it as-is would let whoever signed up with the address first keep
     *   using the account (pre-account takeover).
     * The identity is recorded in `_auth_identities` (when `saveIdentities` is on) on every one of these paths.
     */
    private async _loginWithExternalUser(email: string, external: Record<string, any>, provider: string) {
        // Normalize email from external provider (OAuth, JWT) — same rules as password sign-up
        if (this.data.normalizeEmail !== false) {
            try { email = normalizeEmail(email) } catch { /* non-fatal */ }
        }
        // The account key is the email. A provider that sends something else (e.g. an opaque user id) can't sign
        // in: matching it against the email column could reach the wrong row. Kept loose on purpose: password
        // sign-up's stricter check rejects non-Latin local parts, which providers do send.
        if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(email))
            throw new HTTPException(401, {message: 'The sign-in provider did not supply a valid email address'})
        // Check disposable email domains (same as password sign-up)
        try {
            checkBlocklist(email, this.table.$db.c.env?.EMAIL_BLOCKLIST)
        } catch (e: any) {
            if (e instanceof HTTPException) throw e
        }
        const signedIn = await this._signInProvenEmail(email, provider, external, true)
        if(!signedIn) throw new HTTPException(401, {message: 'Unauthorized'})
        const {user, session} = signedIn
        const ret: {
            token: string,
            refresh_token: string,
            record: Record<string, z.infer<typeof sqlValSchema>>,
            verified?: boolean,
        } = {
            ...session,
            // we are not returning the user's `name` in the record, which is generally useful for any UI.
            // todo should we include it here if available?
            record: this._userToFields(user),
        }
        if(this.mapping.emailVerified && !user.emailVerified) ret.verified = false

        return ret
    }

    /**
     * Signs in the owner of `email`, whose control of the address the caller has already proven (an external provider
     * vouched for it, or a code sent to it was entered). Shared by external sign-in and email-code login.
     * - No row with that email: create one with email_verified true (through rawInsert, so `createRule` is not
     *   evaluated: the identity is established), when `allowCreate`; otherwise return null.
     * - A row whose email is verified, or that an earlier external sign-in owns: sign in to it.
     * - A row whose email was never proven (a password sign-up with that address): take it over, see
     *   {@link _takeOverUnprovenUser}.
     * Records the identity (when `saveIdentities` is on) and finishes through {@link _signIn}, so `onSignIn` hooks run.
     */
    private async _signInProvenEmail(email: string, provider: string, external: Record<string, any>, allowCreate: boolean) {
        let res = await this.findUser(email, true)
        let created = false
        if(!res) {
            if(!allowCreate) return null
            try {
                res = await this._createUserToken(email, true, external)
                created = true
            } catch (e: any) {
                // Concurrent first login: another in-flight request for this same new email won the INSERT
                // between our findUser() and ours. _createUserToken deliberately does not retry an email
                // collision (a fresh username cannot resolve it), so it lands here. The request's intent -
                // "log this identity in" - is already satisfied by the row the other request wrote, and this
                // caller has already proven control of the email, so adopting that row is safe.
                // Re-read once; if the row still isn't there, the collision was not ours - rethrow.
                if(!isUniqueViolationOn(e, this.mapping.email)) throw e
                res = await this.findUser(email, true)
                if(!res) throw e
            }
        }

        if(!res) throw new HTTPException(401, {message: 'Unauthorized'})
        if(res.email !== email) throw new HTTPException(400, {message: 'Invalid email'})

        // A row this request didn't create, including one a concurrent request created above (it gets the same check:
        // a verified row passes, and the race can't be used to slip an unproven row through).
        if(!created && !(await this._isEmailOwnershipProven(res))) res = await this._takeOverUnprovenUser(res)

        await this._saveIdentity(res.id, provider, external)

        return this._signIn(res, {provider, created, external})
    }

    // region Email code login

    /**
     * Runs `task` after the response (waitUntil). Without an ExecutionContext (e.g. app.request() in tests, or a direct
     * call outside a request) it runs before returning instead, so the route still works.
     */
    private _afterResponse(task: Promise<unknown>): Promise<unknown> | undefined {
        let ctx: {waitUntil(promise: Promise<unknown>): void} | undefined
        try { ctx = this.c.executionCtx } catch { ctx = undefined }
        if(ctx) { ctx.waitUntil(task); return undefined }
        return task
    }

    private _emailCodeSettings() {
        const ec = this.data.emailCode
        if(!ec?.enabled) throw new HTTPException(404, {message: 'Email code login is not enabled'})
        if(!this.mapping.email) throw new HTTPException(500, {message: 'Invalid Configuration - email field required for emailCode'})
        return {
            codeLength: ec.codeLength ?? 6,
            codeDuration: ec.codeDuration ?? 10 * 60,
            maxAttempts: ec.maxAttempts ?? 5,
            resendInterval: ec.resendInterval ?? 60,
            signUp: ec.signUp ?? false,
            maxDailyFailures: ec.maxDailyFailures ?? 0,
        }
    }

    /**
     * POST /auth/request-login-code {email}
     *
     * Always answers `200 {sent: true}` for a valid email, whether or not an account exists, whether or not the
     * resend interval allowed a new code, and whether or not the email could be delivered. Everything that depends
     * on the account (the lookup, the code, the email) runs in waitUntil after the response, so neither the body nor
     * the response time tells a caller if the address has an account.
     * Errors that do not depend on the account: 400 (invalid or blocked email), 500 (no email provider).
     * There is no per-IP limit: put a Cloudflare rate-limiting rule in front of this route (docs/security.md).
     */
    async requestLoginCode(){
        const settings = this._emailCodeSettings()
        const emailClient = this.table.$db.email
        if(!emailClient) throw new HTTPException(500, {message: 'Email not configured'})
        // Checked here, not left to the send in waitUntil: it does not depend on the account, and after the
        // response it could only be logged.
        if(!emailClient.hasProvider) throw new HTTPException(500, {message: 'Email provider not configured'})

        const data = await this.table.$db.getRequestBody()
        if(!data) throw new HTTPException(400, {message: 'Usage: POST /auth/request-login-code {email} in JSON/FormData'})
        const email = this._parseEmail(recordToSqlValues(data))

        // One code email per address per interval. Claimed for every address, known or not, so the outcome carries
        // no account information. Inside the interval the previous code stays valid.
        // Each distinct address leaves an expiring row; db.kv.deleteExpired() removes expired ones.
        if(settings.resendInterval > 0) {
            const claimed = await this.table.$db.kv.claim(this._kvLoginCodeSentKey(email), String(this.getTimestamp()), settings.resendInterval)
            if(!claimed) return this.c.json({sent: true})
        }

        await this._afterResponse(this._sendLoginCode(email, settings).catch((e) => {
            // Not surfaced to the client on purpose (see above). Logged for the operator.
            console.error(`request-login-code: failed to issue a login code for table ${this.table.name}`, e)
        }))
        return this.c.json({sent: true})
    }

    private async _sendLoginCode(email: string, settings: ReturnType<typeof this._emailCodeSettings>) {
        const user = await this.findUser(email, true)
        if(!user && !settings.signUp) return
        const to = user?.email || email

        const emailClient = this.table.$db.email
        if(!emailClient) throw new HTTPException(500, {message: 'Email not configured'})

        const code = generateNumericCode(settings.codeLength)
        // The nonce identifies this code: consuming or burning it deletes the row only if it still holds this code,
        // so a newer code issued in between is never removed by an older request.
        const nonce = randomString(16)
        const record: LoginCodeRecord = {h: await this._loginCodeHash(email, nonce, code), n: nonce, a: 0}
        // A new code replaces the previous one (only the newest is valid) and resets the attempts.
        await this.table.$db.kv.set(this._kvLoginCodeKey(email), JSON.stringify(record), settings.codeDuration)

        const template = this.data.emailTemplates?.loginCode || {}
        await emailClient.sendActionText({
            subject: template.subject || 'Your {{APP_NAME}} login code',
            tags: ['login-code', 'table-' + this.table.name, ...(template.tags || [])],
            to,
            variables: {
                message_title: 'Your login code',
                message_description: 'Enter this code to sign in to {{APP_NAME}}. It expires in {{CODE_DURATION_MINUTES}} minutes.',
                message_footer: 'If you did not request this code, you can ignore this email. Do not share it with anyone.',
                action_text: '{{CODE}}',
                ...template.variables,
                CODE: code,
                CODE_DURATION_MINUTES: String(Math.floor(settings.codeDuration / 60)),
                ...this._getEmailVars(),
            },
        }, {html: template.layoutHtml, text: template.layoutText})
    }

    /**
     * POST /auth/login-with-code {email, code}
     *
     * Every failure (no code, expired, wrong, used up, unknown account) returns the same `400 Invalid or expired code`,
     * so the response does not reveal whether the account exists or how many attempts are left. Signs in like external
     * sign-in ({@link _signInProvenEmail}, provider `email-code`): creates the account when `signUp` is on, takes over
     * a row whose email was never proven. Returns the login-password body, and sets the auth cookie when `authCookie`
     * is configured (not for cross-site requests, see below).
     */
    /**
     * The `login-with-code` route. Login CSRF: the route can set the auth cookie, so a page on another site must not be
     * able to sign the visitor in to the attacker's own account (attacker requests a code for their address, then
     * auto-submits it from their page). HTML forms cannot send application/json (not even with enctype="text/plain"),
     * so requiring it rules out cross-site form posts; cross-site fetches are handled at the cookie in {@link loginWithCode}.
     * Called directly (e.g. from an SSR form handler), {@link loginWithCode} doesn't need a JSON request.
     */
    async loginWithCodeRoute(data?: Record<string, z.infer<typeof sqlValSchema>>){
        const contentType = this.c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase()
        if(contentType !== 'application/json') throw new HTTPException(415, {message: 'login-with-code requires Content-Type: application/json'})
        return this.loginWithCode(data)
    }

    async loginWithCode(data?: Record<string, z.infer<typeof sqlValSchema>>){
        const settings = this._emailCodeSettings()
        if(!data) throw new HTTPException(400, {message: 'Usage: POST /auth/login-with-code {email, code} in JSON'})
        const email = this._parseEmail(recordToSqlValues(data))
        const invalid = () => new HTTPException(400, {message: 'Invalid or expired code'})

        // Format check first: a malformed code cannot match, so it does not use up an attempt.
        const code = typeof data.code === 'string' ? data.code.trim() : ''
        if(code.length !== settings.codeLength || !/^[0-9]+$/.test(code)) throw invalid()

        const kv = this.table.$db.kv
        const key = this._kvLoginCodeKey(email)
        const failKey = this._kvLoginCodeFailKey(email)
        // Daily cap across codes (opt-in): every attempt is counted, atomically and before the code is looked at, for known
        // and unknown addresses alike (so neither the count nor the timing depends on the account), and a successful login
        // clears it. Concurrent attempts can't get past the cap: each one gets its own count from the single UPSERT.
        if(settings.maxDailyFailures > 0 && await kv.incrementCounter(failKey, 24 * 60 * 60) > settings.maxDailyFailures) throw invalid()
        // Count the attempt before comparing, in one statement: concurrent guesses cannot get past maxAttempts.
        const raw = await kv.incrementJsonField(key, '$.a', settings.maxAttempts)
        let stored: LoginCodeRecord | null = null
        try { stored = raw ? JSON.parse(raw) : null } catch { /* handled below */ }
        if(!stored || typeof stored.h !== 'string' || typeof stored.n !== 'string' || typeof stored.a !== 'number') {
            // Same work as a wrong code (one statement + one HMAC), so a caller cannot tell "no code stored for this
            // address" (which can mean "no account") from "wrong code" by the response time.
            await this._loginCodeHash(email, '', code)
            if(raw) await this._afterResponse(kv.remove(key).catch(e => { // unparseable row: drop it
                console.error('login-with-code: failed to delete an unparseable code row', e)
            }))
            throw invalid()
        }

        const hash = await this._loginCodeHash(email, stored.n, code)
        if(!timingSafeEqual(hash, stored.h)) {
            // Last attempt used: delete the code (only if it is still this one) so a new one must be requested.
            // incrementJsonField already refuses further attempts, so this is cleanup and runs after the response:
            // awaiting it would make the last wrong guess slower only when a code exists, i.e. leak that it does.
            if(stored.a >= settings.maxAttempts) await this._afterResponse(kv.removeIfJsonField(key, '$.n', stored.n).catch(e => {
                console.error('login-with-code: failed to delete a used-up code', e)
            }))
            throw invalid()
        }
        // Consume. If another request consumed it (or a new code replaced it) since our increment, this one loses.
        if(!await kv.removeIfJsonField(key, '$.n', stored.n)) throw invalid()
        if(settings.maxDailyFailures > 0) await this._afterResponse(kv.remove(failKey).catch(e => console.error('login-with-code: failed to clear the failure count', e)))


        // The account was deleted, or signUp turned off, after the code was sent: same answer as a wrong code.
        const signedIn = await this._signInProvenEmail(email, 'email-code', {}, settings.signUp)
        if(!signedIn) throw invalid()
        const {user, session} = signedIn

        const ret: {
            token: string,
            refresh_token: string,
            record: Record<string, z.infer<typeof sqlValSchema>>,
        } = {
            ...session,
            record: this._userToFields(user),
        }
        // A cross-site fetch (only possible when CORS allows that origin with credentials) still gets the tokens in the
        // body, which only ever belong to the caller's own account, but never the cookie, which would bind the visitor's
        // browser to that account. Clients that send no Sec-Fetch-Site (non-browsers) get the cookie.
        if(this.c.req.header('Sec-Fetch-Site') !== 'cross-site') this._setAuthCookie(ret.token)
        return ret
    }

    /**
     * HMAC of the code, keyed like the table's tokens (global + table JWT secret), so a copy of the internal KV table
     * does not give the codes away even when the table secret is a literal stored in `$settings` in that same table.
     */
    private async _loginCodeHash(email: string, nonce: string, code: string) {
        const key = await this.table.$db.jwt.signingSecret(await this.jwtSecret())
        return hmacSha256Hex(key, `login_code:${this.table.name}:${email}:${nonce}:${code}`)
    }

    // Keyed by table + normalised email (the code may be for an address with no account yet, when signUp is on).
    // ':' separators: table names cannot contain ':', so the key types and tables can never collide.
    private _kvLoginCodeKey = (email: string)=> '@login_code:' + this.table.name + ':' + email
    private _kvLoginCodeSentKey = (email: string)=> '@login_code_sent:' + this.table.name + ':' + email
    private _kvLoginCodeFailKey = (email: string)=> '@login_code_fail:' + this.table.name + ':' + email

    // endregion Email code login

    /**
     * Whether the existing row's email is known to belong to its owner, so a verified external sign-in may simply
     * sign in to it. With an email_verified column that is the column. Without one nothing records it, so:
     * - no password column: rows can only be created by external sign-ins (or an admin), nobody can hold a
     *   password for them, so there is nothing to take over;
     * - otherwise proven only if `_auth_identities` (saveIdentities) has an identity for the user, i.e. an earlier
     *   verified external sign-in created or took over the row, AND the email column is `noUpdate`: an identity
     *   proves the address the row had then, so if users can change the email (nothing un-verifies it without an
     *   email_verified column) the record proves nothing about the current one.
     *   Otherwise every external sign-in to a password row takes it over again: that ends other sessions and
     *   replaces the password each time, but never locks the user out (they are signed in, and password reset sets a
     *   new password). Documented in docs/config-reference.md "Signing in to an existing account"; adding an
     *   email_verified field avoids it.
     */
    private async _isEmailOwnershipProven(user: UserFields) {
        if(this.mapping.emailVerified) {
            // a noSelect email_verified isn't in the normal lookup (it would read as false): read it with the hidden auth columns
            const field = this.table.fields[this.mapping.emailVerified]
            const row = field && !isFieldSelectable(field, false) ? await this.getUser(user.id, true) : user
            return !!row?.emailVerified
        }
        if(!this.mapping.password) return true
        const identities = this.data.saveIdentities ? this.table.$db.identities : null
        if(!identities || !this.table.fields[this.mapping.email!]?.noUpdate) return false
        return (await identities.findByUserId(user.id)).length > 0
    }

    /**
     * Takes over a row whose email was never proven, for the provider-verified owner of that email: in one UPDATE
     * mark the email verified and replace the password with a random one nobody knows (fresh salt), so a password
     * set by whoever created the row stops working; then end every session of the user. The real owner can set a
     * password with password reset. Access tokens already issued stay valid until they expire (jwtTokenDuration);
     * they can't be refreshed.
     * The UPDATE matches the email too: if the row's email changed since it was read, nothing is taken over.
     */
    private async _takeOverUnprovenUser(user: UserFields): Promise<UserFields> {
        if(!this.mapping.email || !user.email) throw new HTTPException(500, {message: 'Invalid Configuration - email field required'})
        const set: Record<string, SQLLiteral> = {}
        if(this.mapping.emailVerified) set[this.mapping.emailVerified] = {l: true}
        if(this.data.passwordType && this.mapping.password) {
            const salt = this.mapping.passwordSalt ? randomString(SALT_LENGTH) : ''
            set[this.mapping.password] = {l: await this._hashPassword(generateUid() + generateUid(), salt), redact: true}
            if(this.mapping.passwordSalt) set[this.mapping.passwordSalt] = {l: salt, redact: true}
        }
        let updated: UserFields | null = user
        if(Object.keys(set).length) {
            const res = await this.table.$db.rawUpdate(this.table, {
                table: this.jc.tableName,
                where: {
                    q: `${ident(this.mapping.uid, this.jc)} = {:uid} AND ${ident(this.mapping.email, this.jc)} = {:email}`,
                    p: {uid: user.id, email: user.email},
                },
                set,
                returning: this._userFields(),
            })?.run() ?? []
            updated = this._fieldsToUser(res[0])
            if(!updated) throw new HTTPException(409, {message: 'The account changed during sign-in, try again'})
        }
        await this._invalidateAllUserSessions(user.id)
        return updated
    }

    /** Records the external identity in `_auth_identities` when saveIdentities is on. Idempotent per (user, provider). */
    private async _saveIdentity(userId: string, provider: string, external: Record<string, any>) {
        const identities = this.data.saveIdentities ? this.table.$db.identities : null
        if(!identities) return
        const providerId = external?.providerId ?? external?.sub ?? external?.id
        const rawData = external?.rawData ?? external
        await identities.insert(userId, provider, providerId !== undefined && providerId !== null ? String(providerId) : undefined, rawData)
    }

    /**
     * The last step of every sign-in: runs the app's {@link $Database.onSignIn} hooks, then creates the session.
     * A hook that throws leaves no session, and since the caller gets no token it sets no cookie either.
     * After hooks the row is read again so their changes to auth columns are in the token and the response.
     */
    /** @param hasHiddenColumns - `user` was read with every auth column (the password login lookup), so a hidden role is already in it */
    private async _signIn(user: UserFields, input: {provider: string, created: boolean, external?: Record<string, unknown>}, hasHiddenColumns = false) {
        const hooks = this.table.$db.onSignIn
        if(hooks.length) {
            const event: SignInEvent = {
                table: this.table.name,
                user: {...this._userToFields(user), id: user.id},
                provider: input.provider,
                created: input.created,
                external: input.external,
                db: this.table.$db,
            }
            for (const hook of hooks) await hook(event)
        }
        // After a hook (it may change the row), or when the token carries a noSelect column this row was read without
        if(hooks.length || (!hasHiddenColumns && this._tokenHasHiddenColumns())) {
            const fresh = await this.getUser(user.id, true)
            if(!fresh) throw new HTTPException(401, {message: 'Unauthorized'})
            user = fresh
        }
        return {user, session: await this.createSession(user)}
    }

    // region OAuth

    private _getOAuthProvider(name: string) {
        const config = this.table.$db.settings.authProviders?.find(p => p.name === name && p.clientSecret)
        if (!config || !config.name || !config.clientId || !config.clientSecret) {
            throw new HTTPException(404, {message: `OAuth provider not found: ${name}`})
        }
        const preset = OAUTH_PRESETS[name]
        // For OAuth, use the first clientId if an array is provided (array is for JWT audience validation across platforms)
        const clientId = Array.isArray(config.clientId) ? config.clientId[0] : config.clientId
        return {
            ...preset,
            ...config,
            name: config.name,
            clientId,
            clientSecret: config.clientSecret,
            scopes: config.scopes ?? preset?.scopes ?? [],
            mapping: {...preset?.mapping, ...config.mapping},
            authorizeUrl: config.authorizeUrl ?? preset?.authorizeUrl,
            tokenUrl: config.tokenUrl ?? preset?.tokenUrl,
            userinfoUrl: config.userinfoUrl ?? preset?.userinfoUrl,
            authorizeParams: {...preset?.authorizeParams, ...config.authorizeParams},
            userinfoHeaders: {...preset?.userinfoHeaders, ...config.userinfoHeaders},
            userinfoField: config.userinfoField ?? preset?.userinfoField,
        }
    }

    private _oauthCallbackUrl(providerName: string) {
        const origin = new URL(this.c.req.url).origin
        return `${origin}${this.table.$db.apiTableBase}/${this.table.name}/auth/oauth/${providerName}/callback`
    }

    private _setAuthCookie(token: string) {
        const cookieConfig = this.table.$db.settings.authCookie
        if (cookieConfig) {
            setCookie(this.c, cookieConfig.name, token, {
                httpOnly: cookieConfig.httpOnly ?? true,
                secure: cookieConfig.secure ?? true,
                sameSite: cookieConfig.sameSite ?? 'Lax',
                path: cookieConfig.path ?? '/',
                maxAge: cookieConfig.maxAge,
                domain: cookieConfig.domain,
            })
        }
    }

    async oauthAuthorize(providerName: string) {
        const provider = this._getOAuthProvider(providerName)
        if (!provider.authorizeUrl) throw new HTTPException(500, {message: `Missing authorizeUrl for provider: ${providerName}`})

        const clientId = await this.table.$db.secretResolver.resolve(provider.clientId)
        const csrf = randomString(32)

        // Encode csrf + optional frontend redirect in state
        const redirect = this.c.req.query('redirect') || ''
        const state = btoa(JSON.stringify({c: csrf, r: redirect}))

        // Store csrf in cookie for verification on callback
        setCookie(this.c, 'oauth_state', csrf, {
            httpOnly: true,
            secure: true,
            sameSite: 'Lax',
            path: '/',
            maxAge: 600, // 10 min
        })

        const params = new URLSearchParams({
            client_id: clientId,
            redirect_uri: this._oauthCallbackUrl(providerName),
            response_type: 'code',
            scope: provider.scopes.join(' '),
            state,
            ...provider.authorizeParams,
        })

        return this.c.redirect(`${provider.authorizeUrl}?${params.toString()}`)
    }

    async oauthCallback(providerName: string) {
        const provider = this._getOAuthProvider(providerName)

        const code = this.c.req.query('code')
        const stateParam = this.c.req.query('state')
        const error = this.c.req.query('error')
        if (error) throw new HTTPException(400, {message: `OAuth error: ${this.c.req.query('error_description') || error}`})
        if (!code || !stateParam) throw new HTTPException(400, {message: 'Missing code or state'})

        // Verify CSRF from state
        let state: {c: string, r?: string}
        try { state = JSON.parse(atob(stateParam)) } catch { throw new HTTPException(400, {message: 'Invalid state'}) }
        const csrfCookie = getCookie(this.c, 'oauth_state')
        if (!csrfCookie || csrfCookie !== state.c) throw new HTTPException(403, {message: 'CSRF token mismatch'})
        deleteCookie(this.c, 'oauth_state', {path: '/'})

        const clientId = await this.table.$db.secretResolver.resolve(provider.clientId)
        const clientSecret = await this.table.$db.secretResolver.resolve(provider.clientSecret, true, `OAuth client secret for ${providerName}`)
        const callbackUrl = this._oauthCallbackUrl(providerName)

        let result: OAuthExchangeResult

        // Check for custom exchange handler first
        const customHandler = TableAuthExtension.oauthExchangeHandlers[providerName]
        if (customHandler) {
            result = await customHandler({c: this.c, code, callbackUrl, clientId, clientSecret, provider: {...provider}})
        } else {
            result = await this._builtinOAuthExchange(provider, code, callbackUrl, clientId, clientSecret)
        }

        if (!result.email) throw new HTTPException(400, {message: 'Email not available from provider'})
        if (result.verified === false) throw new HTTPException(400, {message: 'Email not verified'})

        const ret = await this._loginWithExternalUser(result.email, result as Record<string, any>, providerName)
        this._setAuthCookie(ret.token)

        const redirectUrl = this._validateRedirectUrl(state.r) || provider.redirectUrl || this.table.$db.settings.appUrl
        return this.c.redirect(redirectUrl)
    }

    private async _builtinOAuthExchange(
        provider: ReturnType<typeof this._getOAuthProvider>,
        code: string, callbackUrl: string, clientId: string, clientSecret: string,
    ): Promise<OAuthExchangeResult> {
        if (!provider.tokenUrl) throw new HTTPException(500, {message: `Missing tokenUrl for provider: ${provider.name}`})

        // Exchange code for token
        const tokenRes = await oauthProviderFetch('token', provider.tokenUrl, {
            method: 'POST',
            headers: {'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json'},
            body: new URLSearchParams({
                code,
                client_id: clientId,
                client_secret: clientSecret,
                redirect_uri: callbackUrl,
                grant_type: 'authorization_code',
            }),
        })
        const tokenData = await oauthProviderJson<Record<string, any>>('token', tokenRes)
        if (!tokenRes.ok || tokenData.error)
            throw new HTTPException(400, {message: `Token exchange failed: ${tokenData.error_description || tokenData.error || tokenData.message || tokenRes.statusText}`})

        // Get user info from id_token or userinfo endpoint
        let userInfo: Record<string, any> | undefined
        if (tokenData.id_token) {
            userInfo = decode(tokenData.id_token).payload as Record<string, any>
        }
        if (provider.userinfoUrl) {
            const headers: Record<string, string> = {'Authorization': `Bearer ${tokenData.access_token}`, 'Accept': 'application/json', ...provider.userinfoHeaders}
            const userinfoRes = await oauthProviderFetch('userinfo', provider.userinfoUrl, {headers})
            if (!userinfoRes.ok) throw new HTTPException(400, {message: 'Failed to fetch user info'})
            let data = await oauthProviderJson<Record<string, any>>('userinfo', userinfoRes)
            if (provider.userinfoField) data = data?.[provider.userinfoField]
            userInfo = data
        }
        if (!userInfo) throw new HTTPException(400, {message: 'No user info available'})

        // Extract fields using mapping
        const mapping = {email: 'email', name: 'name', verified: 'email_verified', ...provider.mapping}
        // Email verification: default false. Only mark verified when the provider explicitly
        // returned a truthy value, OR when the provider is opted in via trustEmailVerified
        // (e.g., Google, Apple, LinkedIn — providers that verify email at account creation).
        // Never default-true: that enables pre-account-takeover via providers that don't validate
        // email. See docs/security.md and Supabase auth (internal/api/external.go) for the same pattern.
        const rawVerified = mapping.verified ? userInfo[mapping.verified] : undefined
        const verified = (rawVerified === true || rawVerified === 1 || rawVerified === 'true')
            ? true
            : (rawVerified === false || rawVerified === 0 || rawVerified === 'false')
                ? false
                : (provider.trustEmailVerified === true)
        return {
            provider: provider.name,
            providerId: (userInfo.sub ?? userInfo.id) ? String(userInfo.sub ?? userInfo.id) : undefined,
            email: userInfo[mapping.email!],
            name: mapping.name ? userInfo[mapping.name] : undefined,
            avatar: mapping.avatar ? userInfo[mapping.avatar] : undefined,
            username: mapping.username ? userInfo[mapping.username] : undefined,
            verified,
            rawData: userInfo,
        }
    }

    // endregion OAuth

    async refreshToken(data: {refresh_token: string}) {
        const tok = this.c.req.header('Authorization')?.replace(/^Bearer /, '')
        if (!tok) throw new HTTPException(400, {message: 'Authorization header required'})
        // todo not really required but can we verify the signature without verifying exp
        let payloadUntrusted: JWTPayload2
        try { payloadUntrusted = decode(tok).payload as JWTPayload2 } catch { throw new HTTPException(401, {message: 'Invalid token'}) }
        if(!payloadUntrusted || typeof payloadUntrusted !== 'object') throw new HTTPException(401, {message: 'Invalid token'})
        if(payloadUntrusted.iss !== this.table.$db.jwt.issuer || !payloadUntrusted.sub || !payloadUntrusted.sid) throw new HTTPException(401, {message: 'Invalid token'})
        const {sub, sid} = payloadUntrusted

        const refreshToken = uidTokenSchema.parse(data.refresh_token)
        const sessionId = z.string().min(10).parse(sid) // todo zod

        // with every auth column: the new token carries noSelect ones too (e.g. a hidden role); the record leaves them out
        let res = await this.findUser(sub, true, true)
        if(!res) throw new HTTPException(401, {message: 'Unauthorized'})

        // if(this.mapping.emailVerified && !res.emailVerified) throw new HTTPException(400, {message: 'Email not verified'})
        if(res.email !== sub) throw new HTTPException(400, {message: 'Invalid email'})

        const token = await this.refreshSession(res, sessionId, refreshToken)

        const ret: {
            token: string,
            refresh_token: string,
            record: Record<string, z.infer<typeof sqlValSchema>>,
            verified?: boolean,
        } = {
            ...token,
            record: this._userToFields(res),
        }
        if(this.mapping.emailVerified && !res.emailVerified) ret.verified = false

        return ret
    }

    async changePassword(){
        if(!this.data.passwordType) throw new HTTPException(500, {message: 'Invalid Configuration'})

        const email = this.jc.globals.auth?.email
        if(!this.jc.globals.auth?.uid || !email) throw new HTTPException(401, {message: 'Unauthorized'})
        if(!this.mapping.password) throw new HTTPException(500, {message: 'Invalid Configuration - password field required'})
        const data = await this.c.req.json()
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HTTPException(400, {message: 'Usage: POST /auth/change-password {data} in JSON'})

        const record = recordToSqlValues(data)
        const res = await this.findUser(email, false, true)
        if(!res) throw new HTTPException(400, {message: 'Invalid user'})

        const salt = res.passwordSalt || ''

        if(this.data.passwordCurrentSuffix) {
            let current = await this._parseCurrentPasswordField(record, salt)
            if(current !== res.password) throw new HTTPException(400, {message: 'Invalid current password'})
        }

        const password = await this._parsePasswordFieldsInsert(record)
        if(!password) throw new HTTPException(400, {message: 'Invalid password'})

        // updateUser uses rawUpdate (no table rules, no noUpdate checks), so the SET is built from the hashed
        // password and new salt only, like _confirmPasswordReset. Other body keys (role, email, email_verified, ...)
        // are ignored and never written.
        const set: Record<string, SQLLiteral> = {[this.mapping.password]: password}
        if(this.mapping.passwordSalt) set[this.mapping.passwordSalt] = record[this.mapping.passwordSalt] as SQLLiteral

        const res2 = await this.updateUser(res.id, set)
        if(!res2 || res2.id !== res.id) throw new HTTPException(500, {message: 'Failed to update password'})

        // Invalidate all other sessions after password change, keep current session active
        await this._invalidateAllUserSessions(res.id, this.jc.globals.auth?.sid ?? undefined)

        return this.c.json({success: true})
    }

    async logout(){
        const auth = this.jc.globals.auth
        if(!auth?.uid || !auth?.sid) throw new HTTPException(401, {message: 'Unauthorized'})

        // const user = await this.getUser(auth.uid)
        // if(!user) throw new HTTPException(400, {message: 'User not found'})

        const sessionKey = this._kvSessionKey(/*user*/{id: auth.uid}, auth.sid)
        await this.table.$db.kv.remove(sessionKey)

        const cookieConfig = this.table.$db.settings.authCookie
        if (cookieConfig) {
            deleteCookie(this.c, cookieConfig.name, {
                path: cookieConfig.path ?? '/',
                domain: cookieConfig.domain,
            })
        }

        return this.c.json({success: true})
    }
    // todo
    // login with token
    // reset/forgot password
    // username change
    // username recovery

    // no point of this for this frontend, just use normal token. auth0 also says no point - https://auth0.com/blog/refresh-tokens-what-are-they-and-when-to-use-them/
    // actually useful to update meta and stuff
    // refresh token

    private async _refreshSession(res: UserFieldsAdmin, session: LoginSession) {
        const data = {
            cid: this.table.data.name,
            user: res.username, // todo: should this be added?
            sub: res.email,
            id: res.id,
            meta: res.metadata,
            sid: session.id, // session id
            // admin: false,
        } as JWTPayload
        if(res.audience && res.audience.length) data.aud = res.audience
        if(res.emailVerified !== undefined) data.verified = res.emailVerified

        const now = this.getTimestamp()
        const refreshToken = generateUid()
        session.tok = refreshToken
        session.rc++
        session.rat = now // Update refreshed at timestamp

        // todo parameter
        const refreshTokenDuration = /*this.data.refreshTokenDuration || */60 * 60 * 24 * 7 // default to 7 days
        const sessionDuration = /*this.data.sessionDuration || */60 * 60 * 24 * 30 // default to 30 days

        // Implement sliding expiration - extend session exp on each refresh
        session.exp = now + sessionDuration

        const sessionKey = this._kvSessionKey(res, session.id)

        // todo limit number of sessions - check how many sessions in table for the user, if more than allowed, deleted the first one
        // overwrite existing session
        await this.table.$db.kv.setMultiple({
            [sessionKey]: JSON.stringify(session),
        }, refreshTokenDuration)

        const token = await this.table.$db.jwt.createJwtToken(data, await this.jwtSecret(), this.data.jwtTokenDuration)

        return {
            token,
            refresh_token: refreshToken,
        }
    }

    private getTimestamp(){
        return Math.floor(Date.now() / 1000) // seconds since epoch
    }

    private async createSession(user: UserFieldsAdmin) {
        // save session and refresh token in the database
        const now = this.getTimestamp()
        const session: LoginSession = {
            id: generateUid(),
            tok: '', // refresh token
            cid: this.table.name,
            uid: user.id,
            sub: user.email,
            rc: 0, // refresh count
            cat: now, // created at
            rat: now, // refreshed at
            exp: now, // expires at (updated in refresh)
            // todo ip etc
        }
        return await this._refreshSession(user, session)
    }

    private async refreshSession(user: UserFieldsAdmin, id: string, token: string) {
        // save session and refresh token in the database
        const sessionKey = this._kvSessionKey(user, id)
        const sessionStr = await this.table.$db.kv.get<string>(sessionKey)

        const now = this.getTimestamp()

        // Parse the JSON string to get the session object
        let session: LoginSession | null = null
        if (sessionStr) {
            try {
                session = JSON.parse(sessionStr)
            } catch (e) {
                console.error(e)
            }
        }

        const isValid = !!session
            && session.tok === token
            && session.uid === user.id
            && (!this.data.maxTokenRefresh || session.rc < this.data.maxTokenRefresh)
            && (session.exp === undefined || session.exp > now)

        if(!isValid || !session) throw new HTTPException(401, {message: 'Invalid session'})

        return await this._refreshSession(user, session)
    }

    /**
     * @param loginId - username or email
     * @param emailOnly
     * @param asAdmin -
     * @private
     */
    private async findUser(loginId: string, emailOnly?: boolean, asAdmin?: false): Promise<UserFields|null>;
    private async findUser(loginId: string, emailOnly: boolean, asAdmin: true): Promise<UserFieldsAdmin|null>;
    private async findUser(loginId: string, emailOnly: boolean = false, asAdmin = false) {
        const username = (!emailOnly && this.mapping.username) ? `${ident(this.mapping.username, this.jc)} = {:loginId}` : null
        const email = this.mapping.email ? `${ident(this.mapping.email, this.jc)} = {:loginId}` : null
        if(!username && !email) throw new HTTPException(500, {message: 'Invalid Configuration'})
        const res = await this.table.$db.rawSelect(this.table, {
            from: this.jc.tableName,
            where: {
                q: (username && email) ? `${username} OR ${email}` : email || username!,
                p: {loginId: loginId}
            },
            selects: this._userFields(true, asAdmin),
            limit: 1,
            _readOnly: true,
        })?.run() ?? []
        return this._fieldsToUser(res[0], true)
    }
    /** @param allFields - every auth column, including noSelect ones (e.g. a hidden role), for building a token. Never hash/salt in the result. */
    private async getUser(id: string, allFields = false) {
        const res = await this.table.$db.rawSelect(this.table, {
            from: this.jc.tableName,
            where: {
                q: `${ident(this.mapping.uid, this.jc)} = {:uid}`,
                p: {uid: id}
            },
            selects: this._userFields(true, allFields),
            limit: 1,
            _readOnly: true,
        })?.run() ?? []
        return this._fieldsToUser(res[0])
    }

    private async updateUser(id: string, data: Record<string, SQLLiteral>) {
        const res = await this.table.$db.rawUpdate(this.table, {
            table: this.jc.tableName,
            where: {
                q: `${ident(this.mapping.uid, this.jc)} = {:uid}`,
                p: {uid: id}
            },
            set: data,
            returning: this._userFields(),
        })?.run() ?? []
        return this._fieldsToUser(res[0])
    }

    private async _createUser(data: Required<InsertParams>['values']) {
        // todo revert and do properly
        let res: any[]
        try {
            res = await this.table.insert({values: data, returning: this._userFields(false)}) ?? []
        } catch (e: any) {
            // D1Error.message is only the label ('Failed to run insert query'); the SQL text lives in
            // data.error / errorMessage, which is what isUniqueViolationOn reads. Keyed on the
            // CONFIGURED column names and anchored, so `email` does not also match `users.email_verified`
            // and `username` does not match `users.username_lower`.
            // FieldError: returned as data.<field> regardless of RESPOND_WITH_ERRORS, so a sign-up form
            // can show the message on the right input; the SQL never reaches the response.
            if (isUniqueViolationOn(e, this.mapping.email)) {
                const message = 'An account with this email already exists'
                throw new FieldError(message, {[this.mapping.email!]: message}, e)
            }
            if (isUniqueViolationOn(e, this.mapping.username)) {
                const message = 'This username is already taken'
                throw new FieldError(message, {[this.mapping.username!]: message}, e)
            }
            throw e
        }
        const user = res ? this._fieldsToUser(res[0]) : null
        if (!user) throw new HTTPException(400, {message: 'Unable to create user'}) // todo maybe tell user it can be because of rules?
        return user
    }

    // this should only be used for auto user creation
    private async _createUserToken(email: string|undefined, verified: boolean, externalData: any, record?:Record<string, SQLLiteral>, values2 ?:Record<string, SQLLiteral>) {
        if(!this.table.data.autoSetUid) throw new HTTPException(500, {message: 'Invalid Configuration - autoSetUid required for auth extension'})
        const values: Record<string, SQLLiteral> = {
            ...record,
            ...values2,
            [this.mapping.uid]: {l: generateUid()},
        }

        // todo check if email, username, name is not null, unique etc and handle that
        if(this.mapping.email && email)
            values[this.mapping.email] = {l: email}
        if(this.mapping.emailVerified)
            values[this.mapping.emailVerified] = {l: verified}
        // username is set inside the insert/retry loop below - it changes per attempt
        if(this.mapping.name)
            values[this.mapping.name] = {l: externalData.name || 'User'}

        // if(this.mapping.avatar) // todo avatar url

        if(this.data.passwordType && this.mapping.password && !values[this.mapping.password]){
            let pass = generateUid()
            const salt = this.mapping.passwordSalt ? randomString(SALT_LENGTH) : ''
            pass = await this._hashPassword(pass, salt)
            values[this.mapping.password] = {l: pass, redact: true}
            if(this.mapping.passwordSalt) values[this.mapping.passwordSalt] = {l: salt, redact: true}
        }

        // Derived from the email local part when the provider supplies no username. The ASCII strip
        // can empty it out entirely (fully non-Latin local parts, e.g. गुजरात@gmail.com) and this path
        // does NOT run _parseUsername, so '' would be written straight through - NOT NULL passes on an
        // empty string - and every later non-Latin sign-up would collide on it and retry into a bare
        // `_<rand>` handle. See issues/open/i18n-auto-generated-username-from-a-non-latin-email-local-part-co.md
        let baseUsername: string = String(externalData?.username ?? '').trim()
            || (email ? email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '') : '')
        if(!baseUsername) {
            // Deterministic, non-empty, ASCII-safe fallback derived from the identity itself, so a repeat
            // sign-up for the same email derives the same base and any retry suffix appends to a real
            // prefix. Starts with a letter, satisfying defaultSchema.username; 'user_' + 12 hex = 17 chars,
            // 22 with the retry suffix, inside max(32).
            baseUsername = 'user_' + (email ? (await sha256Hex(email)).slice(0, 12) : randomString(12).toLowerCase())
        }
        const maxRetries = 5
        let lastError: any = null
        let isConstraintError: boolean = false

        for(let attempt = 0; attempt < maxRetries; attempt++) {
            if(this.mapping.username) {
                // On first attempt, use base username; on retries, append random suffix
                const username = attempt === 0 ? baseUsername : `${baseUsername}_${randomString(4).toLowerCase()}`
                values[this.mapping.username] = {l: username}
            }

            isConstraintError = false
            try {
                const res = await this.table.$db.rawInsert(this.table, {
                    table: this.jc.tableName,
                    values: {...values},
                    returning: this._userFields(),
                })?.run() ?? []
                // the identity is recorded by the caller (_loginWithExternalUser), for created and existing rows alike
                return this._fieldsToUser(res[0])
            } catch (error: any) {
                lastError = error
                // Retry ONLY a username collision: a fresh username cannot resolve an email collision,
                // so that one must surface - _loginWithExternalUser recovers from it by re-reading.
                // Matched on the message text, never on the parsed `code`: since workerd 2026-03-19 D1
                // appends " (extended: SQLITE_CONSTRAINT_UNIQUE)", which parseD1Error's split(':').pop()
                // turns into "SQLITE_CONSTRAINT_UNIQUE)" - the equality that used to gate this retry was
                // therefore always false in production and the loop never ran once (IJ-331).
                isConstraintError = isUniqueViolationOn(error, this.mapping.username)
            }
            if(isConstraintError && attempt < maxRetries - 1) {
                // Retry with a different username
                continue
            }
            // If not a constraint error or max retries reached, throw the error
            break
        }

        // NOTE: _loginWithExternalUser classifies this error with isUniqueViolationOn() to recover from a
        // concurrent first login. If this throw is ever wrapped (e.g. to stop leaking the SQL -
        // issues/resolved/error-response-leaks-sql-with-password-hash.md), the wrapper MUST pass the original
        // error as `cause`, which is what the helper's bounded cause-walk relies on.
        throw lastError || new HTTPException(500, {message: 'Failed to create user after multiple attempts'})
    }

    private _fieldsToUser(res: any, asAdmin?: false): UserFields|null;
    private _fieldsToUser(res: any, asAdmin?: true): UserFieldsAdmin|null;
    private _fieldsToUser(res: any, asAdmin: boolean = false): UserFieldsAdmin|null {
        return res ? {
            id: res[this.mapping.uid],
            username: this.mapping.username ? res[this.mapping.username] : undefined,
            email: this.mapping.email ? res[this.mapping.email] : undefined,
            password: asAdmin && this.mapping.password ? res[this.mapping.password] : undefined,
            passwordSalt: asAdmin && this.mapping.passwordSalt ? res[this.mapping.passwordSalt] : undefined,
            emailVerified: this.mapping.emailVerified ? Boolean(res[this.mapping.emailVerified]) : undefined,
            audience: this.mapping.audience ? this.mapping.audience.map((f) => res[f]).filter(v=>v) : undefined,
            metadata: this.mapping.metadata ? JSON.parse(res[this.mapping.metadata]) : undefined,
        } : null
    }
    private _userToFields(user: UserFields|UserFieldsAdmin) {
        const res = {
            [this.mapping.uid]: user.id,
        } as Record<string, z.infer<typeof sqlValSchema>>
        // `user` may have been read with noSelect columns (login lookup, token building); the record leaves them out
        const shown = (f?: string): f is string => !!f && isFieldSelectable(this.table.fields[f], false)
        if(shown(this.mapping.username)) res[this.mapping.username] = user.username!
        if(shown(this.mapping.email)) res[this.mapping.email] = user.email!
        if(shown(this.mapping.emailVerified)) res[this.mapping.emailVerified] = user.emailVerified!
        if(shown(this.mapping.metadata)) res[this.mapping.metadata] = JSON.stringify(user.metadata)
        return res
    }

    /** The token carries these auth columns; true when one is noSelect, so a row read with the normal select rules lacks it */
    private _tokenHasHiddenColumns() {
        return [this.mapping.username, this.mapping.email, this.mapping.emailVerified, this.mapping.metadata, ...this.mapping.audience ?? []]
            .some(f => !!f && !!this.table.fields[f] && !isFieldSelectable(this.table.fields[f], false))
    }

    private _userFields(identifier = true, asAdmin = false){
        const f = [
            this.mapping.uid, this.mapping.username, this.mapping.email,
            this.mapping.password, this.mapping.passwordSalt,
            this.mapping.emailVerified, ...this.mapping.audience??[],
            this.mapping.metadata,
        ].filter(v => {
            const f = v ? this.table.fields[v]:undefined
            // asAdmin is the extension's own login lookup (password hash and salt included). Everything else is
            // returned or used as a `returning` list, so it follows the normal select rules (no hash/salt, no noSelect)
            return f && (asAdmin || isFieldSelectable(f, false))
        }) as string[]
        const jc = !asAdmin ? this.jc : {
            ...this.jc,
            _checkColumns: !asAdmin, // todo see if we can pass asAdmin(or something) and that would include the password columns
        }
        return !identifier ? f : f.map(v => ident(v, jc))
    }

    /** Validates a user-supplied redirect URL after OAuth login.
     *  - Relative paths (e.g., '/dashboard') are resolved against appUrl.
     *  - If allowedRedirectUrls is configured, checks exact match against that list only (the way to allow app
     *    deep links like `myapp://callback` and other origins).
     *  - If not configured, allows URLs with appUrl's origin: same scheme, host and port. Comparing the hostname only
     *    let `javascript://<host>/%0a...`, `intent://<host>/...`, `http://` for an https app, and other ports through.
     *  Returns the validated absolute URL, or undefined if rejected. */
    private _validateRedirectUrl(url?: string): string | undefined {
        if (!url) return undefined

        const appUrl = this.table.$db.settings.appUrl

        // Resolve relative paths against appUrl (e.g., '/dashboard' → 'https://myapp.com/dashboard')
        let resolved: URL
        try {
            resolved = new URL(url, appUrl)
        } catch { return undefined }

        const allowed = this.table.$db.settings.allowedRedirectUrls
        if (allowed && allowed.length > 0) {
            return allowed.includes(resolved.href) ? resolved.href : undefined
        }

        // No allowlist configured — allow appUrl's origin only. Non-http(s) URLs have the opaque origin 'null'.
        try {
            const appOrigin = new URL(appUrl).origin
            if (appOrigin !== 'null' && resolved.origin === appOrigin) return resolved.href
        } catch { /* invalid appUrl */ }

        return undefined
    }

    // ':' separators, like the login-code keys; the old `@..._sent_at_` markers (kept for the token's lifetime) aren't reused
    /**
     * One email per interval for `key`, claimed atomically before sending, so concurrent requests can't each send one.
     * Throws 400 `message` inside the interval. Returns a function that frees the interval again (only this claim, by
     * its nonce), for when the send fails. `seconds` unset or 0 means the 120 s default; negative means no interval.
     * Every email generates a new token; earlier ones keep working until they expire.
     */
    private async _claimEmailInterval(key: string, seconds: number | undefined, message: string): Promise<(() => Promise<boolean>) | undefined> {
        const interval = Math.ceil(seconds || 2 * 60)
        if(interval <= 0) return undefined
        const nonce = randomString(16)
        const kv = this.table.$db.kv
        if(!await kv.claim(key, JSON.stringify({n: nonce, t: this.getTimestamp()}), interval)) throw new HTTPException(400, {message})
        return () => kv.removeIfJsonField(key, '$.n', nonce)
    }

    private _kvVerificationIntervalKey = (user: UserFields)=> '@email_verification_interval:' + this.table.name + ':' + user.id
    private _kvTokenKey = (token: string)=> '@token_' + token // + this.table.name + user.id
    private _kvSessionKey = (user: {id: string}, id: string)=> '@session_' + this.table.name + user.id + '_' + id // + this.table.name + user.id
    private _kvPasswordResetIntervalKey = (user: UserFields)=> '@password_reset_interval:' + this.table.name + ':' + user.id

    // todo: not transactional with the password update — if this fails, old sessions survive until JWT expiry
    private async _invalidateAllUserSessions(userId: string, exceptSessionId?: string) {
        const prefix = '@session_' + this.table.name + userId + '_'
        const exceptKey = exceptSessionId ? this._kvSessionKey({id: userId}, exceptSessionId) : undefined
        await this.table.$db.kv.removeByPrefix(prefix, exceptKey)
    }

    private _getEmailVars(){
        return {
            APP_NAME: this.table.$db.settings.appName || 'Teeny App',
            APP_URL: this.table.$db.settings.appUrl,
            // todo add RECORD:* for record specific data(username, name, email, role etc) like in pocketbase
        }
    }

    private async _requestVerification(user: UserFields){
        if(!this.mapping.emailVerified) throw new HTTPException(500, {message: 'Invalid Configuration - emailVerified field required'})
        if(!this.mapping.email) throw new HTTPException(500, {message: 'Invalid Configuration - email field required'})
        if(!user.email) throw new HTTPException(500, {message: 'No user'})
        if(user.emailVerified) return

        const release = await this._claimEmailInterval(this._kvVerificationIntervalKey(user), this.data.emailVerifyEmailDuration, 'Verification email already sent')
        try {

            // const token = await this.table.$db.jwt.createJwtToken<{typ: string, cid: string}>({
            //     id: user.id,
            //     sub: user.email,
            //     typ: 'verify_email',
            //     cid: this.table.name,
            // }, await this.jwtSecret(), this.data.emailVerifyTokenDuration || 1 * 60 * 60)
            const token = generateUid()
            // the token is saved before the email goes out, so the link works once it arrives (a failed save sends nothing)
            const verificationTokenKey = this._kvTokenKey(token)
            const emailVerifyTokenDuration = this.data.emailVerifyTokenDuration || 1 * 60 * 60 // 1 hour

            await this.table.$db.kv.set(verificationTokenKey, JSON.stringify({id: user.id, sub: user.email, typ: 'verify_email', cid: this.table.name,}), emailVerifyTokenDuration)

            const email = this._requireEmail()

            const template = this.data.emailTemplates?.verification || {}

            // todo move defaults out of class
            await email.sendActionLink({
                subject: template.subject || 'Verify your {{APP_NAME}} email',
                tags: ['email-verification', 'table-'+this.table.name, ...(template.tags||[])],
                to: user.email,
                variables: {
                    message_title: 'Email Verification',
                    message_description: 'Thank you for joining us at {{APP_NAME}}. Click the button below to verify your email address.',
                    message_footer: 'If you did not request this, please ignore this email.',
                    action_text: 'Verify Email',
                    action_link: '{{APP_URL}}/verify-email/{{TOKEN}}',
                    ...template.variables,
                    TOKEN: token,
                    ...this._getEmailVars(),
                }
            }, {html: template.layoutHtml, text: template.layoutText})
        } catch (e) {
            // nothing was sent: free the interval so a retry can send
            await release?.().catch(err => console.error('failed to release an email interval', err))
            throw e
        }
        // no need to save token as the user is verified when the token is used, or the token expires.
    }

    private async _confirmVerification(token: string, uid?: string){
        if(!this.mapping.emailVerified) throw new HTTPException(500, {message: 'Invalid Configuration - emailVerified field required'})

        const {id, sub} = await this._useToken(token, 'verify_email')
        if(uid && uid !== id) throw new HTTPException(403, {message: 'User mismatch'})

        const user = await this.findUser(sub, true)
        if(!user || user.id !== id) throw new HTTPException(400, {message: 'Invalid user'})
        if(user.emailVerified) return user

        const user2 = await this.updateUser(user.id, {
            [this.mapping.emailVerified]: {l: true},
        })
        if(!user2) throw new HTTPException(500, {message: 'Failed to verify email'})
        return user2
    }

    private async _requestPasswordReset(user: UserFields){
        if(!this.mapping.password) throw new HTTPException(500, {message: 'Invalid Configuration - password field required'})
        if(!user.email) throw new HTTPException(500, {message: 'No user'})

        const release = await this._claimEmailInterval(this._kvPasswordResetIntervalKey(user), this.data.passwordResetEmailDuration, 'Password reset email already sent')
        try {

            // const token = await this.table.$db.jwt.createJwtToken<{typ: string, cid: string}>({
            //     id: user.id,
            //     sub: user.email,
            //     typ: 'reset_password',
            //     cid: this.table.name,
            // }, await this.jwtSecret(), this.data.passwordResetTokenDuration || 60 * 60)
            const token = generateUid()
            // the token is saved before the email goes out, so the link works once it arrives (a failed save sends nothing)
            const resetTokenKey = this._kvTokenKey(token)
            const passwordResetTokenDuration = this.data.passwordResetTokenDuration || 60 * 60 // 1 hour

            await this.table.$db.kv.set(resetTokenKey, JSON.stringify({id: user.id, sub: user.email, typ: 'reset_password', cid: this.table.name}), passwordResetTokenDuration)

            const email = this._requireEmail()

            const template = this.data.emailTemplates?.passwordReset || {}
            await email.sendActionLink({
                subject: template.subject || 'Reset your {{APP_NAME}} password',
                tags: ['password-reset', 'table-'+this.table.name, ...(template.tags||[])],
                to: user.email,
                variables: {
                    message_title: 'Password Reset',
                    message_description: 'Click the button below to reset the password for your {{APP_NAME}} account.',
                    message_footer: 'If you did not request this, you can safely ignore this email.',
                    action_text: 'Reset Password',
                    action_link: '{{APP_URL}}/reset-password/{{TOKEN}}',
                    ...template.variables,
                    TOKEN: token,
                    ...this._getEmailVars(),
                }
            }, {html: template.layoutHtml, text: template.layoutText})
        } catch (e) {
            // nothing was sent: free the interval so a retry can send
            await release?.().catch(err => console.error('failed to release an email interval', err))
            throw e
        }
    }

    // record should have password, passwordSalt
    async _confirmPasswordReset(token: string, record: Record<string, SQLLiteral>){
        if(!this.mapping.password) throw new HTTPException(500, {message: 'Invalid Configuration - password field required'})

        // todo use token after password reset is successful otherwise its annoying
        const {id, sub} = await this._useToken(token, 'reset_password')

        const user = await this.getUser(id)
        if(!user || user.id !== id) throw new HTTPException(400, {message: 'Invalid user'})

        // const resetTokenKey = this._kvPasswordResetTokenKey(user)
        // const tokenSaved = await this.table.$db.kv.get(resetTokenKey)
        // if(token !== tokenSaved) throw new HTTPException(400, {message: 'Invalid token (mismatch)'})

        if(sub !== user.email)  // todo is there any case for this? (pocketbase also has this check for unverified emails)
            throw new HTTPException(400, {message: 'Invalid email'})

        const data = {} as Record<string, SQLLiteral>
        if(this.mapping.passwordSalt) {
            const salt = record[this.mapping.passwordSalt]
            if(!salt.l) throw new HTTPException(500, {message: 'Invalid salt'})
            data[this.mapping.passwordSalt] = salt
        }
        data[this.mapping.password] = record[this.mapping.password]
        if(this.mapping.emailVerified && !user.emailVerified) data[this.mapping.emailVerified] = {l: true}

        const user2 = await this.updateUser(user.id, data)
        if(!user2) throw new HTTPException(500, {message: 'Failed to verify email'})

        // Invalidate all sessions after password reset (caller creates a fresh session after)
        await this._invalidateAllUserSessions(user.id)

        // await this.table.$db.kv.remove(resetTokenKey)

        return user2
    }

    private async _useToken(token: string, typ1: string) {
        const res = await this.table.$db.kv.pop<string>(this._kvTokenKey(token))
        let parsed: { id: string, sub: string, typ: string, cid: string } | null = null
        try {
            parsed = res ? JSON.parse(res) : null
        }catch (e) {
            console.error(e)
        }
        if (!parsed) throw new HTTPException(400, {message: 'Invalid token'})
        const {id, sub, typ, cid} = parsed
        // const {id, sub, typ, cid} = await this.table.$db.jwt.decodeAuth(token, await this.jwtSecret(), false)
        if (!id || !sub) throw new HTTPException(400, {message: 'Invalid token'})
        if (cid !== this.table.name) throw new HTTPException(400, {message: 'Invalid table'})
        if (typ !== typ1) throw new HTTPException(400, {message: 'Invalid token type'})
        return {id, sub}
    }

    private async _hashPassword(password: string, salt: string){
        if (!this.data.passwordType) return ''
        return passwordProcessors[this.data.passwordType].hash(password, salt)
    }

    private _parseUsername(record: Record<string, SQLQuery | SQLLiteral>) {
        if (!this.mapping.username) return
        let val = (record[this.mapping.username] as SQLLiteral)?.l
        if (typeof val !== 'string') throw new HTTPException(400, {message: `${this.mapping.username} must be a value, expressions not support in username`})
        val = zParseWithPath(defaultSchema.username, val, [this.mapping.username])
        record[this.mapping.username] = {l: val}
        return val
    }
    private _parseEmail(record: Record<string, SQLQuery | SQLLiteral>) {
        if (!this.mapping.email) throw new HTTPException(500, {message: 'Invalid Configuration'})
        let val = (record[this.mapping.email] as SQLLiteral)?.l
        if (typeof val !== 'string') throw new HTTPException(400, {message: `${this.mapping.email} must be a value, expressions not support in email`})
        val = zParseWithPath(defaultSchema.email, val, [this.mapping.email])
        if(this.data.normalizeEmail !== false) {
            try{
                val = normalizeEmail(val);
            }catch (e) {
                console.error(e)
                throw new HTTPException(400, {message: `Invalid ${this.mapping.email} format`});
            }
        }
        // Check disposable/throwaway email domains
        try {
            checkBlocklist(val, this.table.$db.c.env?.EMAIL_BLOCKLIST)
        } catch (e: any) {
            if (e instanceof HTTPException) throw e
        }
        record[this.mapping.email] = {l: val}
        return val
    }

    private async _parseCurrentPasswordField(record: Record<string, SQLLiteral>, salt: string) {
        let current = record[this.mapping.password! + this.data.passwordCurrentSuffix!]?.l
        if (!current || typeof current !== 'string') throw new HTTPException(400, {message: `${this.mapping.password! + this.data.passwordCurrentSuffix!} is required`})
        current = zParseWithPath(defaultSchema.password, current, [this.mapping.password! + this.data.passwordCurrentSuffix!])
        delete record[this.mapping.password! + this.data.passwordCurrentSuffix!]
        return await this._hashPassword(current, salt)
    }

    private async _parsePasswordFieldUpdate(record: Record<string, SQLLiteral>, query: UpdateQuery, salt?: string) {
        if (!this.data.passwordType) return
        if (!this.mapping.password) throw new HTTPException(500, {message: 'Invalid Configuration'})
        let password = record[this.mapping.password]?.l
        if (!password) {
            if(record[this.mapping.password]) delete record[this.mapping.password]
            if(this.data.passwordConfirmSuffix && record[this.mapping.password+this.data.passwordConfirmSuffix]) delete record[this.mapping.password+this.data.passwordConfirmSuffix]
            return
        }

        const isAdmin = this.jc.globals.auth?.admin
        if (this.data.passwordCurrentSuffix && !isAdmin) {
            if (!this.mapping.passwordSalt || salt) { // todo get the current salt from the db
                let current = await this._parseCurrentPasswordField(record, salt || '')
                const currentQ = literalToQuery({l: current, redact: true})
                const where = {
                    // the password column is never in the request's column list (isAuthSecretField), so skip the check
                    q: `${ident(this.mapping.password, {...this.jc, _checkColumns: false})} = ${currentQ.q}`,
                    p: currentQ.p
                }
                // const simplify = this.c.req.header('$DB_TEST_PARSE_SIMPLIFY_DISABLE') !== 'true'
                // query.where = query.where ? applyBinaryOperator(query.where, where, 'AND', simplify) : where
                appendWhere(query, where)
            } else {
                throw new HTTPException(400, {message: 'Not supported, use change-password route(TBD)'})
            }
        }
        await this._parsePasswordFieldsInsert(record)
    }
    private async _parsePasswordFieldsInsert(record: Record<string, SQLQuery | SQLLiteral>): Promise<SQLLiteral<string>|null> {
        if (this.data.passwordType) {
            const field = this.mapping.password
            if (!field) throw new HTTPException(500, {message: 'Invalid Configuration'})
            let val = (record[field] as SQLLiteral)?.l
            if (!val) throw new HTTPException(400, {message: `${field} is required`})
            if (typeof val !== 'string') throw new HTTPException(400, {message: `${field} must be a value, expressions not support in password`})
            val = zParseWithPath(defaultSchema.password, val, [field])

            if (this.data.passwordConfirmSuffix) {
                const confirmField = field + this.data.passwordConfirmSuffix
                const confirmVal = (record[confirmField] as SQLLiteral)?.l
                zParseWithPath(z.string({message: `${confirmField} is required`}).min(1), confirmVal, [confirmField])
                zParseWithPath(z.literal(val, {message: `${field} and ${confirmField} do not match`}), confirmVal, [confirmField])
                delete record[confirmField]
            }

            const salt = this.mapping.passwordSalt ? randomString(SALT_LENGTH) : ''
            val = await this._hashPassword(val, salt)

            record[field] = {l: val, redact: true}
            if (this.mapping.passwordSalt) record[this.mapping.passwordSalt] = {l: salt, redact: true}
            return record[field] as SQLLiteral<string>
        } else if (this.mapping.password) {
            throw new HTTPException(500, {message: 'Invalid Configuration'})
        }
        return null
    }
    private async _parsePasswordFieldsLogin(record: Record<string, SQLLiteral<string>>, salt: string) {
        if (!this.data.passwordType) return
        const field = this.mapping.password
        if (!field) throw new HTTPException(500, {message: 'Invalid Configuration'})
        let val = (record[field])?.l
        if (typeof val !== 'string') throw new HTTPException(400, {message: `${field} must be a value, expressions not support in password`})
        val = zParseWithPath(defaultSchema.password, val, [field])
        val = await this._hashPassword(val, salt)
        record[field] = {l: val, redact: true}
        return val
    }

}

export type LoginSession = {
    id: string
    tok: string // refresh token
    cid: string // collection/table id
    uid: string // user id
    sub?: string // user email
    cat: number // created at
    rat: number // refreshed at
    exp?: number // expires at
    rc: number // refresh count
    // todo: ip, user agent, etc
}

/** Stored login code (internal KV value, JSON). The code itself is never stored. */
type LoginCodeRecord = {
    h: string // hmac of the code, see _loginCodeHash
    n: string // nonce, identifies this code
    a: number // attempts used
}
