import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import { Invalid, check } from './directory.mjs'
import { openProfile } from './chrome.mjs'

const assets = new Map(
  [
    ['/', 'index.html', 'text/html'],
    ['/app.js', 'app.js', 'text/javascript'],
    ['/style.css', 'style.css', 'text/css'],
  ].map(([path, name, type]) => [
    path,
    { type, data: readFileSync(new URL('../page/' + name, import.meta.url)) },
  ]),
)
export async function serve(store, launch = openProfile) {
  const token = randomBytes(32).toString('hex')
  let host
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    )
    function send(code, value) {
      res.writeHead(code, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(value))
    }
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== 'http://' + host)
    )
      return send(403, {})
    const file = assets.get(req.url)
    if (file && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': file.type + '; charset=utf-8' })
      return res.end(file.data)
    }
    if (req.headers.authorization !== 'Bearer ' + token) return send(403, {})
    try {
      if (req.method === 'GET' && req.url === '/accounts')
        return send(200, {
          accounts: store.list({ all: true }),
          demo: store.demo,
          workspace: store.workspace,
        })
      if (
        req.method !== 'POST' ||
        req.headers['content-type'] !== 'application/json' ||
        !['/update', '/open'].includes(req.url)
      )
        return send(404, {})
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        check(body.length <= 8192)
      }
      const data = JSON.parse(body)
      if (req.url === '/update') return send(200, store.update(data))
      const row = store.get(data.id)
      check(!store.demo && row && !row.archived && row.profile && row.revision === data.revision)
      await launch(row)
      send(200, { requested: true })
    } catch (error) {
      send(400, {
        error:
          error instanceof Invalid
            ? error.message
            : 'Could not complete this action. Check your local setup.',
      })
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  host = '127.0.0.1:' + server.address().port
  return { server, url: 'http://' + host + '/#' + token }
}
