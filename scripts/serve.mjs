// 极简静态服务器：只为本地预览 test/*.html（无依赖、不做目录穿越）。
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'

const port = Number(process.env.PORT || process.argv[2] || 8765)
const root = resolve(process.argv[3] || new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost')
    let rel = decodeURIComponent(url.pathname)
    if (rel.endsWith('/')) rel += 'index.html'
    const file = join(root, normalize(rel).replace(/^([/\\])+/, ''))
    if (!file.startsWith(root)) { res.writeHead(403).end('forbidden'); return }
    const info = await stat(file)
    if (!info.isFile()) { res.writeHead(404).end('not found'); return }
    const body = await readFile(file)
    res.writeHead(200, {
      'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-store',
    })
    res.end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
})

server.listen(port, '127.0.0.1', () => {
  console.log(`serving ${root} at http://127.0.0.1:${port}/`)
})
