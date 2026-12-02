// The script-tag build, dist/cdn.min.js: put it before Alpine's own script, and Alpine starts with the plugin.
// data-base-url on its tag calls the API through a proxy of yours.
import { datacircle } from './plugin.js'
import type { AlpineLike } from './plugin.js'

interface AlpineGlobal {
  plugin: (callback: (Alpine: AlpineLike) => void) => void
}

const baseUrl = (document.currentScript as HTMLScriptElement | null)?.dataset.baseUrl
document.addEventListener('alpine:init', () => {
  const Alpine = (window as unknown as { Alpine: AlpineGlobal }).Alpine
  Alpine.plugin(baseUrl ? datacircle.configure({ baseUrl }) : datacircle)
})
