import type {
  Client,
  Live,
  LiveAsks,
  LiveBuild,
  LiveBuilds,
  LiveContainer,
  LiveContainers,
  LiveDone,
  LiveJob,
  LiveJobs,
  LiveOf,
  LiveProcess,
  LiveService,
  LiveSession,
  LiveStep,
  LiveTask,
  LiveUsual,
  LiveWork,
  LiveWorks,
  PastTask,
} from '@fledgent/contracts'
import { createTranslator, matchLocale } from '@fledgent/i18n'
import { filesOf, readChange } from './changes'
import { sampleCommit, sampleDiff, sampleSource } from './source'
import { localizeSample } from './localize'
import { samplePreview } from './preview'
import { openRuns } from './runs'

const minute = 60000
const born = Date.now()

type Scene = [act: LiveStep['act'], label: string, seconds: number]
/** Plays a list of steps in a loop, so that the sample moves the way real sessions do. */
function play(scenes: Scene[], now: number, offset = 0) {
  const pause = 1.6
  const whole = scenes.reduce((n, [, , s]) => n + s + pause, 0)
  const past = (now - born) / 1000 + whole * 2 + offset
  const steps: LiveStep[] = []
  let doing: LiveStep | null = null
  let at = Math.floor(past / whole) * whole
  for (const round of [at - whole, at]) {
    at = round
    for (const [act, label, s] of scenes) {
      if (at > past) break
      const step = { act, label, at: now - (past - at) * 1000, failed: false }
      if (at + s > past) doing = { ...step, took: null }
      else steps.unshift({ ...step, took: s * 1000 })
      at += s + pause
    }
  }
  const slot = Math.floor(now / 20000)
  const beat = Array.from({ length: 30 }, (_, i) => {
    const n = Math.abs(Math.sin((slot - 29 + i + offset) * 12.9898) * 43758.5453) % 1
    return n > 0.22 ? Math.round(n * n * 24) : 0
  })
  return { doing, steps: steps.slice(0, 8), beat }
}
const task = (id: string, kind: LiveTask['kind'], title: string, since: number): LiveTask => ({
  id,
  kind,
  title,
  since,
  parent: null,
  detail: null,
  until: null,
  model: null,
  context: 0,
  tree: null,
  doing: null,
  steps: [],
  beat: [],
  phases: [],
  done: 0,
  of: 0,
  load: null,
  output: null,
  line: null,
  port: null,
})
const rested: LiveWork = {
  ...{ turns: 1, thinking: 0, thought: 0, active: 0, fresh: 0, written: 0, read: 0, out: 0 },
  ...{ helped: 0, helpers: 0, failed: 0, usd: 0 },
}
/** A session, together with what its log says. The app asks for that by itself. */
type Whole = LiveSession & Pick<LiveDone, 'work' | 'files' | 'signs'>
const session = (id: string, client: Client, title: string): Whole => ({
  id,
  client,
  title,
  key: id,
  pid: null,
  terminal: null,
  name: null,
  prompt: null,
  state: 'idle',
  since: born,
  started: born,
  model: null,
  effort: null,
  context: 0,
  window: null,
  branch: 'main',
  folder: null,
  tree: null,
  doing: null,
  steps: [],
  beat: [],
  load: { cpu: 0, memory: 0, count: 1, threads: 0 },
  processes: [],
  closes: true,
  files: [],
  work: rested,
  signs: [],
  tasks: [],
  past: [],
})
const ended = (
  id: string,
  kind: PastTask['kind'],
  title: string,
  ago: number,
  took: number,
): PastTask => ({
  ...{ id, kind, title, parent: null, detail: null, output: null },
  ...{ since: born - ago * minute, ended: born - (ago - took) * minute, failed: false },
})
const load = (cpu: number, megabytes: number, threads: number, count = 1) => ({
  ...{ cpu, memory: megabytes * 1e6, count, threads },
})

const main: Scene[] = [
  ['read', 'src/projects/ProjectList.tsx', 3],
  ['search', 'useProjects', 2],
  ['edit', 'src/projects/ProjectList.tsx', 5],
  ['run', '{{demo.liveTests}}', 9],
  ['edit', 'src/projects/cache.ts', 4],
  ['read', 'docs/API.md', 3],
]
const looker: Scene[] = [
  ['search', 'fetch(', 3],
  ['read', 'src/api/projects.ts', 4],
  ['read', 'src/api/client.ts', 5],
]
const checker: Scene[] = [
  ['run', 'pnpm lint', 6],
  ['read', 'src/projects/cache.test.ts', 4],
  ['run', 'pnpm test cache', 11],
]
const filters: Scene[] = [
  ['run', 'pnpm test search', 16],
  ['read', 'src/search/state.ts', 4],
  ['edit', 'src/search/Filters.tsx', 7],
]
const output = [
  'GET /projects 200 in 14ms',
  'GET /projects?page=2 200 in 9ms',
  'page reload src/projects/cache.ts',
]

/** One program: its number, the one that started it, its name, its threads, its share and its megabytes. */
type Row = [
  pid: number,
  parent: number | null,
  command: string,
  threads: number,
  cpu: number,
  mb: number,
]
const stopped = new Set<string>()
/** Programs are never quite still. The numbers are rounded before they are added up. */
function programs(now: number, task: string | null, rows: Row[]): LiveProcess[] {
  if (task && stopped.has(task)) return []
  const slot = Math.floor(now / 3000)
  return rows.map(([pid, parent, command, threads, cpu, mb]) => {
    const n = Math.abs(Math.sin(pid * 7.13 + slot * 1.7))
    return {
      ...{ pid, parent, command, task, threads, name: command.split(' ')[0]! },
      cpu: Math.round(cpu * (0.6 + 0.8 * n) * 10) / 10,
      memory: Math.round(mb * (0.985 + 0.03 * n)) * 1e6,
    }
  })
}
const sum = (list: LiveProcess[]) => ({
  cpu: list.reduce((n, p) => n + p.cpu, 0),
  memory: list.reduce((n, p) => n + p.memory, 0),
  count: list.length,
  threads: list.reduce((n, p) => n + p.threads, 0),
})
/** The loads come from the programs themselves, so that every sum is right. */
function whole(s: Whole): Whole {
  const tasks = s.tasks
    .filter((x) => !stopped.has(x.id) && !(x.parent && stopped.has(x.parent)))
    .map((x) => {
      const own = s.processes.filter((p) => p.task === x.id)
      return own.length ? { ...x, load: sum(own) } : x
    })
  return { ...s, tasks, load: sum(s.processes) }
}

/** The scores of 38 real sessions of one project. */
const scores = [
  91, 83, 80, 80, 71, 70, 67, 66, 63, 58, 57, 55, 52, 52, 52, 47, 47, 46, 45, 42, 41, 40, 39, 36, 34, 31,
  30, 27, 27, 19, 19, 18, 18, 15, 13, 10, 10, 10,
]
/** A session whose figures are all `n` times as large as in the one in the middle. */
const past = (n: number, i: number): LiveUsual['sessions'][number] => ({
  ...{ client: 'claude', key: 'sample-past-' + i, changed: Math.round(6 * n) },
  work: {
    ...{ turns: Math.max(1, Math.round(4 * n)), thinking: Math.round(110 * n), thought: null },
    ...{
      active: 60 * minute * n,
      fresh: 24000 * n,
      written: 556000 * n,
      read: 2e7 * n,
      out: 185000 * n,
    },
    ...{ helped: 0, helpers: Math.round(2 * n), failed: Math.round(5 * n), usd: null },
  },
})
const usual: LiveUsual = { sessions: scores.map((score, i) => past((1.3 * score) / (100 - score), i)) }

/** What the sample asks, one after the other. An answer leads to the next, after some work. */
const questions: [LiveStep['act'], string, LiveAsks][] = [
  [
    'ask',
    '{{demo.liveQuestion}}',
    {
      ...{ id: 'sample-question', kind: 'question', title: null, about: null, text: null },
      questions: [
        {
          ...{ header: null, text: '{{demo.liveQuestion}}', many: false, own: true },
          options: [
            { label: '{{demo.liveQuestionNow}}', about: '{{demo.liveQuestionNowWhy}}' },
            { label: '{{demo.liveQuestionAsk}}', about: '{{demo.liveQuestionAskWhy}}' },
          ],
        },
        {
          ...{ header: null, text: '{{demo.liveColumns}}', many: true, own: true },
          options: ['Status', 'Owner', 'Date'].map((x) => ({
            label: `{{demo.liveColumn${x}}}`,
            about: null,
          })),
        },
      ],
    },
  ],
  [
    'run',
    'pnpm db:migrate --env local',
    {
      ...{ id: 'sample-approval', kind: 'approval', title: null },
      about: '{{demo.liveRunMigration}}',
      text: 'pnpm db:migrate --env local',
      questions: [
        {
          ...{ header: null, text: '{{demo.liveRunAsk}}', many: false, own: true },
          options: ['Yes', 'Always', 'No'].map((x) => ({ label: `{{demo.liveRun${x}}}`, about: null })),
        },
      ],
    },
  ],
]
/** When each of them was answered. */
const answers: number[] = []
function asking(now: number): Partial<LiveSession> {
  const last = answers.at(-1)
  const next = questions[answers.length]
  const played = play(main, now, 11)
  if (!next || (last && now - last < 5000)) return { ...played, state: 'working', since: last }
  const [act, label, asks] = next
  const at = last ? last + 5000 : born - 2 * minute
  return {
    ...{ state: 'waiting', since: at, asks, doing: { act, label, at, took: null, failed: false } },
    beat: played.beat.map((n, i) => (i > 23 ? 0 : n)),
  }
}

const ids = {
  lead: '7c1f0f0e-31d4-4b0e-9a55-2f1f4dd8a001',
  filters: '019b2f64-5a0e-7c11-8a3f-6c0d5e2b7f10',
  status: 'b2a8b1c4-90c7-4f7e-8d0c-51f7a9c3e002',
  notes: 'ses_5d3e1b7f2a90c4',
}
/** The files of a session of the sample, by its ID. */
const setOf = (id: string) => Object.entries(ids).find(([, x]) => x === id)?.[0] ?? ''

/** The sessions of a busy folder. Time drives everything, so each look shows the next moment. */
function sessionsAt(now: number): Whole[] {
  const slow = Math.floor((now - born) / 9000),
    run = (now - born) / 1000
  const lead = play(main, now),
    looks = play(filters, now, 5)
  const testing = looks.doing?.act === 'run'
  const all: Whole[] = [
    {
      ...session(ids.lead, 'claude', '{{demo.liveList}}'),
      ...lead,
      pid: 20416,
      terminal: '0000000000000001',
      name: 'dashboard-1',
      state: 'working',
      since: born - 12 * minute,
      started: born - 96 * minute,
      model: 'claude-opus-5-6',
      effort: 'high',
      context: 96400 + run * 40,
      window: 200000,
      files: filesOf('lead', { 'src/api/projects.ts': ids.status }),
      signs: [{ kind: 'clash', what: 'src/api/projects.ts', other: ids.status }],
      work: {
        ...{ turns: 9, thinking: 214, thought: 128400, active: 81 * minute + (now - born) },
        ...{ fresh: 61200, written: 1284000, read: 48600000, out: 412000 + run * 60 },
        ...{ helped: 386000, helpers: 5, failed: 4, usd: 46.2 },
      },
      processes: [
        ...programs(now, null, [[20416, null, 'claude', 38, 0.9, 214]]),
        ...programs(now, 'b1', [
          [21010, 20416, 'pnpm dev --port 5173', 11, 0, 42],
          [21044, 21010, 'node vite --port 5173', 23, 1.1, 214],
          [21102, 21044, 'esbuild --service', 14, 0.2, 38],
        ]),
        ...programs(now, 'b2', [
          [22310, 20416, 'pnpm vitest --watch', 11, 0, 40],
          [22344, 22310, 'node vitest --watch', 19, 1.6, 168],
          [22380, 22344, 'node vitest/worker 1', 13, 0.9, 96],
          [22384, 22344, 'node vitest/worker 2', 13, 0.9, 92],
        ]),
        ...programs(now, 'm1', [
          [20560, 20416, 'node @playwright/mcp', 12, 0, 72],
          [23120, 20560, 'chrome --headless', 41, 0.5, 196],
          [23144, 23120, 'chrome --type=renderer', 18, 0.3, 88],
        ]),
        ...programs(now, 'm2', [[20562, 20416, 'node @upstash/context7-mcp', 11, 0, 46]]),
        ...programs(now, 'm3', [[20564, 20416, 'node postgres-mcp', 11, 0, 44]]),
      ],
      tasks: [
        {
          ...task('wf1', 'workflow', '{{demo.liveReview}}', born - 4 * minute),
          phases: [
            { title: '{{demo.livePhaseFind}}', state: 'done' },
            { title: '{{demo.livePhaseFix}}', state: 'now' },
            { title: '{{demo.livePhaseCheck}}', state: 'next' },
          ],
          done: 5 + (slow % 4),
          of: 10,
        },
        {
          ...task('a1', 'agent', '{{demo.liveCallers}}', born - 2 * minute),
          ...play(looker, now, 3),
          parent: 'wf1',
          model: 'claude-sonnet-5-6',
          context: 31200,
        },
        {
          ...task('a2', 'agent', '{{demo.liveCache}}', born - minute),
          ...play(checker, now, 7),
          parent: 'wf1',
          model: 'claude-sonnet-5-6',
          context: 18900,
        },
        {
          ...task('b1', 'command', '{{demo.liveServer}}', born - 31 * minute),
          detail: 'pnpm dev --port 5173',
          line: output[slow % output.length]!,
          port: 5173,
        },
        {
          ...task('b2', 'command', '{{demo.liveWatch}}', born - 22 * minute),
          detail: 'pnpm vitest --watch',
          line: watched[slow % watched.length]!,
        },
        { ...task('t1', 'timer', '{{demo.liveTimer}}', born - minute), detail: '8,23,38,53 * * * *' },
        ...servers(
          ['m1', 'playwright', 'npx @playwright/mcp'],
          ['m2', 'context7', 'npx @upstash/context7-mcp'],
          ['m3', 'postgres', 'npx postgres-mcp'],
        ),
      ],
      past: [
        {
          ...ended('p1', 'command', '{{demo.livePastBuild}}', 14, 1),
          detail: 'pnpm build',
          failed: true,
        },
        ended('p2', 'agent', '{{demo.livePastSearch}}', 26, 5),
        ended('p3', 'agent', '{{demo.livePastDocs}}', 38, 3),
      ],
    },
    {
      ...session(ids.filters, 'codex', '{{demo.liveFilters}}'),
      ...looks,
      pid: 18872,
      host: 'terminal',
      app: 'windowsterminal',
      state: 'working',
      since: born - 13 * minute,
      started: born - 38 * minute,
      model: 'gpt-5.5-codex',
      context: 58200,
      window: 272000,
      branch: 'feature/filters',
      tree: 'filters',
      files: filesOf('filters'),
      signs: [{ kind: 'loop', what: 'pnpm test search', count: 5 }],
      work: {
        // Not every client writes down its thinking.
        ...{ turns: 3, thinking: null, thought: null, active: 34 * minute + (now - born) },
        ...{ fresh: 214000, written: 0, read: 6900000, out: 96000 + run * 30 },
        ...{ helped: 0, helpers: 0, failed: 9, usd: 6.9 },
      },
      processes: [
        ...programs(now, null, [[18872, null, 'codex', 24, 0.4, 86]]),
        ...(testing
          ? programs(now, 'now', [
              [24100, 18872, 'pnpm test search', 11, 0.1, 41],
              [24132, 24100, 'node vitest run search', 19, 2.4, 158],
            ])
          : []),
      ],
    },
    {
      ...session(ids.status, 'claude', '{{demo.liveMigration}}'),
      folder: 'src/api',
      pid: 22908,
      terminal: '0000000000000002',
      name: 'dashboard-2',
      since: born - 2 * minute,
      started: born - 25 * minute,
      model: 'claude-sonnet-5-6',
      context: 41700,
      window: 200000,
      ...asking(now),
      files: filesOf('status', { 'src/api/projects.ts': ids.lead }),
      signs: [{ kind: 'clash', what: 'src/api/projects.ts', other: ids.lead }],
      work: {
        ...{ turns: 2, thinking: 31, thought: 14200, active: 17 * minute },
        ...{ fresh: 18400, written: 164000, read: 2100000, out: 38000 },
        ...{ helped: 0, helpers: 0, failed: 1, usd: 2.1 },
      },
      processes: [
        ...programs(now, null, [[22908, null, 'claude', 36, 0.1, 198]]),
        ...programs(now, 'm4', [[22950, 22908, 'node postgres-mcp', 11, 0, 45]]),
      ],
      tasks: servers(['m4', 'postgres', 'npx postgres-mcp']),
    },
    {
      ...session(ids.notes, 'opencode', '{{demo.liveNotes}}'),
      pid: 9120,
      host: 'app',
      app: 'code',
      since: born - 34 * minute,
      started: born - 71 * minute,
      model: 'glm-5.1',
      context: 22100,
      steps: [{ act: 'edit', label: 'CHANGELOG.md', at: born - 35 * minute, took: 4000, failed: false }],
      files: filesOf('notes'),
      work: {
        ...{ turns: 2, thinking: 12, thought: 5100, active: 8 * minute },
        ...{ fresh: 41000, written: 0, read: 390000, out: 11200 },
        ...{ helped: 0, helpers: 0, failed: 0, usd: null },
      },
      processes: [
        ...programs(now, null, [[9120, null, 'opencode', 21, 0, 142]]),
        ...programs(now, 'pid-9320', [[9320, null, 'python -m http.server 8080', 3, 0, 22]]),
      ],
      tasks: [
        {
          ...task('pid-9320', 'program', 'python -m http.server 8080', born - 41 * minute),
          port: 8080,
        },
      ],
    },
  ]
  return all.filter((s) => !stopped.has(s.id)).map(whole)
}

const outside: [pid: number, label: string, about: Partial<Live['programs'][number]>, ago: number][] = [
  [15240, 'node scripts/seed.js --watch', { left: true, load: load(0.3, 96, 12) }, 190],
  [11804, 'docker compose up postgres', { load: load(0.6, 74, 31, 2) }, 260],
  [7340, 'typescript-language-server --stdio', { editor: true, load: load(0.4, 310, 14) }, 270],
  [7368, 'eslintServer.js --stdio', { editor: true, load: load(0.1, 188, 12) }, 270],
]
/** The other projects have one session each, which the app has started. */
const single: Record<string, [client: Client, terminal: string]> = {
  'demo-1': ['codex', '0000000000000003'],
  'demo-2': ['opencode', '0000000000000004'],
}
export function sampleLive(agent?: string): Live {
  const live = busy(agent)
  if (!agent || agent === 'demo-0') return live
  const [client, terminal] = single[agent] ?? []
  const sessions = live.sessions.filter((s) => s.client === client)
  return {
    ...{ ...live, trees: [], programs: [], services: [] },
    sessions: sessions.map((s) => ({
      ...s,
      tree: null,
      branch: live.branch,
      terminal: terminal!,
      app: null,
    })),
  }
}
/** What the sessions and programs of the sample are connected to. */
function servicesAt(now: number): LiveService[] {
  const at = (ago = 0) => ({ at: now - ago * 1000, open: !ago, task: null, program: null, label: '' })
  return [
    {
      ...{ id: 'localhost:9222', name: 'Chrome', program: 'chrome', host: null, port: 9222 },
      by: [{ ...at(), session: ids.lead, task: 'm1', label: 'node @playwright/mcp' }],
    },
    {
      ...{ id: 'localhost:11434', name: 'Ollama', program: 'ollama', host: null, port: 11434 },
      by: [{ ...at(95), session: null, program: 15240, label: 'node scripts/seed.js --watch' }],
    },
  ]
}
function busy(agent?: string): Live {
  const now = Date.now()
  return {
    ...{ at: now, branch: 'main', unread: [], room: 32e9 },
    services: servicesAt(now),
    trees: [
      {
        id: 'filters',
        path: '~/Projects/web-dashboard/.worktrees/filters',
        branch: 'feature/filters',
      },
    ],
    runs: openRuns().filter((run) => run.agent === agent),
    sessions: sessionsAt(now).map(({ work: _, files: __, signs: ___, ...s }) => s),
    programs: outside
      .filter(([pid]) => !stopped.has('' + pid))
      .map(([pid, label, about, ago]) => ({
        ...{ pid, label, editor: false, left: false, port: null, load: load(0, 0, 0) },
        ...{ since: born - ago * minute, ...about },
      })),
  }
}
/** Things in the sample can be stopped too. Everything that belongs to it goes with it. */
export function stopSample(id: string) {
  stopped.add(id)
}
async function stop(id: string) {
  stopSample(id)
  return null
}
type Box = Pick<LiveContainer, 'name' | 'image'> & Partial<LiveContainer>
const boxes: [ago: number, about: Box, load?: LiveContainer['load']][] = [
  [
    262,
    {
      name: 'dashboard-web-1',
      service: 'web',
      image: 'dashboard-web',
      ports: [{ port: 8090, inside: 80, page: true }],
    },
    load(0.4, 88, 9, 1),
  ],
  [
    263,
    {
      ...{ name: 'dashboard-db-1', service: 'db', image: 'postgres:17', health: 'healthy' },
      ports: [{ port: 5432, inside: 5432, page: false }],
    },
    load(0.6, 142, 14, 1),
  ],
  [
    264,
    {
      name: 'dashboard-migrate-1',
      service: 'migrate',
      image: 'dashboard-web',
      state: 'exited',
      code: 1,
      failed: true,
    },
  ],
  [2900, { name: 'dashboard-mail-1', service: 'mail', image: 'mailpit', state: 'exited', code: 0 }],
  [
    47,
    {
      ...{ name: 'cache-test', image: 'redis:8', temporary: true, stack: null },
      ports: [{ port: 6390, inside: 6379, page: false }],
      why: { kind: 'session', client: 'claude', key: 'sample-1', title: null, at: born - 47 * minute },
    },
    load(0.2, 11, 6, 1),
  ],
]
function sampleContainers(agent: string): LiveContainers {
  const on = (name: string) => !stopped.has('container ' + name)
  const containers = boxes.map(([ago, about, load]): LiveContainer => {
    const runs = on(about.name) && (!!load || started.has(about.name))
    return {
      ...{ id: about.name, state: 'running', health: null, code: null, failed: false, temporary: false },
      ...{ created: born - ago * minute, since: born - ago * minute, service: null, ports: [] },
      ...{ stack: 'dashboard', engine: 'docker', why: { kind: 'compose', path: 'compose.yaml' } },
      ...about,
      ...(runs
        ? {
            state: 'running',
            code: null,
            failed: false,
            load: load ?? { cpu: 0.1, memory: 24e6, count: 1, threads: 5 },
          }
        : { state: 'exited', health: null, code: about.code ?? 0, load: null }),
    }
  })
  const here = agent === 'demo-0' ? containers.filter((c) => c.state === 'running' || !c.temporary) : []
  return { at: Date.now(), containers: here, problem: null, file: null, unsure: null }
}
/** The CI runs of the sample. `ago` and `took` are minutes. */
type Run = Partial<LiveBuild> & Pick<LiveBuild, 'name' | 'state'>
const buildRuns: [ago: number, took: number | null, about: Run][] = [
  [
    3,
    null,
    {
      ...{ name: 'Checks', state: 'running', branch: 'feature/filters', number: 214 },
      commit: 'a91d04c7e2',
      title: 'Keep the filters in the address of the page',
      why: { kind: 'here', path: '~/Projects/web-dashboard/.worktrees/filters' },
    },
  ],
  [26, 4, { name: 'Checks', state: 'failed', title: 'Load the projects in one question', number: 213 }],
  [26, 2, { name: 'Website', state: 'passed', title: 'Load the projects in one question', number: 96 }],
  [
    9,
    null,
    {
      ...{ name: 'Checks', state: 'queued', branch: 'bump-vite', number: 215, event: 'pull_request' },
      ...{ title: 'Use the new version of Vite', why: { kind: 'repo' }, commit: '3d90aa41c8' },
    },
  ],
]
/** The projects that do not ask GitHub. */
const silent = new Set<string>()
export function switchBuilds(agent: string, on: boolean) {
  if (on) silent.delete(agent)
  else silent.add(agent)
}
function sampleBuilds(agent: string): LiveBuilds {
  const on = !silent.has(agent)
  const runs = buildRuns.map(([ago, took, about]): LiveBuild => {
    const since = born - ago * minute
    const id = 'acme/web-dashboard/' + about.number
    return {
      ...{ id, title: '', number: 1, attempt: 1, event: 'push', branch: 'main' },
      ...{ since, ended: took === null ? null : since + took * minute },
      ...{ commit: '5f1c9e27ab', repo: 'acme/web-dashboard', url: 'https://github.com/actions' },
      ...{ why: { kind: 'here', path: '' }, ...about },
    }
  })
  const here = agent === 'demo-0'
  return {
    ...{ on, problem: null, file: here ? '.github/workflows/checks.yml' : null },
    ...(here && on ? { at: Date.now(), runs } : { at: null, runs: [] }),
  }
}
function sampleJobs(id: string): LiveJobs {
  const run = buildRuns.find(([, , about]) => id.endsWith('/' + about.number))
  if (!run) return { jobs: [], problem: null }
  const [ago, took, { state, name }] = run
  const job = (n: number, name: string, about: Partial<LiveJob>): LiveJob => ({
    ...{ id: n, name, state, step: null, url: 'https://github.com/actions' },
    ...{ since: born - ago * minute, ended: took === null ? null : born - (ago - took) * minute },
    ...about,
  })
  const jobs =
    name === 'Website' || state === 'queued'
      ? [job(1, 'build', state === 'queued' ? { since: null } : {})]
      : [
          job(1, 'types', { state: 'passed', ended: born - (ago - 1) * minute }),
          job(2, 'tests (ubuntu)', { step: 'Run the tests' }),
          job(3, 'tests (windows)', {
            step: 'Run the tests',
            ...(took && { state: 'passed', step: null }),
          }),
        ]
  return { jobs, problem: null }
}
const started = new Set<string>()
const logs: Record<string, string> = {
  'dashboard-web-1': '172.19.0.1 "GET / HTTP/1.1" 200\n172.19.0.1 "GET /api/projects HTTP/1.1" 200\n',
  'dashboard-db-1':
    'LOG:  starting PostgreSQL 17.2\nLOG:  listening on IPv4 address "0.0.0.0", port 5432\nLOG:  database system is ready to accept connections\n',
  'dashboard-migrate-1': 'Applying 0012_filters.sql\nERROR:  relation "filters" already exists\n',
  'dashboard-mail-1': 'level=info msg="[smtpd] starting on [::]:1025"\n',
  'cache-test': '* Ready to accept connections tcp\n',
}
const site = () => samplePreview.open('', 'site/index.html')
export const sampleRunning = {
  async work(_: string, sessions: LiveOf[]): Promise<LiveWorks> {
    const all = sessionsAt(Date.now())
    const done = ({ client, key }: LiveOf): LiveDone | null => {
      const s = all.find((s) => s.key === key)
      if (!s) return null
      const { work, files, signs } = s
      return { client, key, work, files, signs, changed: files.length }
    }
    return { sessions: sessions.map(done), more: false }
  },
  file: async (_: string, [s]: LiveOf[], path: string) => readChange(setOf(s!.key), path),
  usual: async () => usual,
  async answer() {
    answers.push(Date.now())
    return null
  },
  endTask: (_: string, __: string, task: string) => stop(task),
  endProgram: (_: string, pid: number) => stop('' + pid),
  endSession: (_: string, __: Client, key: string) => stop(key),
  containers: async (agent: string) => sampleContainers(agent),
  async container(_: string, name: string, how: 'start' | 'stop') {
    if (how === 'start') {
      started.add(name)
      stopped.delete('container ' + name)
    } else await stop('container ' + name)
    return null
  },
  builds: async (agent: string) => sampleBuilds(agent),
  source: async (agent: string) => sampleSource(agent),
  commit: async () => sampleCommit(),
  diff: async (_: string, { path }: { path: string }) => sampleDiff(path),
  build: async (_: string, id: string) => sampleJobs(id),
  containerLog: async (_: string, name: string, from: number) => ({
    from,
    to: 1,
    text: from ? '' : (logs[name] ?? ''),
  }),
  /** There is no server behind an address of the sample, so it shows a page of its own. */
  async show() {
    const t = createTranslator(matchLocale([document.documentElement.lang]))
    const page = localizeSample((await site()).page, t)
    window.open(URL.createObjectURL(new Blob([page], { type: 'text/html' })), '_blank')
    return null
  },
  page: site,
}
const watched = ['Tests  18 passed (18)', 'RERUN  src/projects/cache.ts x1', 'Waiting for file changes…']
const servers = (...list: [id: string, name: string, command: string][]) =>
  list.map(([id, name, detail]) => ({ ...task(id, 'server', name, born - 45 * minute), detail }))
