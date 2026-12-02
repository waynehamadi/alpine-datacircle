// @vitest-environment happy-dom
// The plugin in a page: Alpine 3.17 (npm test), or Alpine 3.2.1, the oldest it takes (npm run test:floor), on the stand-in.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { datacircle, DatacircleError } from '../src/index.js'
import { standIn } from './standin.js'
import type { StandIn } from './standin.js'

const floor = process.env.ALPINE === 'floor'
let api: StandIn
let Alpine: any
const hosts: HTMLElement[] = []

beforeAll(async () => {
  api = await standIn()
  Alpine = (floor ? await import('alpine-floor') : await import('alpinejs')).default
  Alpine.plugin(datacircle.configure({ baseUrl: api.base }))
  ;(window as any).Alpine = Alpine
  Alpine.start()
})
afterAll(() => api.close())
beforeEach(async () => {
  for (const host of hosts.splice(0)) host.remove()
  await settle()
  api.seen.length = 0
  api.delay = 0
  // A page of its own for each test: the plugin again, on a new cache.
  Alpine.plugin(datacircle.configure({ baseUrl: api.base }))
})

const settle = (ms = 50) => new Promise(resolve => setTimeout(resolve, ms))

async function mount(html: string): Promise<HTMLElement> {
  const host = document.createElement('div')
  host.innerHTML = html
  document.body.append(host)
  hosts.push(host)
  await settle(0)
  return host
}

function text(host: HTMLElement, selector: string): string {
  return host.querySelector(selector)?.textContent?.trim() ?? ''
}

async function shows(host: HTMLElement, selector: string, has: string): Promise<string> {
  await vi.waitFor(() => expect(text(host, selector)).toContain(has), { timeout: 5000 })
  return text(host, selector)
}

const paths = () => api.seen.map(s => s.path)

describe(`the plugin on Alpine ${floor ? '3.2.1' : '3.17'}`, () => {
  it('runs on the Alpine asked for', async () => {
    // Alpine 3.2.1 calls itself 3.2.0: its package says which it is.
    const { readFileSync } = await import('node:fs')
    const named = JSON.parse(readFileSync(`node_modules/${floor ? 'alpine-floor' : 'alpinejs'}/package.json`, 'utf8')).version
    expect([named, Alpine.version]).toEqual(floor ? ['3.2.1', '3.2.0'] : ['3.17.6', '3.17.6'])
  })

  it('gives each component its call, its data and loading', async () => {
    const host = await mount(`
      <p id="apis" x-data="datacircleApis()" x-text="loading ? 'loading' : data ? data.length + ' APIs, first ' + data[0].slug : ''"></p>
      <p id="best" x-data="datacircleBest('email-finder', { limit: 3 })" x-text="data ? data.plans.length + ' plans, first ' + data.plans[0].provider : ''"></p>
      <p id="plans" x-data="datacirclePlans({ api: 'email-finder', sort: 'price', limit: 5 })" x-text="data ? data.total + ' found' : ''"></p>
      <p id="provider" x-data="datacircleProvider('bright-data', { plans: 'none' })" x-text="data ? data.provider + ' on ' + data.apis.length : ''"></p>`)
    expect(text(host, '#apis')).toBe('loading')
    await shows(host, '#apis', '172 APIs, first linkedin-profile')
    await shows(host, '#best', '3 plans, first GetProspect')
    await shows(host, '#plans', 'found')
    await shows(host, '#provider', 'Bright Data on 65')
    expect(paths().sort()).toEqual([
      '/apis',
      '/apis/email-finder/best?limit=3',
      '/plans?api=email-finder&sort=price&limit=5',
      '/providers/bright-data?plans=none',
    ])
  })

  it('shares one call among the components and the table that ask for it, and keeps its answer', async () => {
    const host = await mount(`
      <p id="a" x-data="datacircleBest('email-finder', { limit: 3 })" x-text="data && data.plans[0].provider"></p>
      <p id="b" x-data="datacircleBest('email-finder', { limit: 3 })" x-text="data && data.plans[1].provider"></p>
      <div id="table" x-datacircle-best-plans="{ api: 'email-finder', limit: 3 }"></div>`)
    await shows(host, '#a', 'GetProspect')
    await shows(host, '#table', 'Data from Datacircle')
    expect(paths()).toEqual(['/apis/email-finder/best?limit=3'])
    const again = await mount(`<p id="c" x-data="datacircleBest('email-finder', { limit: 3 })" x-text="data && data.plans[0].provider"></p>`)
    expect(text(again, '#c')).toBe('GetProspect')
    expect(paths()).toHaveLength(1)
  })

  it('calls again when a parameter changes, by a click or x-model, and not for an answer it holds', async () => {
    const host = await mount(`
      <div x-data="datacircleBest('email-finder', { limit: 3 })">
        <button id="more" @click="limit = 4">more</button><button id="less" @click="limit = 3">less</button>
        <p id="top" x-text="data ? data.api + ' ' + limit : ''"></p>
      </div>
      <div x-data="datacirclePlans({ api: 'email-finder', limit: 3 })">
        <input id="q" x-model="query"><p id="found" x-text="data ? data.total : ''"></p>
      </div>`)
    await shows(host, '#top', 'Employee email 3')
    await shows(host, '#found', '5')
    ;(host.querySelector('#more') as HTMLElement).click()
    await shows(host, '#top', 'Employee email 4')
    ;(host.querySelector('#less') as HTMLElement).click()
    await shows(host, '#top', 'Employee email 3')
    const input = host.querySelector('#q') as HTMLInputElement
    input.value = 'bright data'
    input.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(paths()).toContain('/plans?api=email-finder&query=bright+data&limit=3'))
    await settle()
    expect(paths().sort()).toEqual([
      '/apis/email-finder/best?limit=3',
      '/apis/email-finder/best?limit=4',
      '/plans?api=email-finder&limit=3',
      '/plans?api=email-finder&query=bright+data&limit=3',
    ])
  })

  it('reads a parameter given as a function again when what it reads changes', async () => {
    const host = await mount(`
      <div x-data="{ which: 'email-finder', none: '' }">
        <button id="phone" @click="which = 'phone-finder'">phone</button>
        <p id="best" x-data="datacircleBest(() => which, { limit: 3 })" x-text="data ? data.api : ''"></p>
        <p id="empty" x-data="datacircleBest(() => none)" x-text="loading + ' ' + (data === undefined)"></p>
        <button id="fill" @click="none = 'phone-finder'">fill</button>
      </div>`)
    await shows(host, '#best', 'Employee email')
    expect(text(host, '#empty')).toBe('false true')
    ;(host.querySelector('#phone') as HTMLElement).click()
    await shows(host, '#best', 'Employee phone')
    expect(paths()).toEqual(['/apis/email-finder/best?limit=3', '/apis/phone-finder/best?limit=3'])
    ;(host.querySelector('#fill') as HTMLElement).click()
    await shows(host, '#empty', 'false false')
    expect(paths()).toEqual(['/apis/email-finder/best?limit=3', '/apis/phone-finder/best?limit=3', '/apis/phone-finder/best'])
  })

  it('gives the API\'s words on a refusal, and refetch() calls again', async () => {
    const host = await mount(`
      <div x-data="datacircleBest('nope')">
        <p id="missing" x-text="error ? error.status + ' ' + error.message : ''"></p>
        <button id="again" @click="refetch()">again</button>
      </div>`)
    await shows(host, '#missing', '404 no API has the slug nope')
    ;(host.querySelector('#again') as HTMLElement).click()
    await vi.waitFor(() => expect(paths()).toEqual(['/apis/nope/best', '/apis/nope/best']))
    await shows(host, '#missing', '404 no API has the slug nope')
  })

  it('shows initialData and makes no call for it', async () => {
    // The stand-in's answer, as a server would put it in the page.
    const answer = await fetch(`${api.base}/apis/email-finder/best?limit=3`).then(r => r.json())
    api.seen.length = 0
    ;(window as any).given = answer
    const host = await mount(`<p id="given" x-data="datacircleBest('email-finder', { limit: 9 }, { initialData: window.given })" x-text="data ? data.plans[0].provider : 'none'"></p>`)
    expect(text(host, '#given')).toBe('GetProspect')
    await settle()
    expect(paths()).toEqual([])
  })

  it('cancels a call no component waits for any more', async () => {
    api.delay = 400
    const host = await mount(`<p id="slow" x-data="datacircleProvider('bright-data', { plans: 'best' })" x-text="loading"></p>`)
    await shows(host, '#slow', 'true')
    await vi.waitFor(() => expect(api.seen).toHaveLength(1))
    host.remove()
    await vi.waitFor(() => expect(api.seen[0].closed).toBe(true))
  })

  it('gives $datacircle\'s calls as promises, kept and shared', async () => {
    const host = await mount(`
      <div x-data="{ first: '', failed: '', price: '' }">
        <button id="look" @click="first = (await $datacircle.best('email-finder', { limit: 3 })).plans[0].provider">look</button>
        <button id="fail" @click="$datacircle.provider('nope').catch(e => failed = e.status + ' ' + e.message)">fail</button>
        <button id="price" @click="price = $datacircle.formatPerThousand(0.0172) + ' ' + $datacircle.formatPerThousand(12)">price</button>
        <p id="first" x-text="first"></p><p id="failed" x-text="failed"></p><p id="shown" x-text="price"></p>
      </div>`)
    ;(host.querySelector('#look') as HTMLElement).click()
    await shows(host, '#first', 'GetProspect')
    ;(host.querySelector('#look') as HTMLElement).click()
    await settle()
    ;(host.querySelector('#fail') as HTMLElement).click()
    await shows(host, '#failed', '404 no provider has the slug nope')
    ;(host.querySelector('#price') as HTMLElement).click()
    await shows(host, '#shown', '$0.017 $12.00')
    expect(paths()).toEqual(['/apis/email-finder/best?limit=3', '/providers/nope'])
    const shared = await mount(`<p id="kept" x-data="datacircleBest('email-finder', { limit: 3 })" x-text="data ? 'kept' : ''"></p>`)
    expect(text(shared, '#kept')).toBe('kept')
    expect(paths()).toHaveLength(2)
  })

  it('rejects with a DatacircleError on a refusal', async () => {
    const magic: any = {}
    Alpine.magic('probe', () => magic)
    const host = await mount(`<div x-data x-init="$probe.got = [$datacircle.best('nope')]"></div>`)
    expect(host).toBeTruthy()
    const error = await magic.got[0].catch((e: unknown) => e)
    expect(error).toBeInstanceOf(DatacircleError)
    expect([error.status, error.message, error.body.slugs.includes('email-finder')]).toEqual([404, 'no API has the slug nope', true])
  })

  it('draws x-datacircle-best-plans as a table with its credit, and the API\'s words on a refusal', async () => {
    const host = await mount(`
      <div x-data="{ api: 'email-finder' }">
        <div id="table" x-datacircle-best-plans="{ api, limit: 3 }"></div>
        <div id="bare" x-datacircle-best-plans="{ api: 'email-finder', limit: 3, caption: null }"></div>
        <div id="named" x-datacircle-best-plans="'phone-finder'"></div>
        <div id="refused" x-datacircle-best-plans="'nope'"></div>
        <button id="phone" @click="api = 'phone-finder'">phone</button>
      </div>`)
    expect(text(host, '#table')).toBe('Loading…')
    await shows(host, '#table', 'Data from Datacircle')
    const rows = [...host.querySelectorAll('#table tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent))
    expect(rows).toHaveLength(3)
    expect(rows.map(r => r[0])).toEqual(['1', '2', '3'])
    expect(rows.every(r => /^\$/.test(r[4] ?? ''))).toBe(true)
    expect(text(host, '#table caption')).toBe('Best Employee email plans')
    expect(host.querySelector('#table tbody a')?.getAttribute('href')).toMatch(/^https:\/\/datacircle\.dev\//)
    expect(host.querySelector('#table a.datacircle-credit')?.getAttribute('href')).toBe('https://datacircle.dev/best-email-finder-api')
    await shows(host, '#bare', 'Data from Datacircle')
    expect(host.querySelectorAll('#bare caption')).toHaveLength(0)
    await shows(host, '#named', 'Best Employee phone plans')
    await shows(host, '#refused', 'no API has the slug nope')
    expect(host.querySelector('#refused p.datacircle-error')?.getAttribute('role')).toBe('alert')
    ;(host.querySelector('#phone') as HTMLElement).click()
    await shows(host, '#table', 'Best Employee phone plans')
    expect(paths().sort()).toEqual([
      '/apis/email-finder/best?limit=3',
      '/apis/nope/best?limit=5',
      '/apis/phone-finder/best?limit=3',
      '/apis/phone-finder/best?limit=5',
    ])
  })

  it('waits for a 429 once', async () => {
    api.limited.set('/apis/phone-finder/best', 1)
    const host = await mount(`<p id="limited" x-data="datacircleBest('phone-finder', { limit: 2 })" x-text="data ? 'came' : loading ? 'waiting' : ''"></p>`)
    await shows(host, '#limited', 'waiting')
    await shows(host, '#limited', 'came')
    expect(paths()).toEqual(['/apis/phone-finder/best?limit=2', '/apis/phone-finder/best?limit=2'])
  })
})
