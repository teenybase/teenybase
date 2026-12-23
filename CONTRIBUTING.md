# Contributing

Thanks for helping. Bug reports, docs fixes and PRs are all welcome.

- **Bugs and ideas:** open an [issue](https://github.com/teenybase/teenybase/issues). For anything bigger than a small fix, open an issue before the PR so we can agree on the approach.
- **Security issues:** report privately, see [SECURITY.md](SECURITY.md).

## Setup

Node.js 22 or later.

```bash
git clone https://github.com/teenybase/teenybase.git
cd teenybase
npm ci              # also builds dist/
```

Working with a coding agent? `AGENTS.md` has the commands, layout and rules for this repo.

## Checks

Run these before opening a PR. CI runs the same commands.

```bash
npm run check          # type-check src/
npm run test-check     # type-check test/
npm run vitest         # unit tests
npm run vitest-worker  # worker integration tests (workerd via miniflare)
npm run linkcheck      # relative links and anchors in README and docs (needs python3)
```

## Layout

| Path | What's there |
|---|---|
| `src/sql/` | Rule and expression parsing, SQL generation, migration diffing |
| `src/worker/` | Runtime: `$Database`, extensions (auth, CRUD, rules, OpenAPI, admin UI) |
| `src/node/` | The `teeny` CLI |
| `src/types/` | Config types and zod schemas |
| `test/` | Unit tests; `test/worker/` runs inside workerd |
| `docs/` | User docs (shipped in the npm package) |
| `plugin/skills/` | Agent skills, shipped in the npm package and as the Claude Code plugin in `plugin/` |
| `website/` | teenybase.com (landing page and docs site, built from `docs/`). `cd website && npm install && npm run dev` |

## Pull requests

- Keep PRs focused, one change per PR.
- Add or update tests for behaviour changes.
- Update `docs/` and `plugin/skills/` when a feature or config option changes.
- Add a line under `Unreleased` in [CHANGELOG.md](CHANGELOG.md).
- By contributing you agree that your contribution is licensed under [Apache-2.0](LICENSE).

## Releases

Maintainers release by bumping `version` in `package.json`, `package-lock.json` and `plugin/.claude-plugin/plugin.json`, turning `Unreleased` in the changelog into the version heading (`## 0.1.1 - 2026-11-02`), and pushing to `main`. [`.github/workflows/publish.yml`](.github/workflows/publish.yml) runs [repalash/release-tools](https://github.com/repalash/release-tools): when the version is not on npm yet it builds, tests and packs the package, posts an approval link, and after a maintainer approves the `npm-publish` environment it publishes with npm trusted publishing (provenance, no npm token) and creates the `v<version>` tag and GitHub release. Prerelease versions (`0.2.0-beta.1`) are published under the `next` dist-tag.

### Release checklist

A publish run that fails means fixing and pushing to `main` again, in public. Check the exact tree first, and push once:

1. **Bump and close the changelog locally:** the version in the three files above, and `## Unreleased` turned into `## <version> - <date>`.
2. **Run what the publish workflow runs:** `npm ci && npm run check && npm run test-check && npm run vitest && npm run vitest-worker`.
3. **Run release-tools' check and pack on this tree,** from a clone of release-tools at the commit `publish.yml` pins:
   ```bash
   OUT=$(mktemp)
   GITHUB_OUTPUT=$OUT node <release-tools>/scripts/check.mjs --root . --require-changelog --tag-format 'v{version}'
   RELEASE="$(sed -n 's/^release=//p' $OUT)" node <release-tools>/scripts/pack.mjs --root . --out /tmp/pack
   ```
   The check must list the new version with its changelog section, and the pack must write `teenybase-<version>.tgz`.
4. **Upgrade from the previous npm version for every Breaking entry:** deploy a project on the version that is on npm (`npm i teenybase@<previous>`, `teeny deploy --local`), install the packed tarball, and deploy again. Saved settings from the earlier version are parsed with the new schema, so a new schema rule can stop that second deploy.
5. **Search for every use of a changed schema or option** (docs, `plugin/skills`, templates, tests), not only the file you changed. When the answer to a request changes, list every endpoint and doc page that takes that input (insert `values`, `setValues`, `set`, the edit body, form data, action params) and update each. Any request that used to get a different answer goes under **Breaking** in the changelog, even when the old answer was a bug.
6. **Time new code that runs on request input,** especially regexes and parsers that run before the access rules: send a 1 MB value that almost matches (a long run of digits followed by `x`, long runs of spaces) and check it answers in milliseconds. A test with such a value goes in the suite. Look request text up only as an own key (`Object.hasOwn`, a `Map` or a `Set`), never on a plain object, where `"__proto__"`, `"constructor"` and `"toString"` also match, and test those words.
7. **Review the whole release as one diff** (`git diff v<previous>..HEAD`), by someone, or a fresh agent session, who didn't write it. Test every new option and input with awkward values, not only simple ones: quotes, `#`, spaces, empty, very long, negative, two requests at once. Anything written to a file or the database must read back the same. Any text from a request that ends up in an expression, SQL, a path or a URL must not be able to change its meaning. Fix what has to be fixed, then repeat steps 2 and 3.
8. **Push everything in one go.** Rerun a flaky job instead of pushing a fix-up commit.

The review that runs after the push is a second check. When it rejects a release, or finds something the steps above should have caught:

1. Don't publish. Reproduce the finding first: it can be wrong, or a sign of something bigger.
2. Look for the same mistake elsewhere in the code and in the other prepared releases.
3. Fix the cause with a test that fails without the fix, and go through the whole checklist again.
4. Work out why it got this far, and change the step that missed it.

Notes that don't block the release get the same first two steps, then a fix in the next release or an issue.

One-time setup, from a clone of release-tools (needs `gh` with admin rights on the repository and `npm` logged in as a teenybase maintainer): `scripts/setup-repos.sh teenybase/teenybase:publish.yml:teenybase`. It creates the `npm-publish` environment with the maintainer as required reviewer, stores the optional Discord and review secrets, and registers the npm trusted publisher for `publish.yml`.
