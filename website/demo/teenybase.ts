// The public demo behind teenybase.com's "Live admin demo" (https://demo.teenybase.work/api/v1/pocket/).
// Read-only for visitors: no sign-up, no writes; the admin panel opens with the read-only `viewer` login.
// Data is made up (example.com users, sample posts), seeded by scripts/seed.mjs with the service token.
import {DatabaseSettings, TableAuthExtensionData, TableRulesExtensionData, sqlValue} from 'teenybase'
import {baseFields, authFields, createdTrigger, updatedTrigger} from 'teenybase/scaffolds/fields'

export default {
    appUrl: 'https://demo.teenybase.work',
    jwtSecret: '$JWT_SECRET',
    tables: [{
        name: 'users',
        autoSetUid: true,
        fields: [...baseFields, ...authFields],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [
            {
                name: 'auth',
                passwordType: 'sha256',
                jwtSecret: '$JWT_SECRET_USERS',
                jwtTokenDuration: 3600,
                maxTokenRefresh: 5,
                passwordConfirmSuffix: 'Confirm',
            } as TableAuthExtensionData,
            {
                // createRule left out: sign-up is denied, users are created by the seed script (service token)
                name: 'rules',
                listRule: 'auth.uid == id',
                viewRule: 'auth.uid == id',
                updateRule: 'auth.uid == id',
            } as TableRulesExtensionData,
        ],
    }, {
        name: 'posts',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'title', type: 'text', sqlType: 'text', notNull: true},
            {name: 'body', type: 'text', sqlType: 'text'},
            {name: 'author_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'users', column: 'id', onDelete: 'CASCADE'}},
            {name: 'status', type: 'select', sqlType: 'text', notNull: true, default: sqlValue('draft')},
            {name: 'published_at', type: 'date', sqlType: 'timestamp'},
        ],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [
            {
                // anyone can read published posts; authors also see their drafts; writes go through admins only
                name: 'rules',
                listRule: "status == 'published' | auth.uid == author_id",
                viewRule: "status == 'published' | auth.uid == author_id",
            } as TableRulesExtensionData,
        ],
    }],
} satisfies DatabaseSettings
