import type { Live, LiveSession, LiveStep, LiveTask, PastTask } from '@fledgent/contracts'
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
})
const session = (id: string, client: LiveSession['client'], title: string): LiveSession => ({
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
  load: { cpu: 0, memory: 0, count: 1 },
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
const load = (cpu: number, megabytes: number, count = 1) => ({
  cpu,
  memory: megabytes * 1e6,
  count,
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
  ['edit', 'src/search/Filters.tsx', 7],
  ['run', 'pnpm typecheck', 8],
  ['read', 'src/search/state.ts', 4],
]
const output = [
  'GET /projects 200 in 14ms',
  'GET /projects?page=2 200 in 9ms',
  'page reload src/projects/cache.ts',
]

/** What a busy folder looks like. Time drives everything, so each look shows the next moment. */
export function sampleLive(agent?: string): Live {
  const now = Date.now()
  const slow = Math.floor((now - born) / 9000)
  const lead = play(main, now)
  const wake = born + 4 * minute + Math.floor((now - born) / (5 * minute)) * 5 * minute
  return {
    at: now,
    branch: 'main',
    trees: [
      {
        id: 'filters',
        path: '~/Projects/web-dashboard/.worktrees/filters',
        branch: 'feature/filters',
      },
    ],
    unread: [],
    runs: openRuns().filter((run) => run.agent === agent),
    sessions: [
      {
        ...session('7c1f0f0e-31d4-4b0e-9a55-2f1f4dd8a001', 'claude', '{{demo.liveList}}'),
        ...lead,
        pid: 20416,
        terminal: '0000000000000001',
        name: 'dashboard-1',
        state: 'working',
        since: born - 12 * minute,
        started: born - 46 * minute,
        model: 'claude-opus-5-6',
        effort: 'high',
        context: 96400 + ((now - born) / 1000) * 40,
        load: load(6.2, 912, 9),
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
            line: output[slow % output.length],
            load: load(1.4, 318, 4),
          },
          {
            ...task('t1', 'timer', '{{demo.liveTimer}}', born - minute),
            until: wake,
          },
          {
            ...task('m1', 'server', 'playwright', born - 45 * minute),
            detail: 'npx @playwright/mcp',
            load: load(0.2, 184, 3),
          },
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
        ...session('019b2f64-5a0e-7c11-8a3f-6c0d5e2b7f10', 'codex', '{{demo.liveFilters}}'),
        ...play(filters, now, 5),
        pid: 18872,
        state: 'working',
        since: born - 3 * minute,
        started: born - 18 * minute,
        model: 'gpt-5.5-codex',
        context: 58200,
        window: 272000,
        branch: 'feature/filters',
        tree: 'filters',
        load: load(2.8, 240, 2),
      },
      {
        ...session('b2a8b1c4-90c7-4f7e-8d0c-51f7a9c3e002', 'claude', '{{demo.liveMigration}}'),
        pid: 22908,
        terminal: '0000000000000002',
        name: 'dashboard-2',
        state: 'waiting',
        since: born - 2 * minute,
        started: born - 25 * minute,
        model: 'claude-sonnet-5-6',
        context: 41700,
        doing: {
          act: 'ask',
          label: '{{demo.liveQuestion}}',
          at: born - 2 * minute,
          took: null,
          failed: false,
        },
        beat: play(main, now, 11).beat.map((n, i) => (i > 23 ? 0 : n)),
        load: load(0.1, 206),
      },
      {
        ...session('ses_5d3e1b7f2a90c4', 'opencode', '{{demo.liveNotes}}'),
        pid: 9120,
        since: born - 34 * minute,
        started: born - 71 * minute,
        model: 'glm-5.1',
        context: 22100,
        steps: [
          {
            act: 'edit',
            label: 'CHANGELOG.md',
            at: born - 35 * minute,
            took: 4000,
            failed: false,
          },
        ],
        load: load(0, 142),
      },
    ],
    programs: [
      {
        pid: 15240,
        label: 'node scripts/seed.js --watch',
        editor: false,
        left: true,
        since: born - 190 * minute,
        load: load(0.3, 96),
      },
      {
        pid: 11804,
        label: 'docker compose up postgres',
        editor: false,
        left: false,
        since: born - 260 * minute,
        load: load(0.6, 74, 2),
      },
      ...['typescript-language-server --stdio', 'eslintServer.js --stdio'].map((label, i) => ({
        pid: 7340 + i * 28,
        label,
        editor: true,
        left: false,
        since: born - 270 * minute,
        load: load(0.4, 310),
      })),
    ],
  }
}
