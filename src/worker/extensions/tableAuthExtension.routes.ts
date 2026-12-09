import {z} from 'zod'
import {defaultSchema, jwtTokenSchema, uidTokenSchema} from './tableAuthExtension.schema'
import type {TableAuthExtension} from './tableAuthExtension'

export function setupTableAuthExtensionRoutes(this: TableAuthExtension){
    const routeZod = {
        '/auth/login-token': ()=>({
            description: 'Login with token',
            request: {headers: z.object({Authorization: z.string().min(10)})},
            responses: {
                '200': {
                    description: 'Success',
                    content: {'application/json': {
                            schema: z.object({
                                token: jwtTokenSchema,
                                refresh_token: uidTokenSchema,
                                verified: z.boolean().optional().describe('Email verified. (only returned if false)')
                            }),
                        }},
                },
            }
        }),
        '/auth/refresh-token': ()=>({
            description: 'Refresh login token',
            request: {headers: z.object({Authorization: z.string().min(10)}), body: {
                    required: true,
                    content: {'application/json': {schema: z.object({
                                refresh_token: uidTokenSchema.describe('Refresh token provided with the token on login/refresh'),
                            })}},
                }},
            responses: {
                '200': {
                    description: 'Success',
                    content: {'application/json': {
                            schema: z.object({
                                token: jwtTokenSchema,
                                refresh_token: uidTokenSchema,
                                verified: z.boolean().optional().describe('Email verified. (only returned if false)')
                            }),
                        }},
                },
            }
        }),
        '/auth/logout': ()=>({
            description: 'Logout. Invalidates the current session. (requires login)',
            request: {},
            responses: {
                '200': {
                    description: 'Success',
                    content: {'application/json': {
                            schema: z.object({success: z.literal(true),}),
                        }},
                },
            }
        }),
        '/auth/sign-up': ()=>({
            description: 'Sign up. (similar to insert, but returns the login token along with the record)',
            request: {body: {
                    required: true,
                    content: {'application/json': {schema: this.table.zodSchema}}, // todo we can pick the fields here based on user fields mapping
                    description: 'Data to insert in the table along with passwordConfirm',
                }},
            responses: {
                '200': {
                    description: 'Success',
                    content: {'application/json': {
                            schema: z.object({
                                token: jwtTokenSchema,
                                refresh_token: uidTokenSchema,
                                verified: z.boolean().optional().describe('Email verified.'),
                                record: this.table.zodSchema, // todo we can pick the fields here based on user fields mapping
                            }),
                        }},
                },
            }
        }),
        '/auth/login-password': ()=>({
            description: 'Login with password',
            request: {body: {
                    required: true,
                    content: {'application/json': {schema: z.object({
                                identity: defaultSchema.identity.describe('Email or username'),
                                // [this.mapping.password]: defaultSchema.password,
                            }).or(z.record(z.string(), z.unknown()))}}, // todo we can pick the fields here based on user fields mapping
                    description: 'identity/email/username and password',
                }},
            responses: {
                '200': {
                    description: 'Success',
                    content: {'application/json': {
                            schema: z.object({
                                token: jwtTokenSchema,
                                refresh_token: uidTokenSchema,
                                record: this.table.zodSchema, // todo we can pick the fields here based on user fields mapping
                            }),
                        }},
                },
            }
        }),
        '/auth/change-password': ()=>({
            description: 'Change password',
            request: {body: {
                    required: true,
                    content: {'application/json': {schema: z.object({
                                // [this.mapping.password]: defaultSchema.password,
                            }).or(z.record(z.string(), z.unknown()))}}, // todo we can pick the fields here based on user fields mapping
                    description: 'The current password, new password and new password confirm and changes the password',
                }},
            responses: {
                '200': {
                    description: 'Success',
                    content: {'application/json': {
                            schema: z.object({
                                success: z.literal(true),
                            }),
                        }},
                },
            }
        }),
        '/auth/request-password-reset': ()=>({
            description: 'Request password reset. Always returns {success: true} for a valid email, whether or not an account exists; the reset email is sent after the response, to existing accounts only, and at most once per passwordResetEmailDuration. (doesn\'t require login)',
            request: {
                body: {
                    required: true,
                    content: {'application/json': {schema: z.object({
                                // email: defaultSchema.identity.describe('Email field'), // todo
                            }).or(z.record(z.string(), z.unknown()))}},
                    description: 'identity/email/username',
                }
            },
            responses: {
                '200': {
                    description: 'Success',
                    content: {'application/json': {
                            schema: z.object({success: z.literal(true),}),
                        }},
                },
            }
        }),
        '/auth/confirm-password-reset': ()=>({
            description: 'Confirm password reset. Sends an email to the user with a token to reset the password.',
            request: {
                body: {
                    required: true,
                    content: {'application/json': {schema: z.object({
                                token: uidTokenSchema,
                            }).or(z.record(z.string(), z.unknown()))}}, // todo password fields
                    description: 'token and new password and new password confirm',
                }
            },
            responses: {
                '200': {
                    description: 'Success',
                    content: {'application/json': {
                            schema: z.object({
                                token: jwtTokenSchema,
                                refresh_token: uidTokenSchema,
                                record: this.table.zodSchema, // todo we can pick the fields here based on user fields mapping
                            }),
                        }},
                },
            }
        }),
        '/auth/request-verification': ()=>({
            description: 'Request email verification. Sends an email to the user with a token to verify. (requires login)',
            request: {},
            responses: {
                '200': {
                    description: 'Success',
                    content: {'application/json': {
                            schema: z.object({success: z.literal(true),}),
                        }},
                },
            }
        }),
        '/auth/confirm-verification': ()=>({
            description: 'Confirm email verification with token. Returns token and refresh token if not authenticated',
            request: {
                body: {
                    required: true,
                    content: {'application/json': {schema: z.object({
                                token: uidTokenSchema,
                            })}},
                    description: 'jwt token received in the email',
                }
            },
            responses: {
                '200': {
                    description: 'Success',
                    content: {'application/json': {
                            schema: z.object({
                                token: jwtTokenSchema.optional(),
                                refresh_token: uidTokenSchema.optional(),
                                record: this.table.zodSchema, // todo we can pick the fields here based on user fields mapping
                            }),
                        }},
                },
            }
        }),
        '/auth/request-login-code': ()=>({
            description: 'Request a one-time login code by email (passwordless login). Always returns {sent: true} for a valid email, whether or not an account exists; the code is only sent to existing accounts, or to any address when emailCode.signUp is enabled. Requests inside emailCode.resendInterval send nothing.',
            request: {
                body: {
                    required: true,
                    content: {'application/json': {schema: z.object({
                                [this.mapping.email || 'email']: defaultSchema.email.describe('Email address'),
                            })}},
                    description: 'email (the auth_email field)',
                }
            },
            responses: {
                '200': {
                    description: 'Accepted',
                    content: {'application/json': {
                            schema: z.object({sent: z.literal(true)}),
                        }},
                },
            }
        }),
        '/auth/login-with-code': ()=>({
            description: 'Log in with the code from request-login-code. Marks the email verified. Creates the account on first login when emailCode.signUp is enabled. Sets the auth cookie if authCookie is configured. Any failure returns 400 "Invalid or expired code".',
            request: {
                body: {
                    required: true,
                    content: {'application/json': {schema: z.object({
                                [this.mapping.email || 'email']: defaultSchema.email.describe('Email address'),
                                code: z.string().regex(/^[0-9]+$/).describe('The code from the email (digits, as a string)'),
                            })}},
                    description: 'email and code',
                }
            },
            responses: {
                '200': {
                    description: 'Success. Auth token is also set as a cookie if authCookie is configured.',
                    content: {'application/json': {
                            schema: z.object({
                                token: jwtTokenSchema,
                                refresh_token: uidTokenSchema,
                                record: this.table.zodSchema, // todo we can pick the fields here based on user fields mapping
                            }),
                        }},
                },
            }
        }),
        '/auth/google-login': ()=>({
            description: 'Google One Tap / Sign In with Google. Receives credential via form POST, verifies CSRF, logs in and sets auth cookie.',
            request: {
                body: {
                    required: true,
                    content: {'application/x-www-form-urlencoded': {schema: z.object({
                                credential: z.string().min(1).describe('Google JWT ID token'),
                                g_csrf_token: z.string().min(1).describe('CSRF token (must match g_csrf_token cookie)'),
                                select_by: z.string().optional().describe('How the credential was selected'),
                            })}},
                },
                // cookies: z.object({ g_csrf_token: z.string() }), // todo model as cookie parameter in OpenAPI
            },
            responses: {
                '200': {
                    description: 'Success. Auth token is also set as a cookie if authCookie is configured.',
                    content: {'application/json': {
                            schema: z.object({
                                token: jwtTokenSchema,
                                refresh_token: uidTokenSchema,
                                verified: z.boolean().optional().describe('Email verified. (only returned if false)'),
                            }),
                        }},
                },
            }
        }),
        '/auth/oauth/:provider': ()=>({
            description: 'Start OAuth authorization flow. Redirects to provider\'s authorize URL.',
            request: {
                params: z.object({provider: z.string().min(1).describe('OAuth provider name')}),
                query: z.object({redirect: z.string().optional().describe('Frontend URL to redirect after auth')}),
            },
            responses: {
                '302': {description: 'Redirect to OAuth provider'},
            }
        }),
        '/auth/oauth/:provider/callback': ()=>({
            description: 'OAuth callback. Exchanges code for token, creates session, sets auth cookie and redirects.',
            request: {
                params: z.object({provider: z.string().min(1).describe('OAuth provider name')}),
                query: z.object({
                    code: z.string().min(1).describe('Authorization code from provider'),
                    state: z.string().min(1).describe('State parameter for CSRF verification'),
                }),
                // cookies: z.object({ oauth_state: z.string() }), // todo model as cookie parameter in OpenAPI
            },
            responses: {
                '302': {description: 'Redirect to frontend after successful login'},
            }
        }),
    }

    // todo make parameter to enable/disable this endpoint when external auth is used
    this.routes.push({
        method: 'post', path: '/auth/login-token',
        handler: this.loginWithToken.bind(this),
        zod: routeZod['/auth/login-token'],
    })
    this.routes.push({
        method: 'post', path: '/auth/google-login',
        handler: this.loginWithGoogleToken.bind(this),
        zod: routeZod['/auth/google-login'],
    })
    this.routes.push({
        method: 'get', path: '/auth/oauth/:provider',
        handler: {raw: async (params) => this.oauthAuthorize(params!.provider)},
        zod: routeZod['/auth/oauth/:provider'],
    })
    this.routes.push({
        method: 'get', path: '/auth/oauth/:provider/callback',
        handler: {raw: async (params) => this.oauthCallback(params!.provider)},
        zod: routeZod['/auth/oauth/:provider/callback'],
    })
    this.routes.push({
        method: 'post', path: '/auth/refresh-token',
        handler: this.refreshToken.bind(this),
        zod: routeZod['/auth/refresh-token'],
    })
    this.routes.push({
        method: 'post', path: '/auth/logout',
        handler: {raw: this.logout.bind(this)},
        zod: routeZod['/auth/logout'],
    })

    if(this.mapping.password) {
        this.routes.push({
            method: 'post', path: '/auth/sign-up',
            handler: this.signUp.bind(this),
            zod: routeZod['/auth/sign-up'],
        })
        this.routes.push({
            method: 'post', path: '/auth/login-password',
            handler: this.loginWithPassword.bind(this),
            zod: routeZod['/auth/login-password'],
        })
        this.routes.push({
            method: 'post', path: '/auth/change-password',
            handler: {raw: this.changePassword.bind(this)},
            zod: routeZod['/auth/change-password'],
        })
        this.routes.push({
            method: 'post', path: '/auth/request-password-reset',
            handler: {raw: this.requestPasswordReset.bind(this)},
            zod: routeZod['/auth/request-password-reset'],
        })
        this.routes.push({
            method: 'post', path: '/auth/confirm-password-reset',
            handler: {raw: this.confirmPasswordReset.bind(this)},
            zod: routeZod['/auth/confirm-password-reset'],
        })
    }
    if(this.data.emailCode?.enabled && this.mapping.email) {
        this.routes.push({
            method: 'post', path: '/auth/request-login-code',
            handler: {raw: this.requestLoginCode.bind(this)},
            zod: routeZod['/auth/request-login-code'],
        })
        this.routes.push({
            method: 'post', path: '/auth/login-with-code',
            handler: this.loginWithCodeRoute.bind(this),
            zod: routeZod['/auth/login-with-code'],
        })
    }
    if(this.mapping.emailVerified) {
        this.routes.push({
            method: 'post', path: '/auth/request-verification',
            handler: {raw: this.requestVerification.bind(this)},
            zod: routeZod['/auth/request-verification'],
        })
        this.routes.push({
            method: 'post', path: '/auth/confirm-verification',
            handler: {raw: this.confirmVerification.bind(this)},
            zod: routeZod['/auth/confirm-verification'],
        })
    }

}
