import type { Client, MessageEnd, MessageLook, MessageWhy, SessionMessage } from '@fledgent/contracts'
import { createTranslator, matchLocale } from '@fledgent/i18n'
import { teamOf } from '../features/team/store'
import { localizeSample } from './localize'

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
function withAgents(m: SessionMessage): SessionMessage {
  const [first, second] = teamOf(m.agent).members
  const who = (x: MessageEnd) => {
    const member = x === page ? first : x === docs ? second : undefined
    return member ? { ...x, member: member.name } : x
  }
  return { ...m, from: who(m.from), to: who(m.to) }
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
    const t = createTranslator(matchLocale([document.documentElement.lang]))
    return {
      mark: now,
      messages: localizeSample(all.filter((m) => !agent || m.agent === agent).map(withAgents), t),
    }
  },
  text: async (id: string) => all.find((m) => m.id === id)?.text ?? '',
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
