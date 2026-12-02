// A client of Datacircle's open API, https://api.datacircle.dev/v1: no key and no account. It runs wherever fetch does:
// in the browser, in a server's code and in Node.
import { BASE_URL, VERSION } from './constants.js'
import type {
  DatacircleApi,
  DatacircleBest,
  DatacircleBestParams,
  DatacircleErrorBody,
  DatacirclePlans,
  DatacirclePlansParams,
  DatacircleProvider,
  DatacircleProviderParams,
} from './types.js'

// A 429 is waited for once, this long at most, so that a page never hangs on the limit.
const LONGEST_WAIT_S = 30
const TIMEOUT_MS = 30_000

export interface DatacircleClientOptions {
  /** The API's address: https://api.datacircle.dev/v1 when left out. Set it to call the API through a proxy of yours. */
  baseUrl?: string
  /** The fetch the client calls: the global fetch when left out. */
  fetch?: typeof fetch
  /** How long a call may take, in milliseconds: 30,000 when left out. */
  timeout?: number
}

/** fetch's options for one call, like `signal`, `headers` or `cache`. */
export type DatacircleRequestOptions = Omit<RequestInit, 'method' | 'body'>

/** A call that failed: the API's answer when it gave one, its status 0 when the API gave none. */
export class DatacircleError extends Error {
  /** The API's status, like 404, or 0 when the API couldn't be reached or didn't answer in time. */
  readonly status: number
  /** The API's answer, like `{"error": "no API has the slug nope", "slugs": [...]}`, or null. */
  readonly body: DatacircleErrorBody | null
  /** The address called. */
  readonly url: string

  constructor(message: string, status: number, url: string, body: DatacircleErrorBody | null = null, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'DatacircleError'
    this.status = status
    this.url = url
    this.body = body
  }
}

/** The query sent: a value left out, null or empty is no parameter. */
function query(params: object | undefined): string {
  const search = new URLSearchParams()
  for (const [name, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === null) continue
    const sent = String(value).trim()
    if (sent !== '') search.set(name, sent)
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

/** The path of a slug: trimmed, its characters escaped. */
function slugPath(slug: string): string {
  return encodeURIComponent(String(slug ?? '').trim())
}

// Only a server sends a User-Agent of ours: in a browser the header would add a CORS preflight to each call.
const ON_SERVER = typeof window === 'undefined' && typeof (globalThis as { process?: { versions?: { node?: string } } }).process?.versions?.node === 'string'

function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const timer = setTimeout(done, ms)
    function done() {
      signal?.removeEventListener('abort', abort)
      resolve()
    }
    function abort() {
      clearTimeout(timer)
      reject(signal!.reason)
    }
    signal?.addEventListener('abort', abort, { once: true })
  })
}

export class DatacircleClient {
  /** The API's address, without a trailing slash. */
  readonly baseUrl: string
  private readonly fetcher?: typeof fetch
  private readonly timeout: number

  constructor(options: DatacircleClientOptions = {}) {
    this.baseUrl = (options.baseUrl || BASE_URL).replace(/\/+$/, '')
    this.fetcher = options.fetch
    this.timeout = options.timeout ?? TIMEOUT_MS
  }

  /** The address of a call: the API's address, the path and its parameters. */
  url(path: string, params?: object): string {
    return `${this.baseUrl}${path}${query(params)}`
  }

  /**
   * Every API on Datacircle's sheet, with its slug, how many plans and providers it has, its best plan and its pages.
   * `GET /apis`
   */
  apis(options?: DatacircleRequestOptions): Promise<DatacircleApi[]> {
    return this.get(this.apisUrl(), options)
  }

  /**
   * An API's plans, best first by their score out of 100, each with its rank. `GET /apis/{slug}/best`
   * @param slug The API's slug, like "email-finder": `apis()` gives every slug.
   */
  best(slug: string, params?: DatacircleBestParams, options?: DatacircleRequestOptions): Promise<DatacircleBest> {
    return this.get(this.bestUrl(slug, params), options)
  }

  /**
   * Every plan, or one API's, or those whose provider or plan name holds every word of `query`, sorted by score, provider
   * or price. `GET /plans`
   */
  plans(params?: DatacirclePlansParams, options?: DatacircleRequestOptions): Promise<DatacirclePlans> {
    return this.get(this.plansUrl(params), options)
  }

  /**
   * One provider on every API it sells: its rank on each and its plans there. `GET /providers/{slug}`
   * @param slug The provider's slug, like "bright-data".
   */
  provider(slug: string, params?: DatacircleProviderParams, options?: DatacircleRequestOptions): Promise<DatacircleProvider> {
    return this.get(this.providerUrl(slug, params), options)
  }

  /** @internal The addresses the components share their calls by. */
  apisUrl(): string {
    return this.url('/apis')
  }

  /** @internal */
  bestUrl(slug: string, params?: DatacircleBestParams): string {
    return this.url(`/apis/${slugPath(slug)}/best`, { limit: params?.limit })
  }

  /** @internal */
  plansUrl(params?: DatacirclePlansParams): string {
    return this.url('/plans', {
      api: params?.api, query: params?.query, sort: params?.sort, limit: params?.limit, offset: params?.offset,
    })
  }

  /** @internal */
  providerUrl(slug: string, params?: DatacircleProviderParams): string {
    return this.url(`/providers/${slugPath(slug)}`, { plans: params?.plans })
  }

  /** One GET of an address of the API, its JSON answer, a 429 waited for once. */
  async get<T>(url: string, options: DatacircleRequestOptions = {}): Promise<T> {
    let answer = await this.send(url, options)
    if (answer.status === 429) {
      const seconds = Number(answer.retryAfter)
      await sleep(Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, LONGEST_WAIT_S) * 1000 : 1000, options.signal)
      answer = await this.send(url, options)
    }
    let body: unknown
    try {
      body = JSON.parse(answer.text)
    } catch {
      throw new DatacircleError(`Datacircle's API answered ${answer.status} with no JSON`, answer.status, url)
    }
    if (answer.status < 200 || answer.status > 299) {
      const words = (body as DatacircleErrorBody | null)?.error
      throw new DatacircleError(typeof words === 'string' ? words : `Datacircle's API answered ${answer.status}`,
        answer.status, url, (body ?? null) as DatacircleErrorBody | null)
    }
    return body as T
  }

  /** One request, its whole answer read within the timeout. */
  private async send(url: string, options: DatacircleRequestOptions): Promise<{ status: number, retryAfter: string | null, text: string }> {
    const { signal, headers, ...init } = options
    const sent = new Headers(headers)
    if (!sent.has('accept')) sent.set('accept', 'application/json')
    if (ON_SERVER && !sent.has('user-agent')) sent.set('user-agent', `datacircle-alpine/${VERSION}`)
    // The caller's signal and the timeout both stop the call.
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, this.timeout)
    const abort = () => controller.abort(signal!.reason)
    if (signal?.aborted) abort()
    else signal?.addEventListener('abort', abort, { once: true })
    try {
      const response = await (this.fetcher ?? fetch)(url, { ...init, method: 'GET', headers: sent, signal: controller.signal })
      return { status: response.status, retryAfter: response.headers.get('retry-after'), text: await response.text() }
    } catch (error) {
      if (signal?.aborted) throw signal.reason ?? error
      if (timedOut) throw new DatacircleError(`Datacircle's API didn't answer in ${this.timeout / 1000} s`, 0, url, null, { cause: error })
      throw new DatacircleError(`Datacircle's API couldn't be reached: ${(error as Error)?.message ?? error}`, 0, url, null, { cause: error })
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    }
  }
}
