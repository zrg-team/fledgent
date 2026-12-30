import { AppWindow, ChevronDown, ChevronRight, LoaderCircle } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { dateText } from '../../lib/dateText'
import { fold } from './Fold'
import type { GroupKind, ListRow } from './list'

type Group = Extract<ListRow, { kind: 'group' }>
const names = {
  waiting: 'terminals.mood_waiting',
  working: 'terminals.mood_working',
  ready: 'terminals.mood_idle',
  outside: 'terminals.outside',
  said: 'terminals.inChats',
} as const satisfies Partial<Record<GroupKind, string>>

/** The name of a day: how people say it, and beside it the date. */
export function useDay() {
  const { t, locale } = useI18n()
  return (at: number, far: boolean): [name: string, date?: string] => {
    const date = new Date(at),
      now = new Date()
    const say = (kind: Parameters<typeof dateText>[1]) => {
      const text = dateText(locale, kind, date)
      return text[0]!.toUpperCase() + text.slice(1)
    }
    if (far) return [say(date.getFullYear() === now.getFullYear() ? 'month' : 'monthOfYear')]
    const short = say('date')
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    if (at >= midnight) return [t('terminals.dayToday'), short]
    if (at >= midnight - 86400000) return [t('terminals.dayBefore'), short]
    return [say('weekday'), short]
  }
}

/** The head of a part of the list. A click closes it. `floats` is the one that stays at the top. */
export function GroupRow({ row: r, busy, floats }: { row: Group; busy?: boolean; floats?: boolean }) {
  const { t } = useI18n(),
    day = useDay()
  const [name, date] =
    r.group === 'day' || r.group === 'month'
      ? day(r.at!, r.group === 'month')
      : [t(names[r.group]), undefined]
  return (
    <header
      className="slGroup"
      data-group={r.group}
      data-first={r.first}
      data-over={r.over}
      data-floats={floats}
    >
      <button
        className="slFold"
        aria-expanded={r.open}
        data-holds={r.holds}
        tabIndex={floats ? -1 : undefined}
        title={t(r.open ? 'terminals.fold' : 'terminals.unfold')}
        onClick={() => fold(r.id, !r.open)}
      >
        {r.group === 'outside' && <AppWindow className="slSign" />}
        <b>{name}</b>
        {r.count !== undefined && <em>{r.count}</em>}
        <ChevronDown />
        {busy && <LoaderCircle className="turning" />}
        {date && <time>{date}</time>}
      </button>
    </header>
  )
}

/** One line that shows more, or less again. */
export function MoreRow({ text, open, toggle }: { text: string; open: boolean; toggle: () => void }) {
  return (
    <button className="slMore" aria-expanded={open} onClick={toggle}>
      <ChevronRight />
      <span className="cut">{text}</span>
    </button>
  )
}
