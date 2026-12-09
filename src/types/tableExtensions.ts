import {TableExtensionData} from './table'

export interface TableRulesExtensionData extends TableExtensionData{
    name: "rules"
    /**
     * Expression filter for list/select queries. Converted to a SQL WHERE clause.
     * `null` blocks all non-admin access (403). Admin requests bypass all rules.
     */
    listRule: string | null
    /**
     * Expression filter for single-record view. Converted to a SQL WHERE clause.
     * `null` blocks all non-admin access (403). Admin requests bypass all rules.
     */
    viewRule: string | null
    /**
     * Expression guard for insert operations. Evaluated against the new record values at parse time.
     * `null` blocks all non-admin access (403). Admin requests bypass all rules.
     */
    createRule: string | null
    /**
     * Expression filter for update operations. Converted to a SQL WHERE clause.
     * `null` blocks all non-admin access (403). Admin requests bypass all rules.
     */
    updateRule: string | null
    /**
     * Expression filter for delete operations. Converted to a SQL WHERE clause.
     * `null` blocks all non-admin access (403). Admin requests bypass all rules.
     */
    deleteRule: string | null
}

export type PasswordTypes = 'sha256'

/** Settings for email code (passwordless OTP) login. See `TableAuthExtensionData.emailCode`. */
export interface TableAuthEmailCodeSettings {
    /** Register the `request-login-code` and `login-with-code` routes. */
    enabled: boolean
    /**
     * Number of digits in the code (6 to 12).
     * @default 6
     */
    codeLength?: number
    /**
     * How long a code stays valid, in seconds (60 to 86400).
     * @default 600 (10 minutes)
     */
    codeDuration?: number
    /**
     * Wrong guesses allowed per code (1 to 20). When they are used up the code is deleted and a new one must be requested.
     * @default 5
     */
    maxAttempts?: number
    /**
     * Minimum seconds between two code emails to the same address (0 to 86400, and not longer than
     * `codeDuration`, or a code could expire while a new one cannot be requested). Requests inside the interval
     * still get `200 {sent: true}` but send nothing and keep the previous code valid. 0 disables the interval
     * (not recommended: every new code also resets the guess counter).
     * @default 60
     */
    resendInterval?: number
    /**
     * When true, the first successful code login for an email with no account creates the user (the same way
     * OAuth first login does, so `createRule` is not evaluated; see docs). When false, unknown emails get no
     * email and no account, and the response is the same as for known ones.
     * @default false
     */
    signUp?: boolean
    /**
     * Code attempts allowed per address in 24 hours, across all codes (every attempt counts, for addresses with and
     * without an account; a successful login clears the count). Once reached, every code login for that address fails
     * (`400 Invalid or expired code`) until the window ends. Without it, each new code allows `maxAttempts` more guesses.
     * The trade-off: anyone who knows an address can lock its code login for a day with a few requests, silently (no
     * email is sent) and repeatedly. Use it with a per-IP rate limit, and keep another way to sign in. Unset or 0: off.
     */
    maxDailyFailures?: number
}

export interface TableAuthExtensionData extends TableExtensionData {
    name: "auth"
    /**
     * Table-level JWT signing secret. Concatenated with the global `DatabaseSettings.jwtSecret`
     * to form the actual signing key (globalSecret + tableSecret).
     * Prefix with `$` to resolve from environment variables (e.g. `'$JWT_SECRET'`).
     */
    jwtSecret: string
    /** JWT access token expiry in seconds. Required. */
    jwtTokenDuration: number
    /** Maximum number of times a token can be refreshed before requiring re-login. Set to 0 for unlimited. Required. */
    maxTokenRefresh: number
    /**
     * Password hashing algorithm. Currently only `'sha256'` is supported.
     * @default 'sha256'
     */
    passwordType: PasswordTypes
    /**
     * Suffix appended to the password field name to create an additional request body field
     * for password confirmation. For example, if the password field is `password` and suffix
     * is `'Confirm'`, the sign-up/update request body must include both `password` and
     * `passwordConfirm` with matching values. The confirm field is validated and then
     * stripped before storage.
     * When not set, only the password field is required.
     */
    passwordConfirmSuffix?: string
    /**
     * Suffix appended to the password field name to create an additional request body field
     * for current password verification. For example, if the password field is `password` and
     * suffix is `'Current'`, the update request body must include `passwordCurrent` containing
     * the user's existing password. Verified against the stored hash before allowing the change.
     * Only enforced for non-admin users.
     * Set to empty string to disable (not recommended).
     * @default 'Current'
     */
    passwordCurrentSuffix?: string
    /**
     * Password reset token validity in seconds.
     * @default 3600 (1 hour)
     */
    passwordResetTokenDuration?: number
    /**
     * Email verification token validity in seconds.
     * @default 3600 (1 hour)
     */
    emailVerifyTokenDuration?: number
    /**
     * Minimum interval in seconds between password reset emails to prevent spam.
     * @default 120 (2 minutes)
     */
    passwordResetEmailDuration?: number
    /**
     * Minimum interval in seconds between verification emails to prevent spam.
     * @default 120 (2 minutes)
     */
    emailVerifyEmailDuration?: number
    /**
     * Automatically send a verification email on sign-up. Requires email service to be configured.
     * @default false
     */
    autoSendVerificationEmail?: boolean
    /**
     * Normalize email addresses before storage and lookup.
     * Applies: lowercase, trim, punycode domain normalization, and provider-specific rules
     * (gmail/googlemail: remove dots and plus-addressing, hotmail/live/outlook/yahoo: remove plus-addressing).
     * @default true
     */
    normalizeEmail?: boolean
    /**
     * Save OAuth provider identity data (raw profile, provider ID) in the `_auth_identities` table.
     * @default false
     */
    saveIdentities?: boolean

    /**
     * Passwordless login with a one-time code sent by email (`request-login-code` + `login-with-code` routes).
     * Needs an `auth_email` field and an email provider (`email` in the database settings).
     * The routes are only registered when `enabled` is true.
     */
    emailCode?: TableAuthEmailCodeSettings

    /** Custom email templates for verification, password reset and login code emails. */
    emailTemplates?: Partial<Record<'verification' | 'passwordReset' | 'loginCode', {
        subject?: string,
        variables?: Record<string, any>
        /** Extra email tags, added to the built-in ones for this email (see `email.tags`). */
        tags?: string[],
        layoutHtml?: string | string[]
        layoutText?: string | string[]
    }>>

    // todo implement these in backend
    // onlyVerified?: boolean // only allow auth for verified users
    // minPasswordLength?: number // default = 8?
    // onlyEmailDomains?: string[]|null // only allow certain email domains
    // exceptEmailDomains?: string[]|null // do not allow certain email domains
    // allowEmailAuth?: boolean // allow email based auth
    // allowUsernameAuth?: boolean // allow username based auth
    // allowOAuth2Auth?: boolean // allow oauth2 based auth
    // manageRule?: string | null // allow oauth2 based auth

    // todo
    // requireEmail?: boolean // always require when email field exists or dictate by not null?
}
