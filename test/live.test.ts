// @vitest-environment happy-dom
// The four calls on the live API, https://api.datacircle.dev/v1, by the client and by the plugin in a page: run by
// `npm run test:live` (DATACIRCLE_LIVE=1).
import { beforeAll, describe, expect, it, vi } from 'vitest'
import Alpine from 'alpinejs'
import { datacircle, DatacircleClient, DatacircleError } from '../src/index.js'

const live = process.env.DATACIRCLE_LIVE === '1'
const client = new DatacircleClient()

async function mount(html: string): Promise<HTMLElement> {
  const host = document.createElement('div')
  host.innerHTML = html
  document.body.append(host)
  return host
}

async function shows(host: HTMLElement, selector: string, has: string): Promise<string> {
  await vi.waitFor(() => expect(host.querySelector(selector)?.textContent).toContain(has), { timeout: 30_000 })
  return host.querySelector(selector)!.textContent!.trim()
}

describe.skipIf(!live)('the live API', () => {
  beforeAll(() => {
    Alpine.plugin(datacircle)
    ;(window as any).Alpine = Alpine
    Alpine.start()
  })

  it('lists every API', async () => {
    const apis = await client.apis()
    expect(apis.length).toBeGreaterThan(50)
    expect(apis.find(a => a.slug === 'email-finder')?.bestPage).toBe('https://datacircle.dev/best-email-finder-api')
  })

  it('gives an API\'s best plans, ranked', async () => {
    const best = await client.best('email-finder', { limit: 3 })
    expect(best.plans.map(p => p.rank)).toEqual([1, 2, 3])
  })

  it('searches the plans', async () => {
    const found = await client.plans({ api: 'email-finder', query: 'getprospect', sort: 'price', limit: 2 })
    expect(found.plans.length).toBeGreaterThan(0)
    expect(found.plans.every(p => p.provider === 'GetProspect')).toBe(true)
    const prices = found.plans.map(p => p.perThousand ?? Infinity)
    expect([...prices].sort((a, b) => a - b)).toEqual(prices)
  })

  it('gives a provider on every API it sells', async () => {
    const provider = await client.provider('bright-data', { plans: 'none' })
    expect(provider.provider).toBe('Bright Data')
    expect(provider.apis.length).toBeGreaterThan(10)
    expect(provider.apis.every(a => a.plans === undefined && a.planCount > 0)).toBe(true)
  })

  it('gives the API\'s words on a refusal', async () => {
    const missing = await client.best('nope').catch(e => e)
    expect(missing).toBeInstanceOf(DatacircleError)
    expect([missing.status, missing.message]).toEqual([404, 'no API has the slug nope'])
    const bad = await client.plans({ limit: 99 }).catch(e => e)
    expect([bad.status, bad.message]).toEqual([400, 'limit must be 1 or more and 50 or less'])
  })

  it('makes each call of the plugin in a page', async () => {
    const host = await mount(`
      <p id="apis" x-data="datacircleApis()" x-text="data ? data.length + ' APIs' : ''"></p>
      <p id="best" x-data="datacircleBest('email-finder', { limit: 3 })" x-text="data ? data.plans.map(p => p.rank).join() : ''"></p>
      <p id="plans" x-data="datacirclePlans({ api: 'email-finder', query: 'getprospect', limit: 2 })" x-text="data ? data.plans[0].provider : ''"></p>
      <p id="provider" x-data="datacircleProvider('bright-data', { plans: 'none' })" x-text="data ? data.provider : ''"></p>
      <p id="missing" x-data="datacircleBest('nope')" x-text="error ? error.status + ' ' + error.message : ''"></p>
      <div id="table" x-datacircle-best-plans="{ api: 'email-finder', limit: 3 }"></div>
      <p id="magic" x-data="{ first: '' }" x-init="first = (await $datacircle.plans({ api: 'phone-finder', sort: 'price', limit: 1 })).plans[0].api" x-text="first"></p>`)
    expect(Number((await shows(host, '#apis', 'APIs')).split(' ')[0])).toBeGreaterThan(50)
    expect(await shows(host, '#best', '1,2,3')).toBe('1,2,3')
    expect(await shows(host, '#plans', 'GetProspect')).toBe('GetProspect')
    expect(await shows(host, '#provider', 'Bright Data')).toBe('Bright Data')
    expect(await shows(host, '#missing', '404')).toBe('404 no API has the slug nope')
    await shows(host, '#table', 'Data from Datacircle')
    expect(host.querySelectorAll('#table tbody tr')).toHaveLength(3)
    expect(host.querySelector('#table a.datacircle-credit')?.getAttribute('href')).toBe('https://datacircle.dev/best-email-finder-api')
    expect(await shows(host, '#magic', 'Employee phone')).toBe('Employee phone')
  })
})
