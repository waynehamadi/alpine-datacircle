// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { BASE_URL, DatacircleClient, DatacircleError, VERSION } from '../src/index.js'
import { standIn } from './standin.js'
import type { StandIn } from './standin.js'

let api: StandIn
let client: DatacircleClient

beforeAll(async () => {
  api = await standIn()
})
afterAll(() => api.close())
beforeEach(() => {
  api.seen.length = 0
  api.delay = 0
  client = new DatacircleClient({ baseUrl: api.base })
})

describe('DatacircleClient', () => {
  it('calls the live API by default', () => {
    expect(new DatacircleClient().baseUrl).toBe('https://api.datacircle.dev/v1')
    expect(BASE_URL).toBe('https://api.datacircle.dev/v1')
    expect(new DatacircleClient({ baseUrl: 'https://proxy.example/v1/' }).url('/apis')).toBe('https://proxy.example/v1/apis')
  })

  it('makes the four calls with only the parameters given', async () => {
    expect((await client.apis())[0].slug).toBe('linkedin-profile')
    expect((await client.best('email-finder', { limit: 3 })).plans[0].rank).toBe(1)
    expect((await client.plans({ api: 'email-finder', query: '  ', sort: 'price', limit: 2, offset: 0 })).plans).toHaveLength(5)
    expect((await client.provider('bright-data', { plans: 'best' })).slug).toBe('bright-data')
    await client.best(' email-finder ')
    await client.plans()
    await client.provider('bright-data')
    expect(api.seen.map(s => s.path)).toEqual([
      '/apis',
      '/apis/email-finder/best?limit=3',
      '/plans?api=email-finder&sort=price&limit=2&offset=0',
      '/providers/bright-data?plans=best',
      '/apis/email-finder/best',
      '/plans',
      '/providers/bright-data',
    ])
  })

  it('escapes a slug and a query', async () => {
    await client.best('a/b c').catch(() => {})
    await client.plans({ query: 'bright data & co' })
    expect(api.seen.map(s => s.path)).toEqual(['/apis/a%2Fb%20c/best', '/plans?query=bright+data+%26+co'])
  })

  it('asks for gzip and reads it, and names itself on a server', async () => {
    await client.apis()
    expect(String(api.seen[0].headers['accept-encoding'])).toContain('gzip')
    expect(api.seen[0].headers['user-agent']).toBe(`datacircle-alpine/${VERSION}`)
    expect(api.seen[0].headers.accept).toBe('application/json')
  })

  it('gives the API\'s words on a 404 and a 400', async () => {
    const missing = await client.best('nope').catch(error => error)
    expect(missing).toBeInstanceOf(DatacircleError)
    expect(missing.status).toBe(404)
    expect(missing.message).toBe('no API has the slug nope')
    expect(missing.body.slugs).toContain('email-finder')
    expect(missing.url).toBe(`${api.base}/apis/nope/best`)
    const bad = await client.plans({ limit: 99 }).catch(error => error)
    expect([bad.status, bad.message]).toEqual([400, 'limit must be 1 or more and 50 or less'])
    const provider = await client.provider('nope').catch(error => error)
    expect(provider.status).toBe(404)
    expect(provider.message).toMatch(/^no provider has the slug nope/)
  })

  it('waits for a 429 once, then gives up on a second', async () => {
    api.limited.set('/apis', 1)
    const started = Date.now()
    expect((await client.apis())[0].slug).toBe('linkedin-profile')
    expect(Date.now() - started).toBeGreaterThanOrEqual(900)
    expect(api.seen).toHaveLength(2)
    api.limited.set('/apis', 2)
    const error = await client.apis().catch(e => e)
    expect([error.status, error.message]).toEqual([429, '60 calls a minute at most from one address: wait 1 s'])
  })

  it('says so when the answer is no JSON or a 500', async () => {
    const html = await client.get('/html'.replace(/^/, api.base)).catch(e => e)
    expect([html.status, html.message]).toEqual([200, 'Datacircle\'s API answered 200 with no JSON'])
    const boom = await client.get(`${api.base}/boom`).catch(e => e)
    expect([boom.status, boom.message]).toEqual([500, 'something went wrong'])
  })

  it('stops a call past its timeout, and on the caller\'s signal', async () => {
    const slow = new DatacircleClient({ baseUrl: api.base, timeout: 300 })
    const late = await slow.get(`${api.base}/silent`).catch(e => e)
    expect([late.name, late.status, late.message]).toEqual(['DatacircleError', 0, 'Datacircle\'s API didn\'t answer in 0.3 s'])
    const controller = new AbortController()
    const call = client.get(`${api.base}/silent`, { signal: controller.signal })
    setTimeout(() => controller.abort(), 50)
    const stopped = await call.catch(e => e)
    expect(stopped).not.toBeInstanceOf(DatacircleError)
    expect(stopped.name).toBe('AbortError')
  })

  it('stops the wait of a 429 on the caller\'s signal', async () => {
    api.limited.set('/apis', 1)
    const controller = new AbortController()
    const call = client.apis({ signal: controller.signal })
    setTimeout(() => controller.abort(), 200)
    expect((await call.catch(e => e)).name).toBe('AbortError')
    expect(api.seen).toHaveLength(1)
  })

  it('says so when the API can\'t be reached', async () => {
    const away = new DatacircleClient({ baseUrl: 'http://127.0.0.1:9/v1' })
    const error = await away.apis().catch(e => e)
    expect([error.status, error.message.startsWith('Datacircle\'s API couldn\'t be reached')]).toEqual([0, true])
  })

  it('calls the fetch given, with the caller\'s options', async () => {
    const calls: [string, RequestInit][] = []
    const own = new DatacircleClient({
      baseUrl: api.base,
      fetch: (async (url: string, init: RequestInit) => {
        calls.push([url, init])
        return new Response('[]', { status: 200 })
      }) as typeof fetch,
    })
    await own.apis({ cache: 'force-cache', headers: { 'x-mine': '1' } })
    expect(calls[0][0]).toBe(`${api.base}/apis`)
    expect(calls[0][1].cache).toBe('force-cache')
    expect(calls[0][1].method).toBe('GET')
    expect(new Headers(calls[0][1].headers).get('x-mine')).toBe('1')
  })
})
