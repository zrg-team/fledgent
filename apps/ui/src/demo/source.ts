import type {
  LiveCommit,
  LiveCommitted,
  LiveDiff,
  LivePlace,
  LiveSource,
  LiveSourceFile,
  PatchLine,
} from '@fledgent/contracts'
import { filesOf, readChange } from './changes'

const born = Date.now()
const minute = 60000
const web = { name: 'GitHub', commit: 'https://github.com/#' }

/** What the sessions of the sample have changed is not committed yet. Each file is there once. */
function changed(...sets: string[]): LiveSourceFile[] {
  const files = new Map<string, LiveSourceFile>()
  for (const set of sets)
    for (const { path, how, more, less, at } of filesOf(set))
      files.set(path, { path, from: null, how, staged: false, by: null, more, less, at })
  return [...files.values()].sort((a, b) => (a.path < b.path ? -1 : 1))
}
/** Somebody has changed these without one of the sessions that run now. */
const own: [path: string, patch: PatchLine[]][] = [
  [
    'src/styles/theme.css',
    [
      [12, '-  --radius: 6px;'],
      [12, '+  --radius: 9px;'],
      [13, '+  --gap: 12px;'],
    ],
  ],
  [
    '.env.example',
    [
      [4, ' API_URL='],
      [5, '+CACHE_MINUTES=5'],
    ],
  ],
]
const more = own.map(
  ([path, patch]): LiveSourceFile => ({
    ...{ path, from: null, how: 'changed', staged: true, by: null, at: born - 190 * minute },
    more: patch.filter(([, line]) => line[0] === '+').length,
    less: patch.filter(([, line]) => line[0] === '-').length,
  }),
)
type Row = [id: string, title: string, ago: number, sent?: boolean, author?: string]
const commits = (...rows: Row[]) =>
  rows.map(
    ([id, title, ago, sent = true, author = 'Ann']): LiveCommit => ({
      ...{ id: id.padEnd(40, '0'), title, author, at: born - ago * minute, sent },
    }),
  )
const sum = (files: LiveSourceFile[], of: 'more' | 'less') => files.reduce((n, f) => n + (f[of] ?? 0), 0)
function place(about: Partial<LivePlace>, files: LiveSourceFile[] = []): LivePlace {
  return {
    ...{ id: '', path: '~/Projects/web-dashboard', branch: 'main', upstream: 'origin/main' },
    ...{ ahead: 0, behind: 0, doing: null, commits: [], incoming: [], web, problem: null },
    ...{ files, changed: files.length, more: sum(files, 'more'), less: sum(files, 'less') },
    head: about.commits?.[0]?.id ?? null,
    ...about,
  }
}
const before = commits(
  ['5f1c9e27ab', 'Load the projects in one question', 30],
  ['c04b7d91ee', 'Show who owns a project', 260, true, 'Minh'],
  ['7a3e55f0c2', 'Use one client for all requests', 1500],
  ['19bd6c84a7', 'Move the styles of the table into one file', 2900, true, 'Minh'],
)
const main = place(
  {
    ...{ ahead: 2, behind: 1 },
    commits: [
      ...commits(
        ['e2770af1b3', 'Keep the columns when the window is small', 48, false],
        ['b81c20d4f6', 'Say when a project has no members', 95, false],
      ),
      ...before,
    ],
    incoming: commits(['d6f3a8170c', 'Translate the empty list', 41, true, 'Minh']),
  },
  [...changed('lead', 'status', 'notes'), ...more],
)
const filters = place(
  {
    ...{ id: 'filters', path: '~/Projects/web-dashboard/.worktrees/filters' },
    ...{ branch: 'feature/filters', upstream: 'origin/feature/filters' },
    commits: [...commits(['a91d04c7e2', 'Keep the filters in the address of the page', 5]), ...before],
  },
  changed('filters'),
)
const quiet = place({
  ...{ id: 'dates', path: '~/Projects/web-dashboard/.worktrees/dates', branch: 'fix/dates' },
  ...{ upstream: 'origin/fix/dates', commits: before },
})
const sets: Record<string, string[]> = { 'demo-1': ['filters'], 'demo-2': ['notes'] }

export function sampleSource(agent: string): LiveSource {
  const places =
    agent === 'demo-0'
      ? [main, filters, quiet]
      : [place({ commits: before }, changed(...(sets[agent] ?? [])))]
  return {
    ...{ at: Date.now(), system: 'Git', problem: null, places, left: 0 },
    ...{ fetched: born - 38 * minute, stashed: agent === 'demo-0' ? 1 : 0 },
  }
}
export function sampleDiff(path: string): LiveDiff {
  const set = ['lead', 'status', 'notes', 'filters'].find((set) => readChange(set, path).file)
  const patch = own.find(([p]) => p === path)?.[1] ?? (set ? readChange(set, path).file?.patch : null)
  return { patch: patch ?? null, cut: false }
}
/** Every commit of the sample has changed the same few files. */
export function sampleCommit(): LiveCommitted {
  const files = filesOf('status').concat(filesOf('notes'))
  return {
    body: 'The list asked for each project on its own, which took seconds with many of them.',
    files: files.map(({ path, how, more, less }) => ({
      ...{ path, from: null, how, staged: false, by: null, more, less, at: null },
    })),
    left: 0,
  }
}
