# teenybase.com

The landing page and the docs site of [teenybase](../README.md). The docs pages are built from the repo's [`docs/`](../docs), the source of truth: edit them there.

```bash
cd website
npm install
npm run dev      # landing page + docs on http://localhost:5541, rebuilds on change
npm run build    # dist/ (landing page, docs, llms.txt, sitemap), checked by scripts/check-dist.mjs
```

How the site is put together, and the rules for its pages: [AGENTS.md](AGENTS.md).
