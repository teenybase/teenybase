// Serves dist/ (the landing page, and the docs once `npm run build` has run)
// on 0.0.0.0, resolving paths the way Cloudflare's asset server does for this
// site: /x → /x.html → /x/index.html.
//
//   node landing/serve.mjs [--port=5542] [--dev]
//
// --dev builds the page with the design switcher always shown and rebuilds it
// whenever a file in landing/ or public/ changes.

import { createServer } from "node:http"
import { readFile, stat } from "node:fs/promises"
import { watch } from "node:fs"
import { spawn } from "node:child_process"
import { dirname, extname, join, normalize } from "node:path"
import { fileURLToPath } from "node:url"

const HERE = dirname(fileURLToPath(import.meta.url))
const DIST = join(HERE, "..", "dist")
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k, v ?? true] }))
const PORT = Number(args.port ?? 5542)
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".gif": "image/gif", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8", ".xml": "application/xml", ".mp4": "video/mp4" }

if (args.dev) {
  let timer = null, running = false
  const build = () => new Promise((done) => {
    running = true
    spawn(process.execPath, [join(HERE, "build.mjs"), "--dev"], { stdio: "inherit" }).on("exit", () => { running = false; done() })
  })
  await build()
  for (const dir of [HERE, join(HERE, "..", "public")]) {
    watch(dir, { recursive: true }, () => { clearTimeout(timer); timer = setTimeout(() => { if (!running) build() }, 150) })
  }
}

const isFile = (p) => stat(p).then((s) => s.isFile(), () => false)
createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "")
  for (const candidate of [path, `${path}.html`, join(path, "index.html")]) {
    const file = join(DIST, candidate)
    if (!file.startsWith(DIST)) break
    if (await isFile(file)) {
      const body = await readFile(file)
      const headers = { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-cache", "Accept-Ranges": "bytes" }
      // byte ranges, as Safari asks for them before it plays a video
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "")
      if (range) {
        const start = range[1] ? Number(range[1]) : Math.max(0, body.length - Number(range[2]))
        const end = range[1] && range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1
        res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${body.length}` })
        return res.end(body.subarray(start, end + 1))
      }
      res.writeHead(200, headers)
      return res.end(body)
    }
  }
  const notFound = join(DIST, "404.html")
  res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" })
  res.end(await isFile(notFound) ? await readFile(notFound) : "Not found")
}).listen(PORT, "0.0.0.0", () => console.log(`serving dist/ on http://0.0.0.0:${PORT}${args.dev ? " (dev: rebuilds on change)" : ""}`))
