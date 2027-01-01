import type { LiveChanged, LiveFile, PatchLine } from '@fledgent/contracts'

/** The files that the sessions of the sample have changed: what was there before, and what is there now. */
type Text = { before: string; after: string }

const list: Text = {
  before: `import { useProjects } from './useProjects'
import { Row } from './Row'

export function ProjectList() {
  const { projects, loading } = useProjects()
  if (loading) return <p>Loading…</p>
  return (
    <ul>
      {projects.map((p) => (
        <Row key={p.id} project={p} />
      ))}
    </ul>
  )
}
`,
  after: `import { useRef } from 'react'
import { useProjectPages } from './useProjectPages'
import { useNearEnd } from './useNearEnd'
import { Row } from './Row'
import { Skeleton } from './Skeleton'

/** Loads a page of projects at a time, and the next one before the end is reached. */
export function ProjectList() {
  const { pages, loading, next } = useProjectPages()
  const end = useRef<HTMLLIElement>(null)
  useNearEnd(end, next)
  if (!pages.length) return <Skeleton rows={12} />
  return (
    <ul aria-busy={loading}>
      {pages.flat().map((p) => (
        <Row key={p.id} project={p} />
      ))}
      <li ref={end} aria-hidden="true" />
    </ul>
  )
}
`,
}
const pages: Text = {
  before: '',
  after: `import { useCallback, useState } from 'react'
import { listProjects, type Project } from '../api/projects'
import { cache } from './cache'

/** The projects, one page after the other. */
export function useProjectPages() {
  const [pages, add] = useState<Project[][]>(() => cache.read())
  const [loading, wait] = useState(false)
  const [done, finish] = useState(false)

  const next = useCallback(async () => {
    if (loading || done) return
    wait(true)
    const page = await listProjects(pages.length + 1)
    if (!page.length) finish(true)
    else add((old) => cache.keep([...old, page]))
    wait(false)
  }, [pages, loading, done])

  return { pages, loading, next }
}
`,
}
const cache: Text = {
  before: '',
  after: `import type { Project } from '../api/projects'

const minutes = 5
let pages: Project[][] = []
let at = 0

/** The pages that were loaded a moment ago, so that going back shows them at once. */
export const cache = {
  read: () => (Date.now() - at < minutes * 60_000 ? pages : []),
  keep(next: Project[][]) {
    at = Date.now()
    return (pages = next)
  },
  clear() {
    pages = []
    at = 0
  },
}
`,
}
const cacheTest: Text = {
  before: '',
  after: `import { afterEach, expect, test, vi } from 'vitest'
import { cache } from './cache'

afterEach(() => cache.clear())

test('keeps the pages for five minutes', () => {
  vi.useFakeTimers()
  cache.keep([[{ id: '1', name: 'Atlas' }]])
  vi.advanceTimersByTime(4 * 60_000)
  expect(cache.read()).toHaveLength(1)
  vi.advanceTimersByTime(2 * 60_000)
  expect(cache.read()).toHaveLength(0)
})
`,
}
const api: Text = {
  before: `import { get } from './client'

export type Project = { id: string; name: string }

export async function listProjects() {
  const reply = await get('/projects')
  return reply.json() as Promise<Project[]>
}
`,
  after: `import { get } from './client'

export type Project = { id: string; name: string }
/** So many fit on one and a half screens. */
export const perPage = 30

export async function listProjects(page = 1) {
  const reply = await get(\`/projects?page=\${page}&size=\${perPage}\`)
  if (!reply.ok) throw new Error('Projects: ' + reply.status)
  return reply.json() as Promise<Project[]>
}
`,
}
const status: Text = {
  before: `export type Project = { id: string; name: string }

export const byName = (a: Project, b: Project) => a.name.localeCompare(b.name)
`,
  after: `export type Status = 'active' | 'paused' | 'done'
export type Project = { id: string; name: string; status: Status }

export const byName = (a: Project, b: Project) => a.name.localeCompare(b.name)
export const isOpen = (p: Project) => p.status !== 'done'
`,
}
const migration: Text = {
  before: '',
  after: `alter table projects
  add column status text not null default 'active'
  check (status in ('active', 'paused', 'done'));

create index projects_status on projects (status);
`,
}
const filters: Text = {
  before: `import { useState } from 'react'
import { empty, type Filter } from './state'

export function Filters({ change }: { change: (f: Filter) => void }) {
  const [filter, set] = useState(empty)
  return <Bar filter={filter} change={(f) => (set(f), change(f))} />
}
`,
  after: `import { useSearchParams } from 'react-router'
import { fromParams, toParams, type Filter } from './state'

/** The filters are in the address, so they are still there on the next page. */
export function Filters({ change }: { change: (f: Filter) => void }) {
  const [params, set] = useSearchParams()
  const filter = fromParams(params)
  return <Bar filter={filter} change={(f) => (set(toParams(f)), change(f))} />
}
`,
}
const state: Text = {
  before: `export type Filter = { text: string; owner?: string }
export const empty: Filter = { text: '' }
`,
  after: `export type Filter = { text: string; owner?: string }
export const empty: Filter = { text: '' }

export function toParams({ text, owner }: Filter) {
  const params = new URLSearchParams()
  if (text) params.set('q', text)
  if (owner) params.set('owner', owner)
  return params
}
export const fromParams = (p: URLSearchParams): Filter => ({
  text: p.get('q') ?? '',
  owner: p.get('owner') ?? undefined,
})
`,
}
const notes: Text = {
  before: `# Changelog

## 2.3.0

- Projects can be sorted by name.
`,
  after: `# Changelog

## 2.4.0

- The project list opens four times as fast.
- Search filters stay when you go to the next page.
- Projects have a status.

## 2.3.0

- Projects can be sorted by name.
`,
}
const guide: Text = {
  before: `# Projects API

\`GET /projects\` gives all projects.
`,
  after: `# Projects API

\`GET /projects?page=1&size=30\` gives one page of projects. An empty page is the last one.
`,
}
const small = (name: string, about: string, body: string): Text => ({
  before: '',
  after: `/** ${about} */\nexport function ${name}\n`.replace('\n\n', '\n') + body,
})
const skeleton = small(
  'Skeleton({ rows }: { rows: number }) {',
  'Gray lines in the place of what is still loading.',
  `  return (
    <ul className="skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} />
      ))}
    </ul>
  )
}
`,
)
const nearEnd: Text = {
  before: '',
  after: `import { useEffect, type RefObject } from 'react'

/** Calls \`next\` shortly before an element comes into view. */
export function useNearEnd(end: RefObject<Element | null>, next: () => void) {
  useEffect(() => {
    if (!end.current) return
    const seen = new IntersectionObserver(([x]) => x.isIntersecting && next(), {
      rootMargin: '600px',
    })
    seen.observe(end.current)
    return () => seen.disconnect()
  }, [end, next])
}
`,
}
const hook: Text = {
  before: `import { useEffect, useState } from 'react'
import { listProjects, type Project } from '../api/projects'

export function useProjects() {
  const [projects, set] = useState<Project[]>([])
  const [loading, wait] = useState(true)
  useEffect(() => {
    listProjects().then((all) => (set(all), wait(false)))
  }, [])
  return { projects, loading }
}
`,
  after: '',
}
const listCss: Text = {
  before: `.projects {
  display: grid;
  gap: 8px;
}
`,
  after: `.projects {
  display: grid;
  gap: 8px;
}
.skeleton li {
  height: 44px;
  border-radius: 8px;
  background: var(--shade);
}
`,
}
/** The page that uses the list. Many files have the same small change. */
function user(path: string): Text {
  const name = path.split('/').at(-1)!.split('.')[0]!
  const text = (hook: string, value: string) => `import { ${hook} } from '../projects/${hook}'

export function ${name}() {
  const { ${value} } = ${hook}()
  return <Card title="${name}" count={${value}.length} />
}
`
  return { before: text('useProjects', 'projects'), after: text('useProjectPages', 'pages') }
}

const sameChange = 'useProjects → useProjectPages'
const users = [
  ...['Home', 'Search', 'Team', 'Reports', 'Archive', 'Favorites', 'Recent'].map(
    (x) => `src/pages/${x}.tsx`,
  ),
  ...[
    'ProjectCount',
    'ProjectPicker',
    'OwnerList',
    'LastOpened',
    'QuickSwitch',
    'Usage',
    'Deadlines',
  ].map((x) => `src/widgets/${x}.tsx`),
  ...['MoveProject', 'ShareProject', 'CopyProject', 'DeleteProject'].map((x) => `src/dialogs/${x}.tsx`),
  ...['SideMenu', 'CommandBar', 'Breadcrumb'].map((x) => `src/shell/${x}.tsx`),
]
type Row = [path: string, text: Text, minutesAgo: number]
const lead: Row[] = [
  ['src/projects/ProjectList.tsx', list, 1],
  ['src/projects/useProjectPages.ts', pages, 3],
  ['src/projects/cache.ts', cache, 2],
  ['src/projects/cache.test.ts', cacheTest, 6],
  ['src/projects/useNearEnd.ts', nearEnd, 11],
  ['src/projects/useProjects.ts', hook, 12],
  ['src/projects/Skeleton.tsx', skeleton, 14],
  ['src/projects/list.css', listCss, 14],
  ['src/api/projects.ts', api, 9],
  ['docs/API.md', guide, 8],
  ...users.map((path, i): Row => [path, user(path), 16 + i / 4]),
]
const sets: Record<string, Row[]> = {
  lead,
  filters: [
    ['src/search/state.ts', state, 4],
    ['src/search/Filters.tsx', filters, 2],
  ],
  status: [
    ['db/migrations/0019_status.sql', migration, 5],
    ['src/api/projects.ts', status, 6],
  ],
  notes: [['CHANGELOG.md', notes, 35]],
}

/** The lines of two texts, side by side, with the ones that are only in one of them marked. */
function patchOf({ before, after }: Text): PatchLine[] {
  const a = before ? before.trimEnd().split('\n') : [],
    b = after ? after.trimEnd().split('\n') : []
  const best = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      best[i]![j] =
        a[i] === b[j] ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!)
  const out: PatchLine[] = []
  let i = 0,
    j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push([j + 1, ' ' + b[j]])
      i++
      j++
    } else if (i < a.length && (j === b.length || best[i + 1]![j]! >= best[i]![j + 1]!))
      out.push([i + 1, '-' + a[i++]])
    else out.push([j + 1, '+' + b[j++]])
  }
  return out
}
const patches = new Map<string, PatchLine[]>()
for (const [set, rows] of Object.entries(sets))
  for (const [path, text] of rows) patches.set(set + ':' + path, patchOf(text))

const born = Date.now()
const minute = 60000
/** The numbers are counted in the change itself, so the list and the text always agree. */
export function filesOf(set: string, also: Record<string, string> = {}): LiveFile[] {
  const files = (sets[set] ?? []).map(([path, { before, after }, ago]): LiveFile => {
    const lines = patches.get(set + ':' + path)!
    const count = (sign: string) => lines.filter(([, text]) => text[0] === sign).length
    return {
      ...{ path, more: count('+'), less: count('-'), at: born - ago * minute },
      how: !before ? 'new' : !after ? 'gone' : 'changed',
      same: users.includes(path) ? sameChange : null,
      ...{ also: also[path] ?? null, made: false, sinceCommit: false },
      tree: set === 'filters' ? 'filters' : null,
    }
  })
  if (set !== 'lead') return files
  const made = (path: string, more: number, less: number): LiveFile => ({
    ...{ path, more, less, how: 'changed', at: born - 18 * minute },
    ...{ made: true, sinceCommit: false, same: null, also: null, tree: null },
  })
  return [...files, made('pnpm-lock.yaml', 212, 96), made('src/api/schema.gen.ts', 58, 41)]
}
/** What was changed in a file, and what it says now. Nothing for one that a program has written. */
export function readChange(set: string, path: string): LiveChanged {
  const text = sets[set]?.find(([p]) => p === path)?.[1],
    patch = patches.get(set + ':' + path) ?? null
  return { file: text ? { patch, sinceCommit: false, text: text.after } : null }
}
