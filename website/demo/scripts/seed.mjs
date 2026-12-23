// Seeds the demo with made-up data through the admin API (`teeny exec`, which uses ADMIN_SERVICE_TOKEN).
//   node scripts/seed.mjs --local     against `teeny dev` (set TEENY_DEV_PORT if dev runs on another port)
//   node scripts/seed.mjs --remote    against the deployed worker
// Users get random passwords nobody knows: the demo is for browsing, not signing in.
import {execFileSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'

const target = process.argv.includes('--remote') ? '--remote' : '--local'

function exec(route, body) {
    const out = execFileSync('npx', ['teenybase', 'exec', route, target, '-m', 'POST', '-d', JSON.stringify(body), '-y', '-r'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']})
    const json = out.slice(out.search(/[[{]/))
    return JSON.parse(json)
}

const people = [
    {username: 'lena', name: 'Lena Fischer', email: 'lena@example.com'},
    {username: 'jonas', name: 'Jonas Weber', email: 'jonas@example.com'},
    {username: 'maya', name: 'Maya Chen', email: 'maya@example.com'},
]
const ids = {}
for (const p of people) {
    const password = randomBytes(18).toString('base64url')
    const [row] = exec('users/insert', {values: {...p, password, passwordConfirm: password}, returning: ['id', 'username']})
    ids[row.username] = row.id
    console.log(`user ${row.username} ${row.id}`)
}

const day = (n) => new Date(Date.UTC(2026, 9, n, 9, 30)).toISOString().replace('T', ' ').slice(0, 19)
const posts = [
    {author: 'lena', title: 'One file, a whole backend', body: 'Tables, auth and access rules live in teenybase.ts. Deploy it and you get a REST API, migrations and this admin panel.', status: 'published', published_at: day(12)},
    {author: 'jonas', title: 'Rules are SQL, not middleware', body: 'listRule: "status == \'published\'" becomes part of the WHERE clause of every list query on this table.', status: 'published', published_at: day(15)},
    {author: 'maya', title: 'Drafts stay private', body: 'Only the author can see a draft: the list rule allows published posts, or your own.', status: 'published', published_at: day(18)},
    {author: 'lena', title: 'Notes for the next release', body: 'A draft: visitors to the demo never see this row through the API.', status: 'draft'},
    {author: 'jonas', title: 'Running locally first', body: 'npx teenybase create, deploy --local, dev: the same worker runs on your machine before it runs on Cloudflare.', status: 'published', published_at: day(21)},
]
for (const p of posts) {
    const {author, ...values} = p
    const [row] = exec('posts/insert', {values: {...values, author_id: ids[author]}, returning: ['id', 'title']})
    console.log(`post ${row.id} ${row.title}`)
}
