import type {
  Live,
  LiveFile,
  LiveSession,
  LiveSign,
  LiveTask,
  LiveTree,
  LiveWork,
} from '@fledgent/contracts'
import { lastPart } from '../../lib/paths'
import { isOwnRun } from './ownRuns'

/** Something that just ended stays a moment, so that the user sees it happen. */
const farewell = 6000

export type Task = LiveTask & { ended?: number }
/** A session of the last pictures, without what its log says about the work in it. */
export type Kept = Omit<LiveSession, 'tasks'> & {
  tasks: Task[]
  ended?: number
}
/** What needs a look. The last one means that the context is nearly full. */
export type Sign = LiveSign | { kind: 'full'; share: number }
export type Session = Kept & {
  /** Null while its log is still read, and for a session without a log. */
  work: LiveWork | null
  files: LiveFile[]
  signs: Sign[]
  /** Its log is read right now, so nobody knows yet how much there is. */
  reading: boolean
}

function merge<T extends { id: string; ended?: number }>(old: T[], now: T[], at: number): T[] {
  const here = new Set(now.map((x) => x.id))
  const gone = old
    .map((x, i) => ({ x: { ...x, ended: x.ended ?? at }, i }))
    .filter(({ x }) => !here.has(x.id) && at - x.ended < farewell)
  const out = [...now]
  // Each one keeps its place, so nothing jumps when it ends.
  for (const { x, i } of gone) out.splice(Math.min(i, out.length), 0, x)
  return out
}
/** The new picture, together with what ended a moment ago. */
export function keepEnded(old: Kept[], live: Live): Kept[] {
  const before = new Map(old.map((s) => [s.id, s]))
  const now = live.sessions.map((s): Kept => {
    const had = before.get(s.id)?.tasks.filter((x) => x.kind !== 'server') ?? []
    return { ...s, tasks: merge(had, s.tasks, live.at) }
  })
  return merge(old, now, live.at).map((s) => (s.ended ? withoutPrograms(s, s.ended) : s))
}
/** Whatever a session has started ends with it. */
const withoutPrograms = (s: Kept, at: number): Kept => ({
  ...s,
  processes: [],
  tasks: s.tasks.filter((x) => x.kind !== 'server').map((x) => ({ ...x, ended: x.ended ?? at })),
})

export type Branch = {
  task: Task
  /** What it started itself, with how deep that is. */
  kids: { task: Task; depth: number }[]
}
/** What a session runs, as two levels. Servers are a part of the session itself. */
export function branches(s: Session): Branch[] {
  const own = s.tasks.filter((x) => x.kind !== 'server')
  const ids = new Set(own.map((x) => x.id))
  const below = (id: string, depth: number): Branch['kids'] =>
    own
      .filter((x) => x.parent === id && x.id !== id)
      .flatMap((task) => [{ task, depth }, ...(depth < 5 ? below(task.id, depth + 1) : [])])
  return own
    .filter((x) => !x.parent || !ids.has(x.parent))
    .map((task) => ({ task, kids: below(task.id, 0) }))
}
export const servers = (s: Session) => s.tasks.filter((x) => x.kind === 'server')

export type Place = {
  port: string
  /** Absent for the project folder itself. */
  tree?: LiveTree
  /** Sessions that work here, and those of which only a sub-agent does. */
  sessions: string[]
  lent: string[]
}
/** The folder and the worktrees somebody works in. */
export function places(sessions: Session[], trees: LiveTree[]): Place[] {
  const at = (tree: string | null) => sessions.filter((s) => s.tree === tree).map((s) => s.id)
  const known = new Set(trees.map((x) => x.id))
  const home = sessions.filter((s) => !s.tree || !known.has(s.tree)).map((s) => s.id)
  return [
    { port: 'folder', sessions: home, lent: [] },
    ...trees
      .map((tree, i) => ({
        port: 'tree-' + i,
        tree,
        sessions: at(tree.id),
        lent: sessions
          .filter((s) => s.tree !== tree.id && s.tasks.some((x) => x.tree === tree.id))
          .map((s) => s.id),
      }))
      .filter((p) => p.sessions.length + p.lent.length > 0),
  ]
}

/** The folder a session works in, as people know it and as a whole path. */
export function spotOf(
  s: Pick<LiveSession, 'id' | 'terminal' | 'tree' | 'folder'>,
  root: string,
  trees: LiveTree[],
) {
  if (isOwnRun(s)) return null
  const tree = trees.find((x) => x.id === s.tree),
    base = tree?.path ?? root,
    below = s.folder ? '/' + s.folder : ''
  const path = base + below
  return {
    tree: !!tree,
    name: lastPart(base) + below,
    path: base.includes('\\') ? path.replaceAll('/', '\\') : path,
  }
}

const kinds = [
  'agent',
  'question',
  'workflow',
  'command',
  'monitor',
  'timer',
  'program',
  'server',
] as const
export type Kind = LiveTask['kind']
/** How much of everything there is, without what has just ended. */
export function count(sessions: Session[]) {
  const here = sessions.filter((s) => !s.ended)
  const tasks = here.flatMap((s) => s.tasks).filter((x) => !x.ended)
  const state = (x: Session['state']) => here.filter((s) => s.state === x).length
  return {
    working: state('working'),
    waiting: state('waiting'),
    resting: state('idle') + state('unknown'),
    kinds: kinds
      .map((kind) => ({
        kind,
        count: tasks.filter((x) => x.kind === kind).length,
      }))
      .filter((x) => x.count > 0),
  }
}
/** What to call a session: its title, or else what it was asked last. */
export const titleOf = (s: Pick<LiveSession, 'title' | 'prompt' | 'name'>) =>
  s.title ?? s.prompt ?? s.name
