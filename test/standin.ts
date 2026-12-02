// A stand-in for Datacircle's API on 127.0.0.1, its answers read from the live API (test/fixtures), each request kept.
import { createServer } from 'node:http'
import type { IncomingHttpHeaders, Server, ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'

// Read from the package's folder, where the tests run: a happy-dom test's import.meta.url is no file's.
const fixture = (name: string) => readFileSync(join(process.cwd(), 'test', 'fixtures', `${name}.json`), 'utf8')

export interface Seen {
  path: string
  headers: IncomingHttpHeaders
  /** Whether the client hung up before the answer. */
  closed: boolean
}

export interface StandIn {
  base: string
  seen: Seen[]
  /** Paths answered 429 this many more times. */
  limited: Map<string, number>
  /** Milliseconds each answer waits. */
  delay: number
  close: () => Promise<void>
}

export async function standIn(): Promise<StandIn> {
  const seen: Seen[] = []
  const limited = new Map<string, number>()
  const state = { delay: 0 }
  const server: Server = createServer((request, response) => {
    const url = new URL(request.url!, 'http://127.0.0.1')
    const entry: Seen = { path: url.pathname.replace(/^\/v1/, '') + url.search, headers: request.headers, closed: false }
    // A CORS preflight (happy-dom's fetch sends one) is no call.
    if (request.method !== 'OPTIONS') seen.push(entry)
    response.on('close', () => { if (!response.writableFinished) entry.closed = true })
    response.setHeader('access-control-allow-origin', '*')
    response.setHeader('access-control-expose-headers', 'retry-after')
    if (request.method === 'OPTIONS') {
      response.setHeader('access-control-allow-headers', 'accept')
      return response.end()
    }
    setTimeout(() => answer(url, request.headers, response), state.delay)
  })
  function send(response: ServerResponse, headers: IncomingHttpHeaders, status: number, body: string, type = 'application/json') {
    if (response.destroyed) return
    response.statusCode = status
    response.setHeader('content-type', type)
    if (String(headers['accept-encoding'] ?? '').includes('gzip')) {
      response.setHeader('content-encoding', 'gzip')
      return response.end(gzipSync(body))
    }
    response.end(body)
  }
  function answer(url: URL, headers: IncomingHttpHeaders, response: ServerResponse) {
    const path = url.pathname.replace(/^\/v1/, '')
    const left = limited.get(path) ?? 0
    if (left > 0) {
      limited.set(path, left - 1)
      response.setHeader('retry-after', '1')
      return send(response, headers, 429, '{"error": "60 calls a minute at most from one address: wait 1 s"}')
    }
    const limit = url.searchParams.get('limit')
    if (limit !== null && !(Number(limit) >= 1 && Number(limit) <= 50)) {
      return send(response, headers, 400, '{"error": "limit must be 1 or more and 50 or less"}')
    }
    if (path === '/apis') return send(response, headers, 200, fixture('apis'))
    if (path === '/apis/email-finder/best') return send(response, headers, 200, fixture('best-email-finder'))
    if (path === '/apis/phone-finder/best') return send(response, headers, 200, fixture('best-phone-finder'))
    if (path.endsWith('/best')) return send(response, headers, 404, fixture('error-404'))
    if (path === '/plans') return send(response, headers, 200, fixture('plans'))
    if (path === '/providers/bright-data') return send(response, headers, 200, fixture('provider-bright-data'))
    if (path.startsWith('/providers/')) {
      return send(response, headers, 404, '{"error": "no provider has the slug nope: find one by name at /v1/plans?query=<its name>, each plan\'s provider"}')
    }
    if (path === '/html') return send(response, headers, 200, '<html><body>a proxy page</body></html>', 'text/html')
    if (path === '/boom') return send(response, headers, 500, '{"error": "something went wrong"}')
    if (path === '/silent') return // never answers
    send(response, headers, 404, '{"error": "not found"}')
  }
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  const result: StandIn = {
    base: `http://127.0.0.1:${port}/v1`,
    seen,
    limited,
    get delay() { return state.delay },
    set delay(ms: number) { state.delay = ms },
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections()
      server.close(() => resolve())
    }),
  }
  return result
}
