import type { MessageEnd, SessionMessage } from '@fledgent/contracts'
import { useSyncExternalStore } from 'react'
import { unseen } from '../../lib/sight'
import { letters } from '../../services/api'

const pace = 2500

/** The newest messages of one project, or of all. It asks only while somebody looks at them. */
class Messages {
  private known = { list: [] as SessionMessage[], more: false, loaded: false }
  private mark?: number
  private timer = 0
  private readonly watchers = new Set<() => void>()
  constructor(private readonly agent?: string) {}
  readonly now = () => this.known
  readonly watch = (tell: () => void) => {
    this.watchers.add(tell)
    if (this.watchers.size === 1) void this.look()
    return () => {
      this.watchers.delete(tell)
      if (!this.watchers.size) clearTimeout(this.timer)
    }
  }
  async look() {
    clearTimeout(this.timer)
    if (!this.watchers.size) return
    if (!unseen())
      try {
        const { mark, messages: list, more } = await letters.list({ agent: this.agent, seen: this.mark })
        this.mark = mark
        if (list) {
          this.known = { list, more: !!more, loaded: true }
          for (const tell of this.watchers) tell()
        }
      } catch {
        // The next look can have an answer again.
      }
    clearTimeout(this.timer)
    if (this.watchers.size) this.timer = window.setTimeout(() => void this.look(), pace)
  }
}
const all = new Map<string, Messages>()
function messagesOf(agent = '') {
  const known = all.get(agent) ?? new Messages(agent || undefined)
  all.set(agent, known)
  return known
}
/** Newest first. Those that wait are always among them. Without a project it has those of all. */
export function useMessages(agent?: string) {
  const { watch, now } = messagesOf(agent)
  return useSyncExternalStore(watch, now)
}
/** What the user decides shows at once. */
export async function decide<T>(what: Promise<T>) {
  try {
    return await what
  } finally {
    await Promise.all([...all.values()].map((x) => x.look()))
  }
}

export const waits = (m: SessionMessage) => m.state === 'waiting' || m.state === 'sending'
/** Nothing else waits for a decision of the user. Everything else goes on by itself, or is over. */
export const asks = (m: SessionMessage) => m.state === 'waiting' && m.why === 'limit'

/** A session that goes on has another terminal, and a new one gets its key only after a while. */
export function isSession(end: MessageEnd, of: { terminal?: string; client: string; key?: string }) {
  if (of.terminal && end.terminal === of.terminal) return true
  return !!of.key && end.key === of.key && end.client === of.client
}

/** What two sessions have written to each other, oldest first. */
export type Talk = {
  id: string
  /** The first one has begun. */
  ends: [MessageEnd, MessageEnd]
  list: SessionMessage[]
  last: number
  waiting: number
  asks: boolean
}
/** The conversation with the newest message comes first. */
export function talksOf(list: SessionMessage[]): Talk[] {
  const known = new Map<string, string>()
  for (const { from, to } of list)
    for (const { key, client, terminal } of [from, to])
      if (key)
        known.set(terminal, known.get(client + key) ?? terminal).set(client + key, known.get(terminal)!)
  const nameOf = ({ terminal }: MessageEnd) => known.get(terminal) ?? terminal
  const talks = new Map<string, Talk>()
  for (const m of [...list].sort((a, b) => a.at - b.at)) {
    const pair = [nameOf(m.from), nameOf(m.to)],
      id = [...pair].sort().join('-')
    const talk = talks.get(id) ?? {
      ...{ id, ends: [m.from, m.to] as Talk['ends'], list: [], last: 0, waiting: 0, asks: false },
    }
    // The newest one knows the title of a session and the terminal that it is in now.
    talk.ends = nameOf(talk.ends[0]) === pair[0] ? [m.from, m.to] : [m.to, m.from]
    talk.list.push(m)
    talk.last = m.at
    talk.waiting += Number(waits(m))
    talk.asks ||= asks(m)
    talks.set(id, talk)
  }
  return [...talks.values()].sort((a, b) => b.last - a.last)
}
