import { randomBytes } from 'node:crypto'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { once } from 'node:events'
import { createServer } from 'node:http'
import path from 'node:path'
import { DEMO_ASSETS } from './demo-plan.mjs'
import { MEDIA_MIME, resolveSafeMediaPath } from './schema.mjs'

const STATIC_ASSETS = new Map(
  [
    ['/', 'index.html', 'text/html'],
    ['/timeline.css', 'timeline.css', 'text/css'],
    ['/platforms.css', 'platforms.css', 'text/css'],
    ['/renderers.js', 'renderers.js', 'text/javascript'],
    ['/views.js', 'views.js', 'text/javascript'],
    ['/studio.js', 'studio.js', 'text/javascript'],
  ].map(([route, filename, type]) => [
    route,
    { type, data: readFileSync(new URL('../page/' + filename, import.meta.url)) },
  ]),
)

const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"

export function parseByteRange(rangeHeader, totalSize) {
  if (!rangeHeader || typeof rangeHeader !== 'string') return { kind: 'none' }
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim())
  if (!match) return { kind: 'invalid' }
  if (!match[1] && !match[2]) return { kind: 'invalid' }

  let start
  let end
  if (!match[1] && match[2]) {
    const suffix = Number.parseInt(match[2], 10)
    if (!Number.isFinite(suffix) || suffix <= 0) return { kind: 'invalid' }
    start = Math.max(0, totalSize - suffix)
    end = totalSize - 1
  } else {
    start = Number.parseInt(match[1], 10)
    end = match[2] ? Number.parseInt(match[2], 10) : totalSize - 1
  }

  if (totalSize === 0 || start >= totalSize || start > end) {
    return { kind: 'unsatisfiable' }
  }
  end = Math.min(end, totalSize - 1)
  return { kind: 'partial', start, end, length: end - start + 1 }
}

function streamFileWithRanges(req, res, filePath) {
  const stat = statSync(filePath)
  const ext = path.extname(filePath).toLowerCase()
  const contentType = MEDIA_MIME[ext] || 'application/octet-stream'
  const baseHeaders = {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=300',
  }

  const parsed = parseByteRange(req.headers.range, stat.size)
  if (parsed.kind === 'invalid' || parsed.kind === 'unsatisfiable') {
    res.writeHead(416, { 'Content-Range': `bytes */${stat.size}`, 'Accept-Ranges': 'bytes' })
    res.end()
    return
  }

  if (parsed.kind === 'partial') {
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${parsed.start}-${parsed.end}/${stat.size}`,
      'Content-Length': String(parsed.length),
    })
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    createReadStream(filePath, { start: parsed.start, end: parsed.end }).pipe(res)
    return
  }

  res.writeHead(200, {
    ...baseHeaders,
    'Content-Length': String(stat.size),
  })
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  createReadStream(filePath).pipe(res)
}

export async function serveTimeline({
  plan,
  demo = false,
  mediaRoot = null,
  mediaOverrides = null,
  port = 0,
}) {
  const token = randomBytes(32).toString('hex')
  const mediaPrefix = `/media/${token}/`
  const demoPrefix = `/demo-media/${token}/`
  let host = ''

  const server = createServer((req, res) => {
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', CSP)

    const sendJson = (code, value) => {
      res.writeHead(code, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      })
      res.end(JSON.stringify(value))
    }

    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== 'http://' + host)
    ) {
      return sendJson(403, { error: 'Forbidden host or origin.' })
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(405, { error: 'Method not allowed.' })
    }

    const rawUrl = req.url || '/'
    const pathname = rawUrl.split('?')[0]

    const asset = STATIC_ASSETS.get(pathname)
    if (asset) {
      res.writeHead(200, {
        'Content-Type': asset.type + '; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Length': String(asset.data.byteLength),
      })
      if (req.method === 'HEAD') return res.end()
      return res.end(asset.data)
    }

    if (pathname.startsWith(demoPrefix)) {
      const slug = pathname.slice(demoPrefix.length)
      if (!Object.hasOwn(DEMO_ASSETS, slug)) {
        return sendJson(404, { error: 'Demo asset not found.' })
      }
      const svg = Buffer.from(DEMO_ASSETS[slug], 'utf8')
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'private, max-age=300',
        'Content-Length': String(svg.byteLength),
      })
      if (req.method === 'HEAD') return res.end()
      return res.end(svg)
    }

    if (pathname.startsWith(mediaPrefix)) {
      const rel = pathname.slice(mediaPrefix.length)
      const filePath = resolveSafeMediaPath(rel, mediaRoot, mediaOverrides)
      if (!filePath) return sendJson(404, { error: 'Media file not found.' })
      return streamFileWithRanges(req, res, filePath)
    }

    if (pathname === '/api/plan') {
      if (req.headers.authorization !== 'Bearer ' + token) {
        return sendJson(403, { error: 'Unauthorized.' })
      }
      return sendJson(200, {
        demo,
        mediaPrefix,
        demoPrefix,
        plan,
      })
    }

    return sendJson(404, { error: 'Not found.' })
  })

  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const actualPort = server.address().port
  host = '127.0.0.1:' + actualPort

  return {
    server,
    port: actualPort,
    token,
    mediaPrefix,
    demoPrefix,
    url: `http://${host}/#${token}`,
  }
}
