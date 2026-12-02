const DOLLARS = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const CENTS = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: 2 })

/** Dollars for 1,000: cents kept below $1, like $0.017. A dash when the plan has no price. */
export function formatPerThousand(value: number | null | undefined): string {
  if (value === null || value === undefined) return '–'
  return value > 0 && value < 1 ? CENTS.format(value) : DOLLARS.format(value)
}
