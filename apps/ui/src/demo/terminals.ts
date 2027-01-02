import {
  clientFacts,
  hasWords,
  marksIn,
  wordsOf,
  type AgentTerminal,
  type Client,
  type ElsewhereSession,
  type Hit,
  type LiveSession,
  type Matches,
  type SearchPage,
  type TerminalAsk,
  type TerminalLook,
  type TerminalPage,
  type TerminalPart,
  type TerminalSize,
  type TerminalTask,
  type ViewRow,
} from '@fledgent/contracts'
import { AppError, createTranslator, matchLocale } from '@fledgent/i18n'
import { sampleGet } from './get'
import { sampleLive, stopSample } from './live'
import { localizeSample } from './localize'
import { messageRows, opening } from './messages'
import { sampleKinds, sampleShells } from './shells'
import { dropRun, dropRuns, listedRuns, pageOfRun, stopRun } from './runs'
import { sampleStorage, storedSession } from './storage'
import { teamOf } from '../features/team/store'

type Start = Omit<Extract<TerminalAsk, { op: 'terminalStart' }>, 'op'>
type Sample = AgentTerminal & {
  text: string
  size: TerminalSize
  /** When the last step was added. Absent when it only waits. */
  step?: number
  /** The session of the sample on the Running page. */
  live?: string
}

const minute = 60000
const born = Date.now()
const heads: Partial<Record<Client, string>> = {
  claude: '\x1b[1;33m*\x1b[0m \x1b[1mClaude Code\x1b[0m',
  codex: '\x1b[1;36m>_\x1b[0m \x1b[1mOpenAI Codex\x1b[0m',
  opencode: '\x1b[1;34m#\x1b[0m \x1b[1mOpenCode\x1b[0m',
}
const head = (client: Client) =>
  `\r\n ${heads[client] ?? clientFacts[client].name} \x1b[90m· {{demo.termSample}}\x1b[0m\r\n\r\n`
const asked = (text: string) => ` \x1b[1;32m❯\x1b[0m \x1b[1m${text}\x1b[0m\r\n\r\n`
const step = (tool: string, what: string, result: string) =>
  ` \x1b[32m●\x1b[0m \x1b[1m${tool}\x1b[0m \x1b[36m${what}\x1b[0m\r\n   \x1b[90m└ ${result}\x1b[0m\r\n\r\n`

/** What a session that works adds, one after the other. */
const steps = [
  step('Read', 'src/projects/ProjectList.tsx', '214 lines'),
  step('Search', 'useProjects', '6 files'),
  step('Edit', 'src/projects/ProjectList.tsx', '\x1b[32m+12\x1b[0m \x1b[31m-4\x1b[0m'),
  step('Bash', 'pnpm test projects', '18 passed'),
  step('Read', 'docs/API.md', '96 lines'),
]
const question =
  step('Read', 'db/migrations', '14 files') +
  ' {{demo.liveQuestion}}\r\n\r\n \x1b[1;32m❯ 1. {{demo.termYes}}\x1b[0m\r\n   2. {{demo.termNo}}\r\n'
const written = step('Edit', 'CHANGELOG.md', '\x1b[32m+23\x1b[0m') + ' {{demo.termDone}}\r\n\r\n'

/** What a session finds that improves its agent. */
const proposal =
  step('Bash', 'cat README.md package.json', '96 lines') +
  step('Bash', 'freehand instructions', '1 line') +
  step('Bash', 'freehand mcp search docs', '3 servers') +
  ' {{demo.termPlan}}\r\n\r\n'

const size = { cols: 100, rows: 30 }
let last = 0
const newId = () => (++last).toString(16).padStart(16, '0')
const sample = (
  agent: number,
  client: Client,
  live: string,
  title: string,
  text: string,
  ago: number,
  works = false,
): Sample => ({
  id: newId(),
  agent: 'demo-' + agent,
  client,
  since: born - ago * minute,
  title,
  resume: live,
  live,
  size,
  ...(works && { step: born }),
  text: head(client) + asked(title) + text,
})
const leadKey = '7c1f0f0e-31d4-4b0e-9a55-2f1f4dd8a001'
const list: Sample[] = [
  sample(0, 'claude', leadKey, '{{demo.liveList}}', steps[0] + steps[1], 46, true),
  sample(0, 'claude', 'b2a8b1c4-90c7-4f7e-8d0c-51f7a9c3e002', '{{demo.liveMigration}}', question, 25),
  sample(1, 'codex', '019b2f64-5a0e-7c11-8a3f-6c0d5e2b7f10', '{{demo.liveFilters}}', steps[2], 18, true),
  sample(2, 'opencode', 'ses_5d3e1b7f2a90c4', '{{demo.liveNotes}}', written, 71),
  // One of an earlier day. What its terminal showed is gone, and its conversation is not.
  {
    ...sample(1, 'claude', 'demo-ended', '{{demo.storedHeader}}', '', 26 * 60),
    ended: { at: born - 25 * 60 * minute, code: 0 },
    text: '',
  },
]
const find = (id: string) => {
  const x = list.find((x) => x.id === id)
  if (!x) throw Error('Sample terminal')
  return x
}
function lookOf(x: Sample, sessions: LiveSession[]): AgentTerminal['look'] {
  const s = sessions.find((s) => s.key === x.live)
  if (!s || x.ended) return
  const { state, since, name, title, prompt, doing, model, context, window, beat, tasks } = s
  const last = s.steps[0] ?? null
  const about = { state, since, name, title, prompt, doing, model, context, window, beat }
  const known = ['agent', 'command', 'monitor']
  return {
    ...{ ...about, last, asks: s.asks },
    ...(s.branch && s.tree && { tree: s.branch }),
    tasks: tasks.map(({ steps: _, output: __, tree, ...t }) => ({
      ...t,
      ...(tree && { tree }),
      reads: known.includes(t.kind),
    })),
    past: s.past.map(({ output: _, ...t }) => ({ ...t, reads: true })),
  }
}

type Bare = ViewRow extends infer R ? (R extends ViewRow ? Omit<R, 'place'> : never) : never
/** What a sub-agent of the sample says and does. A new row comes every few seconds. */
const talk: ((at: number, id: string) => Bare[])[] = [
  (at, id) => [{ id, at, kind: 'say', text: '{{demo.talkStart}}' }],
  (at, id) => [
    { id, at, kind: 'step', act: 'search', label: 'fetch(', detail: null, tool: 'Grep' },
    { id, at, kind: 'result', text: 'src/api/client.ts\nsrc/api/projects.ts', failed: false, lines: 2 },
  ],
  (at, id) => [
    { id, at, kind: 'step', act: 'read', label: 'src/api/projects.ts', detail: null, tool: 'Read' },
    {
      id,
      at,
      kind: 'result',
      text: 'export async function listProjects() {…}',
      failed: false,
      lines: 1,
    },
  ],
  (at, id) => [{ id, at, kind: 'say', text: '{{demo.talkFound}}' }],
  (at, id) => [
    { id, at, kind: 'step', act: 'edit', label: 'src/api/projects.ts', detail: null, tool: 'Edit' },
    {
      ...{ id, at, kind: 'result', text: '', failed: false, lines: 0 },
      patch: [
        [12, ' export async function listProjects(page = 1) {'],
        [13, "-  const reply = await fetch('/projects')"],
        [13, "+  const reply = await fetch('/projects?page=' + page)"],
        [14, "+  if (!reply.ok) throw new Error('Projects: ' + reply.status)"],
        [15, '   return reply.json()'],
      ],
    },
  ],
  (at, id) => [
    { id, at, kind: 'step', act: 'run', label: 'pnpm test projects', detail: null, tool: 'Bash' },
    { id, at, kind: 'result', text: tests, failed: false, lines: 7 },
  ],
]
const tests = ` RUN  v4.0.8 /web-dashboard

 ✓ src/projects/cache.test.ts (6 tests) 41ms
 ✓ src/projects/ProjectList.test.tsx (12 tests) 214ms

 Test Files  2 passed (2)
      Tests  18 passed (18)`
const pace = 4000
const rowsOf = (n: number): ViewRow[] =>
  (n
    ? talk[n <= talk.length ? n - 1 : 1 + ((n - 1 - talk.length) % (talk.length - 1))]!(born + (n - 7) * pace, 'row' + (n - 1))
    : [{ id: 'ask', at: born - 7 * pace, kind: 'ask' as const, text: '{{demo.talkAsk}}' }]
  ).map((r) => ({ ...r, place: n }))
/** The leading session of the sample has started over once, after its first search. */
const compactAt = 4
/** It is as long as this at the moment. */
const long = () => Math.min(61, opening + Math.floor((Date.now() - born) / pace))
/** Every session has its own conversation. It grows while the session works, or when somebody writes. */
const said = new Map<string, { rows: ViewRow[][]; next: number }>()
function talkOf(key: string, first?: string, state?: string, last?: string) {
  const all = said.get(key) ?? { rows: [], next: 0 }
  said.set(key, all)
  const grows = !state || state === 'working'
  const until = grows ? long() : opening
  while (all.next < until) {
    const place = all.rows.length
    const rows = rowsOf(all.next).map((r) => ({ ...r, place, id: r.id + '-' + place }))
    const line = rows[0]
    if (first && line?.kind === 'ask') line.text = first
    if (key === leadKey && all.next === 1 && line?.kind === 'say') line.text = '{{demo.talkLead}}'
    if (key === leadKey && all.next === compactAt)
      rows.unshift({
        id: 'compact',
        place,
        at: rows[0]!.at,
        kind: 'compact',
        summary: '{{demo.talkCompact}}',
      })
    all.rows.push(rows)
    if (++all.next === opening) all.rows.push(...messageRows(key, all.rows.length))
  }
  const place = all.rows.length
  if (last && place === opening + messageRows(key, opening).length)
    all.rows.push([{ id: 'last', place, at: Date.now(), kind: 'say', text: last }])
  return all
}
function sayIn(key: string, text: string) {
  const { rows } = talkOf(key),
    at = Date.now(),
    place = rows.length
  rows.push([{ id: 'you-' + place, place, at, kind: 'ask', text }])
  setTimeout(() => {
    const place = rows.length
    rows.push([{ id: 'it-' + place, place, at: Date.now(), kind: 'say', text: '{{demo.termReply}}' }])
  }, 1600)
}
function sampleTalk(from: number, key = '', first?: string, state?: string, last?: string): TerminalPage {
  const { rows } = talkOf(key, first, state, last)
  return { from, to: rows.length, more: false, start: from, end: rows.length, rows: rows.slice(from).flat() }
}
/** The words of the user are in their language, so the sample has to be, too. */
const inLanguage = () => createTranslator(matchLocale([document.documentElement.lang]))
const allRows = () => Array.from({ length: long() }, (_, n) => rowsOf(n)).flat()
type Find = Omit<Extract<TerminalAsk, { op: 'terminalFind' }>, 'op'>
function sampleFind(text: string, tools = false, rows = allRows(), role?: Find['role']): Matches {
  const words = wordsOf(text)
  const hits = localizeSample(rows, inLanguage()).flatMap((r): Hit[] => {
    if (r.kind === 'compact' || ((!tools || role) && r.kind !== 'ask' && r.kind !== 'say')) return []
    if (role && role !== 'messages' && r.kind !== role) return []
    if (role && r.kind === 'say' && r.complete === false) return []
    const { id, place, at, kind } = r
    const said = r.kind === 'step' ? r.label : r.text
    if (!hasWords(said, words)) return []
    const snippet = kind === 'ask' || kind === 'say' ? said.replace(/\*\*|`/g, '') : said
    return [{ id, place, at, kind, text: snippet, marks: marksIn(snippet, words) }]
  })
  return { hits: hits.reverse().slice(0, 500), count: hits.length }
}
const lines = [
  '\x1b[32mGET\x1b[0m /projects \x1b[90m200 in 14ms\x1b[0m',
  '\x1b[32mGET\x1b[0m /projects?page=2 \x1b[90m200 in 9ms\x1b[0m',
  '\x1b[36mpage reload\x1b[0m src/projects/cache.ts',
  '\x1b[33mPOST\x1b[0m /projects/7/archive \x1b[90m204 in 21ms\x1b[0m',
]
function sampleOutput(from: number): TerminalPage {
  const count = 12 + Math.floor((Date.now() - born) / 1500)
  const all = Array.from({ length: count }, (_, i) => lines[(i * 7) % lines.length] + '\n').join('')
  const to = all.length
  return { from, to, more: false, start: from, end: to, text: all.slice(from), rows: [] }
}

/** What a session of another window runs. */
const task = (id: string, kind: TerminalTask['kind'], ago: number, about: Partial<TerminalTask>) => ({
  ...{ id, kind, title: '', since: born - ago * minute, parent: null, detail: null, until: null },
  ...{ model: null, context: 0, doing: null, beat: [], phases: [], done: 0, of: 0, load: null },
  ...{ line: null, port: null, reads: kind !== 'server', ...about },
})
const runs = (state: TerminalLook['state'], ago: number, tasks: TerminalTask[]): TerminalLook => ({
  ...{ state, since: born - ago * minute, name: null, title: null, prompt: null, doing: null },
  ...{ model: null, context: 0, window: null, beat: [], last: null, tasks, past: [] },
})
let outside: ElsewhereSession[] = [
  {
    ...{ client: 'codex', key: '019b2f64-5a0e-7c11-8a3f-6c0d5e2b7f10', name: null, title: '{{demo.liveFilters}}', prompt: null },
    ...{ state: 'working', since: born - 3 * minute, started: born - 18 * minute },
    ...{ dir: '~/Projects/web-dashboard', agent: 'demo-0', host: 'terminal', app: 'windowsterminal' },
    look: runs('working', 3, [
      task('out-dev', 'command', 74, {
        ...{ title: '{{demo.liveServer}}', detail: 'pnpm dev' },
        line: 'GET /projects 200 in 14ms',
      }),
      task('out-docs', 'server', 80, { title: 'context7' }),
    ]),
  },
  {
    ...{ client: 'codex', key: 'demo-out-2', name: null, title: '{{demo.storedTests}}', prompt: null },
    ...{ state: 'working', since: born - 2 * minute, started: born - 34 * minute },
    ...{ dir: '~/Projects/marketing-site', host: 'terminal', app: 'windowsterminal' },
    look: runs('working', 2, [
      task('out-agent', 'agent', 1, {
        title: '{{demo.liveCallers}}',
        doing: { act: 'read', label: 'src/api/projects.ts', at: born, took: null, failed: false },
      }),
    ]),
  },
  {
    ...{ client: 'opencode', key: 'ses_5d3e1b7f2a90c4', name: null, title: '{{demo.liveNotes}}', prompt: null },
    ...{ state: 'idle', since: born - 34 * minute, started: born - 71 * minute },
    ...{ dir: '~/Projects/web-dashboard', agent: 'demo-0', host: 'app', app: 'code' },
  },
]
const isOutside = (x: { client: Client; key: string }) => (s: ElsewhereSession) =>
  s.client === x.client && s.key === x.key

/** A project was deleted, and its sessions with it. */
export function dropSample(agent: string) {
  dropRuns(agent)
  sampleShells.drop(agent)
  for (const x of list.filter((x) => x.agent === agent)) list.splice(list.indexOf(x), 1)
}
/** The terminals of the sample. Nothing runs in them, but they can be used like real ones. */
export const sampleTerminals = {
  async list(): Promise<AgentTerminal[]> {
    const { sessions } = sampleLive()
    // Installing a client and signing in belong to no project.
    const own = list.filter((x) => x.agent).map((x) => {
      const { text: _, size: __, step: ___, live: ____, ...about } = x
      return { ...about, look: lookOf(x, sessions) }
    })
    return [...own, ...listedRuns()]
  },
  shells: sampleShells.list,
  shellKinds: async () => sampleKinds,
  startShell: sampleShells.start,
  async read(id: string, from: number): Promise<TerminalPart> {
    if (sampleShells.has(id)) return sampleShells.read(id, from)
    for (;;) {
      const x = find(id)
      if (x.step && !x.ended && Date.now() - x.step > 6000) {
        x.step = Date.now()
        x.text += steps[Math.floor(x.step / 6000) % steps.length]
      }
      if (x.text.length > from || x.ended)
        return {
          text: x.text.slice(from),
          from,
          to: x.text.length,
          size: x.size,
          more: false,
          ended: !!x.ended,
        }
      await new Promise((resolve) => setTimeout(resolve, 150))
    }
  },
  async write(id: string, text: string) {
    if (sampleShells.has(id)) return sampleShells.write(id, text)
    const x = find(id)
    const plain = text.replace(/\x1b\[20[01]~/g, '')
    if (x.live && plain.trim()) sayIn(x.live, plain.trim())
    x.text += text.replaceAll('\r', '\r\n\r\n {{demo.termReply}}\r\n\r\n').replaceAll('\x7f', '\b \b')
    return null
  },
  async resize(id: string, next: TerminalSize) {
    if (sampleShells.has(id)) return sampleShells.resize(id, next)
    find(id).size = next
    return null
  },
  async stop(id: string) {
    if (stopRun(id)) return null
    const x = find(id)
    x.ended = { at: Date.now(), code: 1, stopped: true }
    if (x.live) stopSample(x.live)
    return null
  },
  async start({ agent, client, resume, size: room, files, optimize, ...first }: Start) {
    const id = newId(),
      task = first.task ?? files?.map((f) => f.name).join(', ')
    const old = resume ? list.find((x) => x.agent === agent && x.client === client && x.resume === resume) : undefined
    const member = first.member ?? old?.member
    const memberName = member && (old?.memberName ?? teamOf(agent).members.find((m) => m.id === member)?.name)
    const text =
      old?.text ??
      head(client) + (task ? asked(task) + (optimize ? proposal : steps[0]) : ` \x1b[1;32m❯\x1b[0m `)
    const title = old?.title ?? task?.split('\n')[0]
    list.push({
      ...{ id, agent, client, title, text },
      ...(member && { member, memberName }),
      ...((optimize ?? old?.optimize) && { optimize: true as const }),
      since: Date.now(),
      resume: 'sample-' + id,
      size: room ?? size,
    })
    return id
  },
  async get({ client, service, size: room }: Omit<Extract<TerminalAsk, { op: 'terminalGet' }>, 'op'>) {
    const x: Sample = { id: newId(), agent: '', client, since: Date.now(), size: room ?? size, text: '' }
    const { lines, end } = sampleGet(client, service)
    list.push(x)
    void (async () => {
      for (const [wait, text] of lines) {
        await new Promise((resolve) => setTimeout(resolve, wait))
        x.text += text
      }
      if (!list.includes(x)) return
      end()
      x.ended = { at: Date.now(), code: 0 }
    })()
    return x.id
  },
  async view({ key, task, from }: Omit<Extract<TerminalAsk, { op: 'terminalView' }>, 'op'>) {
    const run = pageOfRun(key, task, from)
    if (run) return run
    const live = sampleLive().sessions.find((s) => s.key === key),
      other = outside.find((s) => s.key === key)?.look
    const tasks = [...(live?.tasks ?? []), ...(live?.past ?? []), ...(other?.tasks ?? [])]
    const kind = tasks.find((t) => t.id === task)?.kind
    if (task && !kind) throw new AppError('viewGone')
    if (task) return kind === 'agent' ? sampleTalk(from, key + task) : sampleOutput(from)
    const last = live?.state === 'waiting' ? live.doing?.label : undefined
    return sampleTalk(from, key, live?.title ?? undefined, live?.state, last)
  },
  async compacts(sessions: Extract<TerminalAsk, { op: 'terminalCompacts' }>['sessions']) {
    return sessions.map(({ key, from }) => {
      const { rows } = key === leadKey ? talkOf(key) : (said.get(key) ?? { rows: [] })
      const row = rows.slice(from).flat().findLast((r) => r.kind === 'compact' && r.summary)
      return {
        to: rows.length,
        row: row?.kind === 'compact' ? localizeSample(row, inLanguage()) : undefined,
      }
    })
  },
  async find({ client, key, task, text, tools, role }: Find) {
    // A hit must have the same ID and position as the message that opens in the reader.
    const page = await sampleTerminals.view({ client, key, task, from: 0 })
    return sampleFind(text, tools, page.rows, role)
  },
  async search({ text, from, ...which }: Omit<Extract<TerminalAsk, { op: 'terminalSearch' }>, 'op'>) {
    const page = await sampleStorage.sessions({ ...which, own: true, sort: 'new', from, count: 100 })
    const all = localizeSample(page.list, inLanguage()),
      words = wordsOf(text)
    // The sessions of the sample say the same, so only some of them count.
    const list = all.flatMap((s, i) => {
      const { hits, count } = i % 5 ? { hits: [], count: 0 } : sampleFind(text)
      if (!count && !hasWords(`${s.title}`, words)) return []
      return [{ ...s, hits: hits.slice(0, 3), count }]
    })
    const looked = from + all.length
    const next = all.length && looked < page.total ? looked : null
    return { list, looked, total: page.total, next } satisfies SearchPage
  },
  outside: async () => structuredClone(outside),
  async move({ client, key, busy }: Omit<Extract<TerminalAsk, { op: 'terminalMove' }>, 'op'>) {
    const x = outside.find(isOutside({ client, key }))
    if (x?.state === 'working' && busy === 'wait') {
      x.waits = true
      return null
    }
    await new Promise((resolve) => setTimeout(resolve, 700))
    const old = storedSession(client, key),
      title = x?.title ?? old?.title ?? ''
    const id = newId()
    // An editor keeps its session, so a copy goes on.
    if (x?.host === 'app') {
      if (x.copy) return x.copy
      x.copy = id
    } else outside = outside.filter((s) => s !== x)
    list.push({
      ...{ id, client, title, size, ...(x?.host === 'app' ? { copyOf: key } : { resume: key }) },
      agent: x?.agent ?? old?.agent ?? 'demo-0',
      since: Date.now(),
      text: head(client) + asked(title) + steps[0],
    })
    return id
  },
  async stay(client: Client, key: string) {
    const x = outside.find(isOutside({ client, key }))
    if (x) delete x.waits
    return null
  },
  async close(id: string) {
    if (sampleShells.has(id)) return sampleShells.close(id)
    if (dropRun(id)) return null
    for (const x of outside) if (x.copy === id) delete x.copy
    list.splice(list.indexOf(find(id)), 1)
    return null
  },
}
