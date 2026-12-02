# Datacircle for Alpine.js

Find the best GTM APIs. We benchmark all the GTM APIs and we put the results on our website.

Our website: https://datacircle.dev

This plugin gives your Alpine.js pages four components, a magic and a table. They call Datacircle's open API, https://api.datacircle.dev/v1. You need no key and no account.

| Component | What you get | Call |
| --- | --- | --- |
| `datacircleApis()` | Every GTM API on Datacircle, with the API's slug, number of plans, number of providers and best plan | `GET /apis` |
| `datacircleBest(slug, { limit })` | One API's plans, sorted by score out of 100, best first. Each plan comes with a rank | `GET /apis/{slug}/best` |
| `datacirclePlans({ api, query, sort, limit, offset })` | Search plans by API, provider name or plan name. You can sort them by score, provider or price | `GET /plans` |
| `datacircleProvider(slug, { plans })` | The APIs a provider sells, and the provider's rank and plans on each API | `GET /providers/{slug}` |

## Install

With script tags, put the plugin before Alpine:

```html
<script defer src="https://cdn.jsdelivr.net/npm/@datacircle/alpine@0.1/dist/cdn.min.js"></script>
<script defer src="https://cdn.jsdelivr.net/npm/alpinejs@3.x.x/dist/cdn.min.js"></script>
```

With npm:

```bash
npm install @datacircle/alpine
```

```js
import Alpine from 'alpinejs'
import datacircle from '@datacircle/alpine'

Alpine.plugin(datacircle)
window.Alpine = Alpine
Alpine.start()
```

The plugin works with Alpine 3.2.1 and later.

## Show the best plans

`x-datacircle-best-plans` shows an API's best plans as a table:

```html
<div x-datacircle-best-plans="'email-finder'"></div>
<div x-datacircle-best-plans="{ api: 'email-finder', limit: 3 }"></div>
```

The table shows each plan's rank, provider, name, score and price for 1,000 results. Each plan name links to the plan's page on datacircle.dev. A credit line under the table links to the page of the API's best plans.

The table shows 5 plans when you leave `limit` out. Set `limit` from 1 to 50. Set `caption` for your own table title, or `caption: null` for no title. The element needs no `x-data` around the table. The element shows "Loading…" during the call. On a refused API call, the element shows the error message from the API.

## Use the components

```html
<div x-data="datacirclePlans({ api: 'email-finder', sort: 'price', limit: 5 })">
  <input x-model="query" placeholder="Provider name">
  <p x-show="loading">Loading…</p>
  <p x-show="error" x-text="error?.message"></p>
  <ol>
    <template x-for="plan in data?.plans ?? []">
      <li>
        <a :href="plan.page" x-text="plan.provider + ' ' + plan.plan"></a>:
        <span x-text="$datacircle.formatPerThousand(plan.perThousand)"></span> per 1,000
      </li>
    </template>
  </ol>
</div>
```

Each component gives the element `data`, `error`, `loading` and `refetch()`.

- **datacircleApis()** lists every API on our sheet, with the best plan for each.
- **datacircleBest(slug, { limit })** gives one API's plans, best first. Set `slug` to an API's slug, like `email-finder`. Set `limit` from 1 to 50 plans. Leave `limit` out and you get 10.
- **datacirclePlans({ api, query, sort, limit, offset })** searches every plan. Set `api` to an API's slug or name. Set `query` to words that must all be in the provider name or the plan name, like `bright data`. Sort by `score`, `provider` or `price`. Set `limit` from 1 to 50. Leave `limit` out and you get 10. Set `offset` to the number of plans to skip.
- **datacircleProvider(slug, { plans })** gives one provider, like `bright-data`, with the provider's rank on each API. Set `plans` to `all` for every plan on each API. Set `plans` to `best` for the best plan alone. Set `plans` to `none` for no plans.

Each parameter is a key of the component too, like `limit` or `query`. Change a parameter with `x-model` or a click, like `@click="limit = 20"`. The component then calls the API again. To track a variable outside the component, pass a function, like `datacircleBest(() => api)`. The component calls the API again each time `api` changes. The component makes no API call for an empty slug.

Components that ask for the same call share one call. The answer stays in memory until the page closes. Ask again from another component and the component shows the answer at once. `refetch()` calls the API again. A call stops when no component waits for the answer any more.

## Call the API from an expression

`$datacircle` makes four calls to the Datacircle API. Each call returns a promise:

```html
<div x-data="{ best: null }" x-init="best = await $datacircle.best('email-finder', { limit: 1 })">
  <p x-text="best?.plans[0].provider"></p>
</div>
```

The calls are `$datacircle.apis()`, `$datacircle.best(slug, { limit })`, `$datacircle.plans({ api, query, sort, limit, offset })` and `$datacircle.provider(slug, { plans })`. The calls and the components share one cache of answers. `$datacircle.formatPerThousand(price)` writes a price for 1,000 results, like $0.017 or $7.98.

## Answers from your server

Your server can put the API response in the page as `initialData`. The component shows `initialData` and makes no API call. In a Laravel Blade view:

```html
<div x-data="datacircleBest('email-finder', { limit: 5 }, { initialData: @js($best) })">
```

Change a parameter and the component calls the API again.

`DatacircleClient` has four methods, one for each API call. The client works in the browser, in Node and in other server code:

```js
import { DatacircleClient } from '@datacircle/alpine'

const datacircle = new DatacircleClient()
const best = await datacircle.best('email-finder', { limit: 5 })
console.log(best.plans[0].provider)
```

The client's methods are `apis()`, `best(slug, { limit })`, `plans({ api, query, sort, limit, offset })` and `provider(slug, { plans })`. Each method takes the options of `fetch` as the last argument, like `signal`.

## Credit

The API's data is under the CC BY 4.0 license. We put the credit line in the table for you. Outside the table, add a link to our website. For example: `<a href="https://datacircle.dev">Data from Datacircle</a>`.

## Types

Each answer from the API has a TypeScript type. You can import the types:

```ts
import type { DatacircleApi, DatacirclePlan, DatacircleProvider } from '@datacircle/alpine'
```

Each plan comes with `provider`, `plan`, `rank`, `score` and `perThousand`, the price of 1,000 results in dollars. Plans hold `pay`, the price of the plan, and `currency`, the currency of `pay`. The `page` field holds the link to the plan's page on datacircle.dev. The `pricingPage` and `docs` fields link the provider's pages. Read what each key means at https://datacircle.dev/fields.

## Errors

On a refused call, the component's `error` is a `DatacircleError`. `error.status` holds the status, like 404. `error.message` holds the API's words, like `no API has the slug nope`. A refused `$datacircle` call rejects with a `DatacircleError`. On a failed connection to the API, `error.status` is 0.

## Network

Each call is one HTTPS GET request to https://api.datacircle.dev/v1. The request holds only the call's parameters, and no key. The API takes up to 60 calls a minute from one IP address. After a 429, the client waits for the delay in the API's answer. The client waits 30 seconds at most. Then the client calls again once. A call fails after 30 seconds without an answer. The plugin stores nothing outside the page's memory.

To call the API through a proxy, pass your proxy's URL as `baseUrl`: `Alpine.plugin(datacircle.configure({ baseUrl: 'https://your-proxy.example/v1' }))`. With script tags, put the URL in `data-base-url` on the plugin's tag.

## Links

- Datacircle: https://datacircle.dev
- The API: https://datacircle.dev/api
- The API's spec: https://api.datacircle.dev/v1/openapi.json
- What each key means: https://datacircle.dev/fields

MIT license.
