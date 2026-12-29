const iso = (d: Date) => new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
/** Noon of the local day that was this many days ago, so that a changed clock never moves a day. */
const noon = (days: number) => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - days, 12)
}

/** The start of the local day that was this many days ago. */
export const daysAgo = (days: number) => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - days).getTime()
}
/** The local day of a moment as YYYY-MM-DD, the way the programs write it. */
export const dayOf = (at: number) => iso(new Date(at))

/** The last days until today. */
export const recent = (count: number) =>
  Array.from({ length: count }, (_, i) => iso(noon(count - 1 - i)))

export type Span = { from: string; to: string }
export type Timeline = { unit: 'day' | 'week' | 'month'; spans: Span[] }
/** Every one of the last days for itself. */
export const daily = (count: number): Timeline => ({
  unit: 'day',
  spans: recent(count).map((day) => ({ from: day, to: day })),
})
/**
 * From the first day until today, in as many parts as a chart can show: up to a month by day, up to
 * about half a year by week, and a longer time by month.
 */
export function since(first: string): Timeline {
  const [year, month, day] = first.split('-').map(Number)
  const past = Math.round((+noon(0) - +new Date(year, month - 1, day, 12)) / 86400000)
  const days = Math.max(14, past + 1)
  if (days <= 31) return daily(days)
  if (days <= 217) {
    const weeks = Math.ceil(days / 7)
    return {
      unit: 'week',
      spans: Array.from({ length: weeks }, (_, i) => {
        const back = 7 * (weeks - 1 - i)
        return { from: iso(noon(back + 6)), to: iso(noon(back)) }
      }),
    }
  }
  const now = new Date(),
    spans: Span[] = []
  for (let i = 0; i < 36; i++) {
    const from = iso(new Date(now.getFullYear(), now.getMonth() - i, 1, 12))
    spans.unshift({ from, to: iso(new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 12)) })
    if (from <= first) break
  }
  return { unit: 'month', spans }
}
