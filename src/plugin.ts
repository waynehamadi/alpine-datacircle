// The Alpine.js plugin: Alpine.plugin(datacircle) registers, on one client and one cache for the page,
// - $datacircle, the four calls as promises: x-init="best = await $datacircle.best('email-finder')";
// - datacircleApis(), datacircleBest(slug), datacirclePlans(params) and datacircleProvider(slug), components for x-data, each with
//   data, error, loading and refetch();
// - x-datacircle-best-plans, an API's best plans as a table with its credit.
import { DatacircleCache } from './cache.js'
import type { DatacircleEntry } from './cache.js'
import { DatacircleClient } from './client.js'
import { HOME } from './constants.js'
import { formatPerThousand } from './format.js'
import type {
  DatacircleApi,
  DatacircleBest,
  DatacircleBestParams,
  DatacirclePlans,
  DatacirclePlansParams,
  DatacircleProvider,
  DatacircleProviderParams,
} from './types.js'

/** What the plugin uses of Alpine: the Alpine object `Alpine.plugin` gives it, of Alpine 3.2.1 or later: 3.2.0's x-data breaks in a bundle, and 3.1 takes no arguments in x-data. */
export interface AlpineLike {
  reactive: (...args: any[]) => any
  effect: (...args: any[]) => any
  release: (...args: any[]) => any
  magic: (...args: any[]) => any
  data: (...args: any[]) => any
  directive: (...args: any[]) => any
  addRootSelector?: (...args: any[]) => any
  prefixed?: (...args: any[]) => any
}

/** The plugin's options. */
export interface DatacircleOptions {
  /** The API's address, to call it through a proxy of yours: https://api.datacircle.dev/v1 when left out. */
  baseUrl?: string
  /** A client of your own, like `new DatacircleClient({ baseUrl, fetch })`. */
  client?: DatacircleClient
}

/** A parameter of a component: a value, or a function read again whenever what it reads changes. */
export type DatacircleInput<T> = T | null | undefined | (() => T | null | undefined)

/** A component's last argument. */
export interface DatacircleComponentOptions<T> {
  /** An answer you already have, like one your server put in the page: shown at once, and no call made for it. */
  initialData?: T
}

/** What each component gives its element, besides its parameters. */
export interface DatacircleComponent<T> {
  /** The API's answer, once it came. Kept while `refetch()` calls again. */
  data: T | undefined
  /** Why the last call failed: a `DatacircleError` holds the API's status and words. */
  error: Error | undefined
  /** Whether a call is under way. */
  loading: boolean
  /** Calls the API again. */
  refetch(): Promise<void>
  /** Called by Alpine: calls the API, and again whenever a parameter changes. */
  init(): void
  /** Called by Alpine when the element goes: its call is cancelled when no other component waits for it. */
  destroy(): void
}

/** `$datacircle`: the four calls, each answer kept for the page and shared with the components. */
export interface DatacircleMagic {
  /** Every API on Datacircle's sheet. `GET /apis` */
  apis(): Promise<DatacircleApi[]>
  /** An API's plans, best first. `GET /apis/{slug}/best` */
  best(slug: string, params?: DatacircleBestParams): Promise<DatacircleBest>
  /** The plans of an API, a provider or a price. `GET /plans` */
  plans(params?: DatacirclePlansParams): Promise<DatacirclePlans>
  /** One provider on every API it sells. `GET /providers/{slug}` */
  provider(slug: string, params?: DatacircleProviderParams): Promise<DatacircleProvider>
  /** The client the calls go through. */
  client: DatacircleClient
  /** Dollars for 1,000, like $0.017 or $1.50. */
  formatPerThousand: typeof formatPerThousand
}

/** The plugin: `Alpine.plugin(datacircle)`, or `Alpine.plugin(datacircle.configure({ baseUrl }))`. */
export interface DatacirclePlugin {
  (Alpine: AlpineLike): void
  /** The plugin on a proxy of yours, or on a client of your own. */
  configure(options: DatacircleOptions): (Alpine: AlpineLike) => void
}

function read<T>(input: DatacircleInput<T>): T | null | undefined {
  return typeof input === 'function' ? (input as () => T | null | undefined)() : input
}

function filled(slug: unknown): slug is string {
  return typeof slug === 'string' && slug.trim() !== ''
}

type Scope = Record<string, any>

// A component for x-data: its parameters are its own keys, so that x-model or a click can change them, and each change calls again.
function component<T>(
  Alpine: AlpineLike,
  cache: DatacircleCache,
  parameters: Record<string, unknown>,
  address: (scope: Scope) => string | null,
  options: DatacircleComponentOptions<T> | undefined,
): DatacircleComponent<T> & Record<string, unknown> {
  let runner: unknown
  let release: (() => void) | undefined
  let scope: Scope | undefined
  return {
    ...parameters,
    data: undefined,
    error: undefined,
    loading: false,
    init(this: Scope) {
      // `this` is the element's scope: the component's keys, then its parents'.
      scope = this
      let held: string | null | undefined
      let first = true
      runner = Alpine.effect(() => {
        const url = address(scope!)
        if (url !== held) {
          release?.()
          release = undefined
          held = url
          if (url !== null) {
            // initialData is the answer of the first parameters alone: a call with others is made.
            if (first && options?.initialData !== undefined) cache.seed(url, { data: options.initialData, isLoading: false })
            release = cache.hold(url)
          }
          first = false
        }
        const entry: DatacircleEntry<T> | undefined = url === null ? undefined : cache.get<T>(url)
        scope!.data = entry?.data
        scope!.error = entry?.error
        scope!.loading = entry?.isLoading ?? false
      })
    },
    destroy() {
      if (runner) Alpine.release(runner)
      runner = undefined
      release?.()
      release = undefined
    },
    refetch(this: Scope) {
      const url = address(scope ?? this)
      return url === null ? Promise.resolve() : cache.load(url)
    },
  }
}

function element<K extends keyof HTMLElementTagNameMap>(
  document: Document, tag: K, attributes: Record<string, string> = {}, ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, value)
  made.append(...children)
  return made
}

/** The table of an answer of `best`: rank, provider, plan (a link to its page on datacircle.dev), score out of 100, $ per 1,000, and the credit. */
export function bestPlansTable(document: Document, best: DatacircleBest, caption?: string | null): HTMLElement {
  const table = element(document, 'table')
  if (caption !== null) table.append(element(document, 'caption', {}, caption ?? `Best ${best.api} plans`))
  table.append(element(document, 'thead', {}, element(document, 'tr', {},
    ...['Rank', 'Provider', 'Plan', 'Score /100', '$ per 1,000'].map(name => element(document, 'th', { scope: 'col' }, name)))))
  table.append(element(document, 'tbody', {}, ...best.plans.map(plan => element(document, 'tr', {},
    element(document, 'td', {}, String(plan.rank ?? '–')),
    element(document, 'td', {}, plan.provider),
    element(document, 'td', {}, plan.page ? element(document, 'a', { href: plan.page }, plan.plan) : plan.plan),
    element(document, 'td', {}, String(plan.score ?? '–')),
    element(document, 'td', {}, formatPerThousand(plan.perThousand)),
  ))))
  const credit = element(document, 'a', { href: best.bestPage || HOME, class: 'datacircle-credit' }, 'Data from Datacircle')
  return element(document, 'figure', { class: 'datacircle-best' }, table, element(document, 'figcaption', {}, credit))
}

/** What x-datacircle-best-plans takes: an API's slug, or its slug with how many plans and the table's caption. */
export interface DatacircleBestPlansOptions {
  /** The API's slug, like "email-finder". */
  api: string
  /** How many plans to show, 1 to 50: 5 when left out. */
  limit?: number
  /** The table's caption: "Best <API> plans" when left out, none when null. */
  caption?: string | null
}

function install(Alpine: AlpineLike, options: DatacircleOptions): void {
  const client = options.client ?? new DatacircleClient({ baseUrl: options.baseUrl })
  const cache = new DatacircleCache(client, Alpine.reactive)

  const magic: DatacircleMagic = {
    apis: () => cache.answer(client.apisUrl()),
    best: (slug, params) => cache.answer(client.bestUrl(slug, params)),
    plans: params => cache.answer(client.plansUrl(params)),
    provider: (slug, params) => cache.answer(client.providerUrl(slug, params)),
    client,
    formatPerThousand,
  }
  Alpine.magic('datacircle', () => magic)

  Alpine.data('datacircleApis', (options?: DatacircleComponentOptions<DatacircleApi[]>) =>
    component(Alpine, cache, {}, () => client.apisUrl(), options))

  Alpine.data('datacircleBest', (
    slug?: DatacircleInput<string>,
    params: { [K in keyof DatacircleBestParams]?: DatacircleInput<DatacircleBestParams[K]> } = {},
    options?: DatacircleComponentOptions<DatacircleBest>,
  ) => component(Alpine, cache, { slug, limit: params?.limit }, (scope) => {
    const value = read(scope.slug)
    return filled(value) ? client.bestUrl(value, { limit: read(scope.limit) ?? undefined }) : null
  }, options))

  Alpine.data('datacirclePlans', (
    params: { [K in keyof DatacirclePlansParams]?: DatacircleInput<DatacirclePlansParams[K]> } = {},
    options?: DatacircleComponentOptions<DatacirclePlans>,
  ) => component(Alpine, cache, {
    api: params?.api, query: params?.query, sort: params?.sort, limit: params?.limit, offset: params?.offset,
  }, scope => client.plansUrl({
    api: read(scope.api) ?? undefined,
    query: read(scope.query) ?? undefined,
    sort: read(scope.sort) ?? undefined,
    limit: read(scope.limit) ?? undefined,
    offset: read(scope.offset) ?? undefined,
  }), options))

  Alpine.data('datacircleProvider', (
    slug?: DatacircleInput<string>,
    params: { [K in keyof DatacircleProviderParams]?: DatacircleInput<DatacircleProviderParams[K]> } = {},
    options?: DatacircleComponentOptions<DatacircleProvider>,
  ) => component(Alpine, cache, { slug, plans: params?.plans }, (scope) => {
    const value = read(scope.slug)
    return filled(value) ? client.providerUrl(value, { plans: read(scope.plans) ?? undefined }) : null
  }, options))

  // x-datacircle-best-plans="'email-finder'", or "{ api: 'email-finder', limit: 3, caption: null }": called again when its value changes.
  Alpine.directive('datacircle-best-plans', (
    el: HTMLElement,
    { expression }: { expression: string },
    { evaluateLater, effect, cleanup }: {
      evaluateLater: (expression: string) => (receiver: (value: unknown) => void) => void
      effect: (callback: () => void) => unknown
      cleanup: (callback: () => void) => void
    },
  ) => {
    const given = evaluateLater(expression || 'null')
    let held: string | null | undefined
    let release: (() => void) | undefined
    effect(() => given((value) => {
      const wanted = (typeof value === 'string' ? { api: value } : (value ?? {})) as Partial<DatacircleBestPlansOptions>
      const url = filled(wanted.api) ? client.bestUrl(wanted.api, { limit: wanted.limit ?? 5 }) : null
      if (url !== held) {
        release?.()
        release = url === null ? undefined : cache.hold(url)
        held = url
      }
      const entry = url === null ? undefined : cache.get<DatacircleBest>(url)
      const document = el.ownerDocument
      if (entry?.data) el.replaceChildren(bestPlansTable(document, entry.data, wanted.caption))
      else if (entry?.error) el.replaceChildren(element(document, 'p', { class: 'datacircle-error', role: 'alert' }, entry.error.message))
      else if (url !== null) el.replaceChildren(element(document, 'p', { class: 'datacircle-loading', 'aria-busy': 'true' }, 'Loading…'))
      else el.replaceChildren()
    }))
    cleanup(() => release?.())
  })
  // The table starts on its own, out of any x-data, as x-init does. An older Alpine with no prefixed() is named on x-.
  Alpine.addRootSelector?.(() => `[${Alpine.prefixed?.('datacircle-best-plans') ?? 'x-datacircle-best-plans'}]`)
}

/** The Alpine.js plugin: `Alpine.plugin(datacircle)`. */
export const datacircle: DatacirclePlugin = Object.assign(
  (Alpine: AlpineLike) => install(Alpine, {}),
  { configure: (options: DatacircleOptions) => (Alpine: AlpineLike) => install(Alpine, options) },
)
