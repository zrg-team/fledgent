import type {
  Client,
  MessageAsk,
  MessageEnd,
  MessageLook,
  MessagePlace,
  MessageWhy,
  SessionMessage,
  StoredSession,
  ViewRow,
} from '@fledgent/contracts'
import { createTranslator, matchLocale } from '@fledgent/i18n'
import { teamOf } from '../features/team/store'
import { names } from '../lib/clients'
import { localizeSample } from './localize'
import { storedSession } from './storage'

const minute = 60000,
  born = Date.now()
const end = (client: Client, key: string, title: string, terminal = key): MessageEnd => ({
  ...{ client, key, title, terminal },
})
const list = end(
    'claude',
    '7c1f0f0e-31d4-4b0e-9a55-2f1f4dd8a001',
    '{{demo.liveList}}',
    '0000000000000001',
  ),
  status = end(
    ...(['claude', 'b2a8b1c4-90c7-4f7e-8d0c-51f7a9c3e002', '{{demo.liveMigration}}'] as const),
    '0000000000000002',
  ),
  page = end('codex', 'sample-page', '{{demo.messagePage}}'),
  docs = end('opencode', 'sample-docs', '{{demo.messageDocs}}')
let n = 0
function say(
  from: MessageEnd,
  to: MessageEnd,
  ago: number,
  text: string,
  why?: MessageWhy,
): SessionMessage {
  const at = born - ago * minute,
    state = why === 'ended' ? 'failed' : why ? 'waiting' : 'delivered'
  return {
    ...{ id: 'm-' + String(++n).padStart(10, '0'), agent: 'demo-0', at, changed: at, from, to },
    ...{ text: `{{demo.${text}}}`, state, ...(why && { why }) },
  }
}
let all = [
  say(list, page, 24, 'messageShow'),
  say(page, list, 21, 'messageShown'),
  say(list, page, 20, 'messageReason'),
  say(docs, list, 12, 'messageAsk'),
  say(list, docs, 11, 'messageAnswer'),
  say(list, docs, 5, 'messageLate', 'ended'),
  say(list, status, 2, 'messageName', 'question'),
].reverse()
/** As soon as there is a team, two of the sessions belong to its first agents. */
const memberOf = (x: MessageEnd) => teamOf('demo-0').members[[page.key, docs.key].indexOf(x.key)]
function withAgents(m: SessionMessage): SessionMessage {
  const who = (x: MessageEnd) => ({ ...x, member: memberOf(x)?.name })
  return { ...m, from: who(m.from), to: who(m.to) }
}
const inLanguage = () => createTranslator(matchLocale([document.documentElement.lang]))
const begun = all.toReversed()
const inTalk = (key: string) =>
  begun.filter((m) => m.from.key === key || (m.to.key === key && m.state === 'delivered'))
/** What the agents call the sessions. */
const shorts = new Map([
  [list, '7c1f'],
  [status, 'b2a8'],
  [page, '3f9a'],
  [docs, 'c41d'],
])
/** So long is a sample conversation at first, and what its session has sent and got comes after it. */
export const opening = 7
/** What a session has sent and got, as its client writes it down. */
export const messageRows = (key: string, from: number): ViewRow[][] =>
  inTalk(key).map((m, i) => {
    const own = { id: 'letter-' + m.id, at: m.at, place: from + i },
      to = `"${m.to.title}" (${names[m.to.client]})`
    if (m.from.key !== key)
      return [{ ...own, kind: 'message', message: m.id, from: m.from.title!, text: m.text }]
    return [
      {
        ...{ ...own, kind: 'step', act: 'run', detail: null, tool: 'Bash' },
        label: `freehand send ${shorts.get(m.to)} '${m.text}'`,
      },
      {
        ...{ ...own, kind: 'result', failed: m.state === 'failed', lines: 1 },
        text:
          m.state === 'delivered'
            ? `Delivered to ${to}.`
            : m.state === 'failed'
              ? `Not delivered to ${to}. That session has ended.`
              : `It waits for ${to}.`,
      },
    ]
  })
/** A session that only the messages of the sample know. */
export function messageSession(client: Client, key?: string): StoredSession | undefined {
  const end = [list, status, page, docs].find((x) => x.key === key)
  if (!end) return
  const member = memberOf(end)
  return localizeSample(
    storedSession(client, key!) ?? {
      ...{ id: client + '/' + key, client, key: key!, title: end.title!, prompt: null },
      ...{ dir: '~/Projects/atlas-demo', agent: 'demo-0', folder: null, branch: 'main' },
      ...{ started: born - 30 * minute, used: born - 5 * minute, bytes: 4e6, full: 4e6, agents: 0 },
      ...{ helper: false, packed: false, packs: false, member: member?.id, memberName: member?.name },
    },
    inLanguage(),
  )
}
let mark = 1
function change(next: SessionMessage[]) {
  all = next
  mark++
  return null
}
const arrives = (id: string) =>
  change(all.map((m) => (m.id === id ? { ...m, state: 'delivered', why: undefined } : m)))

export const sampleMessages = {
  async list({ agent, seen }: { agent?: string; seen?: number; before?: number }): Promise<MessageLook> {
    // Another team changes the names in them, too.
    const now = mark + teamOf('demo-0').revision
    if (seen === now) return { mark: now }
    return {
      mark: now,
      messages: localizeSample(
        all.filter((m) => !agent || m.agent === agent).map(withAgents),
        inLanguage(),
      ),
    }
  },
  text: async (id: string) => all.find((m) => m.id === id)?.text ?? '',
  async place(
    id: string,
    side: Extract<MessageAsk, { op: 'messagePlace' }>['side'],
  ): Promise<MessagePlace> {
    const m = all.find((m) => m.id === id)!,
      { client, key } = m[side],
      kind = side === 'from' ? 'step' : 'message',
      row = messageRows(key!, opening)
        .flat()
        .find((row) => row.id === 'letter-' + id && row.kind === kind)
    const hit = row && { id: row.id, place: row.place, at: row.at, kind, text: m.text, marks: [] }
    return { session: messageSession(client, key), hit } as MessagePlace
  },
  allow: async (id: string) => arrives(id),
  drop: async (id: string) => change(all.filter((m) => m.id !== id)),
  async again(id: string) {
    arrives(id)
    return { terminal: all.find((m) => m.id === id)!.to.terminal }
  },
  /** Nothing that waits goes in after it was turned off. */
  stop: (agent: string) =>
    change(
      all.map((m) =>
        m.agent === agent && m.state === 'waiting' ? { ...m, state: 'failed', why: 'off' } : m,
      ),
    ),
}
