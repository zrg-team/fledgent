import { type Client, clients } from '@fledgent/contracts'
import type { Format, Translator } from '@fledgent/i18n'
import type { Timeline } from '../../lib/dates'

/** One column of a chart, with a part for each client. */
export type Column = {
  key: string
  /** Below the column. */
  name: string
  /** Its time in full. */
  title: string
  /** In the order of `clients`. */
  by: number[]
  /** The whole of it in words. */
  sum: string
  /** What else there is to know about it. */
  more?: string
}

/** What happened on days, as the columns of a chart. */
export function columnsOf<Row extends { day: string; client: Client }>(
  rows: Row[],
  { unit, spans }: Timeline,
  { t, fmt }: { t: Translator; fmt: Format },
  value: (rows: Row[]) => number,
  tell: (rows: Row[]) => Pick<Column, 'sum' | 'more'>,
): Column[] {
  const column = (key: string, name: string, title: string, own: Row[]): Column => ({
    ...{ key, name, title },
    by: clients.map((c) => value(own.filter((r) => r.client === c))),
    ...tell(own),
  })
  const list = spans.map(({ from, to }, i) => {
    // What is older than the first column still belongs to the whole.
    const own = rows.filter((r) => r.day && (r.day >= from || i === 0) && r.day <= to)
    const name = unit === 'month' ? fmt.month(from) : fmt.day(from)
    const title = unit === 'week' ? t('report.span', { from: name, to: fmt.day(to) }) : name
    return column(to, name, title, own)
  })
  const undated = rows.filter((r) => !r.day)
  return undated.length ? [column('', '?', t('report.undated'), undated), ...list] : list
}

/** The next clean number above the highest column. Its half is clean too. */
export function topOf(max: number, whole: boolean) {
  const half = max / 2,
    ten = 10 ** Math.floor(Math.log10(half || 1))
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10]
    .map((n) => n * ten)
    .find((n) => n >= half - ten / 1e6 && (!whole || Number.isInteger(n)))
  return 2 * (step ?? half)
}
