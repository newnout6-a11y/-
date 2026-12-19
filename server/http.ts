import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, isAbsolute, relative, resolve } from 'node:path'

const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
}
const pages = ['/', '/garage/', '/events/', '/profile/', '/online/', '/race/']
export async function serve(root: string, req: IncomingMessage, res: ServerResponse) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405)
    res.end()
    return
  }
  const url = new URL(req.url ?? '/', 'http://localhost')
  let path = url.pathname
  if (path === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify({ ok: true, version: '2.0', step: 120 }))
    return
  }
  if (pages.includes(path + '/')) {
    res.writeHead(308, { Location: path + '/' + url.search })
    res.end()
    return
  }
  if (pages.includes(path)) path += 'index.html'
  if (
    !pages.some((p) => path === p + 'index.html') &&
    path !== '/licenses.txt' &&
    !/^\/quay\/[a-zA-Z0-9_-]+\.glb$/.test(path) &&
    !/^\/assets\/[a-zA-Z0-9_.-]+$/.test(path)
  ) {
    res.writeHead(404)
    res.end()
    return
  }
  const type = mime[extname(path)]
  if (!type) {
    res.writeHead(404)
    res.end()
    return
  }
  try {
    const base = await realpath(root),
      file = await realpath(resolve(base, '.' + path)),
      diff = relative(base, file)
    if (isAbsolute(diff) || diff.startsWith('..')) throw Error()
    const info = await stat(file)
    if (!info.isFile()) throw Error()
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': info.size,
      'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    if (req.method === 'HEAD') res.end()
    else
      createReadStream(file)
        .on('error', () => res.destroy())
        .pipe(res)
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Page not found. Check the KERBLINE build.')
  }
}
