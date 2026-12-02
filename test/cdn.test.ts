// @vitest-environment happy-dom
// The script-tag build, dist/cdn.js (npm run build first): it registers the plugin on alpine:init, on the proxy its tag names.
import { describe, expect, it } from 'vitest'

describe('dist/cdn.js', () => {
  it('registers the plugin on alpine:init, on data-base-url', async () => {
    const tag = document.createElement('script')
    tag.dataset.baseUrl = 'https://proxy.example/v1'
    Object.defineProperty(document, 'currentScript', { value: tag, configurable: true })
    // @ts-expect-error: a script with no module of its own
    await import('../dist/cdn.js')
    Object.defineProperty(document, 'currentScript', { value: null, configurable: true })
    const registered: Record<string, any> = {}
    const Alpine = {
      reactive: (target: object) => target,
      effect: () => null,
      release: () => {},
      magic: (name: string, callback: () => unknown) => { registered[`$${name}`] = callback() },
      data: (name: string, callback: unknown) => { registered[name] = callback },
      directive: (name: string, callback: unknown) => { registered[`x-${name}`] = callback },
      addRootSelector: (callback: () => string) => { registered.root = callback() },
      plugin: (callback: (alpine: unknown) => void) => callback(Alpine),
    }
    ;(window as any).Alpine = Alpine
    expect(registered).toEqual({})
    document.dispatchEvent(new Event('alpine:init'))
    expect(Object.keys(registered).sort()).toEqual([
      '$datacircle', 'datacircleApis', 'datacircleBest', 'datacirclePlans', 'datacircleProvider', 'root', 'x-datacircle-best-plans',
    ])
    expect(registered.$datacircle.client.baseUrl).toBe('https://proxy.example/v1')
    expect(registered.root).toBe('[x-datacircle-best-plans]')
  })
})
