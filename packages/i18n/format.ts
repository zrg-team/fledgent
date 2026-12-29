import { languages, type Locale } from './locale'
import type { Translator } from './translate'

function local(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Dates, numbers and durations in the conventions of one language. */
export function createFormat(locale: Locale, t: Translator) {
  const { tag, lists = tag, dateTime, day } = languages[locale]
  const number = new Intl.NumberFormat(tag)
  const compact = new Intl.NumberFormat(tag, { notation: 'compact', maximumFractionDigits: 2 })
  const percent = new Intl.NumberFormat(tag, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
  const size = (['megabyte', 'gigabyte'] as const).map(
    (unit) => new Intl.NumberFormat(tag, { style: 'unit', unit, maximumFractionDigits: 1 }),
  )
  const kilobyte = new Intl.NumberFormat(tag, {
    style: 'unit',
    unit: 'kilobyte',
    maximumFractionDigits: 1,
  })
  const times = new Intl.DateTimeFormat(tag, dateTime)
  const days = new Intl.DateTimeFormat(tag, day)
  const months = new Intl.DateTimeFormat(tag, { month: 'short', year: 'numeric' })
  const clock = new Intl.DateTimeFormat(tag, { hour: dateTime.hour, minute: dateTime.minute })
  return {
    number: (n: number) => number.format(n),
    compact: (n: number) => compact.format(n),
    percent: (ratio: number) => percent.format(ratio),
    /** Names in a sentence: "a, b and c", or "a, b or c". */
    list: (names: string[], last: 'and' | 'or' = 'and') =>
      new Intl.ListFormat(lists, { type: last === 'and' ? 'conjunction' : 'disjunction' }).format(names),
    bytes: (n: number) => (n < 1e9 ? size[0].format(n / 1e6) : size[1].format(n / 1e9)),
    kilobytes: (n: number) => kilobyte.format(n / 1e3),
    /** Prices are always US dollars. Only the separators follow the language. */
    usd(n: number) {
      if (n > 0 && n < 0.0001) return '< $' + (0.0001).toLocaleString(tag, { maximumFractionDigits: 4 })
      return (
        '$' +
        n.toLocaleString(tag, {
          minimumFractionDigits: 2,
          maximumFractionDigits: n > 0 && n < 0.1 ? 4 : 2,
        })
      )
    },
    time: (at: number) => (at ? times.format(at) : t('common.notScanned')),
    /** In a list a short one is enough: the time of today, or the day before that. */
    moment(at: number) {
      const today = new Date(at).toDateString() === new Date().toDateString()
      return (today ? clock : days).format(at)
    },
    clock: (at: number) => clock.format(at),
    /** A local calendar day written as YYYY-MM-DD. */
    day: (date: string) => days.format(local(date)),
    /** The month of such a day. */
    month: (date: string) => months.format(local(date)),
    duration(seconds: number) {
      if (seconds % 3600 === 0) return t('common.hours', { count: seconds / 3600 })
      if (seconds % 60 === 0) return t('common.minutes', { count: seconds / 60 })
      return t('common.seconds', { count: seconds })
    },
  }
}
export type Format = ReturnType<typeof createFormat>
