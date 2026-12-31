import type {
  AgentIcon,
  TeamMember,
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

export type Task = LiveTask & { ended?: number; failed?: boolean }
/** A command can disappear before its exit status is known. */
export const endLabel = (task: Task) =>
  task.failed ? 'terminals.mood_failed' : task.failed === false ? 'running.ended' : 'running.state_ended'

/** A session of the last pictures, without what its log says about the work in it. */
export type Kept = Omit<LiveSession, 'tasks'> & {
  tasks: Task[]
  ended?: number
}
/** What needs a look. The last one means that the context is nearly full. */
export type Sign = LiveSign | { kind: 'full'; share: number }
export type Session = Kept & {
  member?: TeamMember
  memberName?: string
  projectIcon?: AgentIcon
  projectId?: string
  /** Null while its log is still read, and for a session without a log. */
  work: LiveWork | null
  files: LiveFile[]
  signs: Sign[]
  /** Its log is read right now, so nobody knows yet how much there is. */
  reading: boolean
  /** At least two separate requests were needed to compare edits. */
  partialComparison?: boolean
}

function merge<T extends { id: string; ended?: number }>(old: T[], now: T[], at: number): T[] {
  if (!old.length) return now
  const here = new Set(now.map((x) => x.id))
  let out: T[] | undefined
  // An unchanged reading keeps its original objects. Only rows leaving need a copy.
  for (const [i, x] of old.entries()) {
    if (here.has(x.id) || (x.ended && at - x.ended >= farewell)) continue
    out ??= [...now]
    out.splice(i, 0, x.ended ? x : { ...x, ended: at })
  }
  return out ?? now
}
/** The new picture, together with what ended a moment ago. */
export function keepEnded(old: Kept[], live: Live): Kept[] {
  const before = new Map(old.map((s) => [s.id, s]))
  const now = live.sessions.map((s): Kept => {
    const had = before.get(s.id)?.tasks.filter((x) => x.kind !== 'server') ?? []
    const tasks = merge<Task>(had, s.tasks, live.at)
    if (tasks === s.tasks) return s
    for (const [i, task] of tasks.entries()) {
      if (!task.ended || task.failed !== undefined) continue
      const record = s.past.find((p) => p.id === task.id && p.since === task.since)
      if (record) tasks[i] = { ...task, ended: record.ended, failed: record.failed }
    }
    return { ...s, tasks }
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
/**
 * Each task appears once. Keep descendants in client order and cap only their indentation.
 * A missing parent or a cycle in a partial reading must not hide a running command.
 */
export function branches(s: Session): Branch[] {
  const own = s.tasks.filter((task) => task.kind !== 'server')
  const ids = new Set(own.map((task) => task.id))
  const children = new Map<string, Task[]>()
  for (const task of own) {
    if (!task.parent) continue
    const list = children.get(task.parent)
    if (list) list.push(task)
    else children.set(task.parent, [task])
  }
  const seen = new Set<string>()
  const result: Branch[] = []
  function visit(task: Task) {
    if (seen.has(task.id)) return
    const kids: Branch['kids'] = []
    const stack = [{ task, depth: -1 }]
    while (stack.length) {
      const next = stack.pop()!
      if (seen.has(next.task.id)) continue
      seen.add(next.task.id)
      if (next.depth >= 0) kids.push(next)
      const list = children.get(next.task.id)
      if (list)
        for (let i = list.length - 1; i >= 0; i--)
          stack.push({ task: list[i], depth: Math.min(next.depth + 1, 3) })
    }
    result.push({ task, kids })
  }
  for (const task of own) if (!task.parent || !ids.has(task.parent)) visit(task)
  for (const task of own) visit(task)
  return result
}
export const servers = (s: Session) => s.tasks.filter((x) => x.kind === 'server')

/** The folder a session works in, as people know it and as a whole path. */
export function spotOf(
  s: Pick<LiveSession, 'id' | 'terminal' | 'tree' | 'folder'>,
  root: string,
  trees: LiveTree[],
) {
  if (isOwnRun(s)) return null
  const tree = trees.find((x) => x.id === s.tree)
  if (s.tree && !tree) return null
  const base = tree?.path ?? root,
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
    resting: state('idle'),
    unknown: state('unknown'),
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
  s.title || s.prompt || s.name
