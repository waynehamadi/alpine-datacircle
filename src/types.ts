// The answers of Datacircle's open API, https://api.datacircle.dev/v1 (its spec: https://api.datacircle.dev/v1/openapi.json).
// What each key means: https://datacircle.dev/fields

/** The plan an API's sheet ranks first. */
export interface DatacircleTopPlan {
  provider: string
  plan: string
  /** The plan's score out of 100. */
  score: number | null
  /** Dollars for 1,000 items on the plan. */
  perThousand: number | null
}

/** An API on Datacircle's sheet: `GET /apis` gives every one. */
export interface DatacircleApi {
  /** The API's name, like "Employee email". */
  api: string
  /** The API's slug, like "email-finder": the other calls take it. */
  slug: string
  /** How many plans the API has on the sheet. */
  plans: number
  /** How many providers sell it. */
  providers: number
  /** The API's sheet on datacircle.dev: its plans and their prices. */
  sheetPage: string | null
  /** The API's best page on datacircle.dev: its providers ranked on our benchmark. */
  bestPage: string | null
  /** The plan the sheet ranks first, null when none of the API's plans has a rank. */
  best: DatacircleTopPlan | null
}

/** A plan: one row of an API's sheet. A plan holds about 90 keys: https://datacircle.dev/fields says what each one means. */
export interface DatacirclePlan {
  /** Who sells the call. */
  provider: string
  /** The API's name, like "Employee email". */
  api: string
  /** The plan's name on the provider's pricing page. */
  plan: string
  /** The plan's place among the scored plans on the API's sheet, 1 the best. Null when the plan has no score. */
  rank: number | null
  /** The plan's score out of 100. */
  score: number | null
  /** Dollars for 1,000 items on the plan. 0 on a free plan. */
  perThousand: number | null
  /** Dollars for 1,000 calls the provider has no answer for. 0 when the provider charges nothing for them. */
  notFoundPerThousand: number | null
  /** The plan's price, in `currency`. */
  pay: number | null
  /** The currency of `pay`, like "USD". */
  currency: string
  /** How you pay: "free", "on-demand", "monthly", "yearly", "one-time"... */
  billing: string
  /** What the plan gives for the price, counted in `unit`. */
  units: number | null
  /** The unit the plan charges by, like "credit" or "request". */
  unit: string
  /** When `units` come back, like "month". */
  renews: string | null
  /** The plan's strengths, like "nothing charged when not found". */
  strengths: string[]
  /** The median time a call takes, in milliseconds. */
  latencyMs: number | null
  /** The most calls a second. */
  perSecond: number | null
  /** The price counts a "call" or a "result". */
  per: string | null
  /** The provider's website. */
  website: string
  /** The page where you buy the plan. */
  pricingPage: string
  /** The provider's page for the call. */
  docs: string
  /** The plan's own page on datacircle.dev. */
  page: string
  /** The day we last read the plan's values, like "2026-11-06". */
  checked: string
  /** Every other key of the plan: https://datacircle.dev/fields */
  [key: string]: unknown
}

/** `GET /apis/{slug}/best`: an API's plans, best first. */
export interface DatacircleBest {
  api: string
  slug: string
  sheetPage: string | null
  bestPage: string | null
  /** How many plans the API has. */
  total: number
  /** The plans, best first, each with its rank. */
  plans: DatacirclePlan[]
}

/** `GET /plans`: the plans found. */
export interface DatacirclePlans {
  /** How many plans were found. */
  total: number
  /** How many found plans were skipped first. */
  offset: number
  /** The API's sheet, when the search named an API. */
  sheetPage?: string | null
  /** The API's best page, when the search named an API. */
  bestPage?: string | null
  plans: DatacirclePlan[]
}

/** One API a provider sells, in `GET /providers/{slug}`. */
export interface DatacircleProviderApi {
  api: string
  slug: string
  /** The provider's place among the API's providers, 1 the best. Null when none of its plans has a rank. */
  rank: number | null
  /** How many plans the provider has on the API. */
  planCount: number
  sheetPage: string | null
  bestPage: string | null
  /** The provider's plans on the API: all of them, its best one alone, or none when `plans` is "none". */
  plans?: DatacirclePlan[]
}

/** `GET /providers/{slug}`: one provider on every API it sells. */
export interface DatacircleProvider {
  provider: string
  slug: string
  website: string
  apis: DatacircleProviderApi[]
}

/** The body of a failed call, like `{"error": "no API has the slug nope", "slugs": [...]}`. */
export interface DatacircleErrorBody {
  /** What went wrong, in the API's words. */
  error: string
  /** Every API's slug, when the slug sent matches no API. */
  slugs?: string[]
}

/** The parameters of `best`, `$datacircle.best` and `datacircleBest`. */
export interface DatacircleBestParams {
  /** How many plans to get, 1 to 50. The API gives 10 when left out. */
  limit?: number
}

/** The parameters of `plans`, `$datacircle.plans` and `datacirclePlans`. */
export interface DatacirclePlansParams {
  /** Only this API's plans: its slug, like "email-finder", or its name, like "Employee email". */
  api?: string
  /** Words that must all be in the provider's or the plan's name, like "bright data". */
  query?: string
  /** "score" (best first, the default), "provider" (A to Z) or "price" (dollars for 1,000, lowest first). */
  sort?: 'score' | 'provider' | 'price'
  /** How many plans to get, 1 to 50. The API gives 10 when left out. */
  limit?: number
  /** How many found plans to skip first. */
  offset?: number
}

/** The parameters of `provider`, `$datacircle.provider` and `datacircleProvider`. */
export interface DatacircleProviderParams {
  /** Which of the provider's plans each API gives: "all" (the default), "best" (its best plan there alone) or "none" (no plans). */
  plans?: 'all' | 'best' | 'none'
}
