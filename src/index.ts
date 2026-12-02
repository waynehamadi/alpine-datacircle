// @datacircle/alpine: an Alpine.js plugin on Datacircle's open API, https://api.datacircle.dev/v1. No key and no account.
// Alpine.plugin(datacircle) gives every page $datacircle, four x-data components and x-datacircle-best-plans.
import { datacircle } from './plugin.js'

export { datacircle, bestPlansTable } from './plugin.js'
export type {
  AlpineLike,
  DatacircleBestPlansOptions,
  DatacircleComponent,
  DatacircleComponentOptions,
  DatacircleInput,
  DatacircleMagic,
  DatacircleOptions,
  DatacirclePlugin,
} from './plugin.js'
export { DatacircleClient, DatacircleError } from './client.js'
export type { DatacircleClientOptions, DatacircleRequestOptions } from './client.js'
export { DatacircleCache } from './cache.js'
export type { DatacircleEntry, Reactive } from './cache.js'
export { formatPerThousand } from './format.js'
export { BASE_URL, HOME, VERSION } from './constants.js'
export type * from './types.js'

export default datacircle
