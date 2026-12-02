// The calls the components share: one call an address, however many components ask for it, its answer kept for the page's life.
// A call no component waits for any more is cancelled.
import type { DatacircleClient } from './client.js'

/** What the components read of one address. */
export interface DatacircleEntry<T = unknown> {
  /** The API's answer, once it came. Kept while the address is called again. */
  data?: T
  /** The last call's error: a DatacircleError for the API's refusals. */
  error?: Error
  /** Whether a call is under way. */
  isLoading: boolean
}

/** Makes an object reactive: Alpine.reactive in the plugin. */
export type Reactive = <T extends object>(target: T) => T

export class DatacircleCache {
  readonly client: DatacircleClient
  // The entries stay plain, so that no answer is made reactive here. An effect that reads an address's entry reads its count
  // too, and runs again when the entry is replaced.
  private readonly entries = new Map<string, DatacircleEntry>()
  private readonly changes: Record<string, number>
  private readonly waiting = new Map<string, number>()
  private readonly calls = new Map<string, { controller: AbortController, done: Promise<void> }>()

  constructor(client: DatacircleClient, reactive: Reactive = target => target) {
    this.client = client
    this.changes = reactive({})
  }

  /** The entry of an address, read reactively. */
  get<T>(url: string): DatacircleEntry<T> | undefined {
    void this.changes[url]
    return this.entries.get(url) as DatacircleEntry<T> | undefined
  }

  private set(url: string, entry: DatacircleEntry | undefined): void {
    if (entry) this.entries.set(url, entry)
    else this.entries.delete(url)
    this.changes[url] = (this.changes[url] ?? 0) + 1
  }

  /** An answer given before any call (a component's `initialData`): kept, and no call made for it, when the address has none yet. */
  seed<T>(url: string, entry: DatacircleEntry<T>): void {
    if (!this.entries.has(url)) this.set(url, entry)
  }

  /** Waits for an address, and calls it when it has no answer yet or its last call failed. The function returned stops waiting. */
  hold(url: string): () => void {
    this.waiting.set(url, (this.waiting.get(url) ?? 0) + 1)
    const entry = this.entries.get(url)
    if (!this.calls.has(url) && (!entry || (entry.error && entry.data === undefined))) void this.load(url)
    let held = true
    return () => {
      if (!held) return
      held = false
      this.waiting.set(url, (this.waiting.get(url) ?? 1) - 1)
      // Checked a moment after: a component that takes another's place asks for the same address at once, and the call goes on.
      setTimeout(() => {
        if ((this.waiting.get(url) ?? 0) > 0) return
        this.waiting.delete(url)
        this.calls.get(url)?.controller.abort()
      }, 0)
    }
  }

  /** Calls an address, or joins its call under way. Never throws: an error is in the entry. */
  load(url: string): Promise<void> {
    const running = this.calls.get(url)
    if (running) return running.done
    const controller = new AbortController()
    const before = this.entries.get(url)
    this.set(url, { data: before?.data, error: undefined, isLoading: true })
    const done = this.client.get(url, { signal: controller.signal }).then(
      (data) => {
        this.set(url, { data, error: undefined, isLoading: false })
      },
      (error: unknown) => {
        if (controller.signal.aborted) {
          // Cancelled: nobody waits for it; the next one to ask calls it again.
          this.set(url, before)
          return
        }
        this.set(url, { data: before?.data, error: error instanceof Error ? error : new Error(String(error)), isLoading: false })
      },
    ).finally(() => this.calls.delete(url))
    this.calls.set(url, { controller, done })
    return done
  }

  /** The answer of an address: the one kept, else a call's, joined when one is under way. A failed call throws its error. */
  async answer<T>(url: string): Promise<T> {
    // Waiting keeps the call going should every component that asked for it go meanwhile.
    this.waiting.set(url, (this.waiting.get(url) ?? 0) + 1)
    try {
      const kept = this.entries.get(url)
      if (this.calls.has(url) || !kept || kept.error) await this.load(url)
      const entry = this.entries.get(url) as DatacircleEntry<T> | undefined
      if (entry?.error) throw entry.error
      return entry?.data as T
    } finally {
      this.waiting.set(url, (this.waiting.get(url) ?? 1) - 1)
      if (this.waiting.get(url) === 0) this.waiting.delete(url)
    }
  }
}
