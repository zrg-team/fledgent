import { hasWords, type AgentTerminal, type StoredSession } from '@fledgent/contracts'
import type { Done, GroupKind, ListRow } from './list'
import { moodOf, nameOf } from './model'

/**
 * One day, and for what is older than a month the whole month. The same request, sent to several
 * agents or tried again, is one stack.
 */
export type Day = { id: string; at: number; far: boolean; count: number; stacks: [Done, ...Done[]][] }

const month = 31 * 86400000

/** A session stays the same object here while it says the same, so its row is not drawn again. */
const made = new WeakMap<AgentTerminal | StoredSession, Done>()
function kept(of: AgentTerminal | StoredSession, make: () => Done) {
  const old = made.get(of) ?? make()
  made.set(of, old)
  return old
}

/** Everything that is over, newest first: terminals that have ended, and what is only on the disk. */
export function doneOf(
  ended: AgentTerminal[],
  earlier: StoredSession[] | undefined,
  words: string[],
  names: Map<string, { name: string }>,
) {
  const all = ended
    .filter(
      (x) => !words.length || hasWords([nameOf(x), x.task, names.get(x.agent)?.name].join(' '), words),
    )
    .map((x) =>
      kept(x, () => ({
        ...{ key: x.id, client: x.client, title: nameOf(x), prompt: null, agent: x.agent, branch: null },
        ...{ at: x.ended!.at, mood: moodOf(x) as Done['mood'], x },
      })),
    )
  for (const s of earlier ?? [])
    all.push(
      kept(s, () => ({
        ...{
          key: 'earlier:' + s.id,
          client: s.client,
          title: s.title,
          prompt: s.prompt,
          agent: s.agent,
        },
        ...{ branch: s.branch, at: s.used, mood: 'ended', s },
      })),
    )
  return all.sort((a, b) => b.at - a.at)
}

/** Puts them into days. `now` only decides what is older than a month. */
export function daysOf(done: Done[], stacked: boolean, now = Date.now()): Day[] {
  const days: Day[] = []
  for (let i = 0; i < done.length; ) {
    const at = done[i]!.at,
      date = new Date(at),
      far = now - at > month
    const [year, part, day] = [date.getFullYear(), date.getMonth(), date.getDate()]
    // They come newest first, so one look at the calendar is enough for all of a day. The month in
    // which the days end has some of both.
    const start = new Date(year, part, far ? 1 : day).getTime()
    const by = new Map<string, [Done, ...Done[]]>()
    const from = i
    for (; i < done.length && done[i]!.at >= start; i++) {
      const d = done[i]!,
        title = (stacked && d.title?.trim().toLowerCase()) || d.key,
        same = by.get(title)
      if (same) same.push(d)
      else by.set(title, [d])
    }
    // A time from before the calendar would never come to its end.
    if (i === from) i++
    const id = 'day:' + [year, part, ...(far ? [] : [day])].join('-')
    days.push({ id, at, far, count: i - from, stacks: [...by.values()] })
  }
  return days
}

/** The rows of all days, with what is closed and opened. */
export function dayRows(
  days: Day[],
  q: {
    closed: ReadonlySet<string>
    opened: ReadonlySet<string>
    current?: string
    searched: boolean
    /** There is nothing more to be read. */
    whole: boolean
    /** Something stands above the first day. */
    follows: boolean
  },
) {
  const rows: ListRow[] = []
  days.forEach((day, i) => {
    const { id, at, far, stacks } = day
    const open = q.searched || !q.closed.has(id)
    const holds = !open && stacks.some((all) => all.some((d) => d.key === q.current))
    const group: GroupKind = far ? 'month' : 'day'
    rows.push({
      ...{ key: 'group:' + id, kind: 'group', group, id, at, open, holds },
      ...{ first: !i && !q.follows, over: !i && q.follows },
      // The last day can have more that was not read yet.
      count: q.whole || i < days.length - 1 ? day.count : undefined,
    })
    if (!open) return
    for (const [head, ...others] of stacks) {
      const open =
        others.length > 0 &&
        (q.opened.has('same:' + head.key) || others.some((d) => d.key === q.current))
      rows.push({ key: head.key, kind: 'over', d: head, same: others.length, open, inner: false })
      if (open)
        for (const d of others)
          rows.push({ key: d.key, kind: 'over', d, same: 0, open: false, inner: true })
    }
  })
  return rows
}
