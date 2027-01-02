import { attachRelay } from './relay.mjs'
import { createServer } from 'node:http'
import { createReadStream, statSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const mime = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
}
// Local smoke tests use the same byte ranges as a static deployment.
export function server(dir = 'trial/web/site') {
  return createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()
    const url = URL.parse(req.url, 'http://localhost')
    if (!url || url.origin !== 'http://localhost') return res.writeHead(400).end()
    const name = url.pathname.slice(1).replace(/(^|\/)$/, '$1index.html')
    if (!/^[\w./-]+$/.test(name)) return res.writeHead(404).end()
    const file = path.join(dir, name)
    const stat = statSync(file, { throwIfNoEntry: false })
    if (!stat?.isFile()) return res.writeHead(404).end()
    let start = 0,
      end = stat.size - 1
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '')
    if (range) {
      start = Number(range[1])
      if (range[2]) end = Math.min(end, Number(range[2]))
      if (start > end) return res.writeHead(416).end()
      res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + stat.size)
    }
    res.writeHead(range ? 206 : 200, {
      'Content-Type': mime[path.extname(file)] || 'application/octet-stream',
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache',
      ETag: '"' + stat.size + '-' + stat.mtimeMs + '"',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    })
    if (req.method === 'HEAD' || stat.size === 0) return res.end()
    const input = createReadStream(file, { start, end })
    res.on('close', () => input.destroy())
    input.on('error', () => res.destroy())
    input.pipe(res)
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 4173)
  attachRelay(server()).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port))
}
