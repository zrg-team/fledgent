import type { AgentTerminal, ElsewhereSession, LiveSession, Progress } from '@fledgent/contracts'
import type { Notice } from '../features/notices/model'
import { moodOf } from '../features/terminals/model'

export type BitActivity = {
  sessions: AgentTerminal[]
  outside?: ElsewhereSession[]
  live?: LiveSession[]
  works: Progress[]
  busy: boolean
  notice?: Notice
}

/** Use the local calendar, including in time zones where UTC has already changed day. */
export function idleScene(now: Date) {
  const hour = now.getHours(),
    day = now.getDate(),
    month = now.getMonth() + 1
  if (hour < 6 || hour >= 22) return 'sleep'
  if (month === 2 && day === 14) return 'heart'
  const date = month * 100 + day
  // The 256th day of the year is Programmers' Day, a day earlier in leap years.
  const programmer = new Date(now.getFullYear(), 0, 256)
  if ([101, 229, 1031, 1224, 1225, 1231].includes(date) || (month === 9 && day === programmer.getDate()))
    return 'party'
  if (day === 1 || day === new Date(now.getFullYear(), month, 0).getDate()) return 'calendar'
  if (hour < 8) return 'wake'
  if (hour >= 18) return 'evening'
  if (now.getDay() === 0 || now.getDay() === 6) return 'weekend'
  if (hour < 12) return 'wave'
  if (hour < 14) return 'lunch'
  return 'idle'
}

export function sessionScene({
  state,
  tasks = [],
  doing,
}: Pick<LiveSession, 'state' | 'doing'> & { tasks: Pick<LiveSession['tasks'][number], 'kind'>[] }) {
  if (state === 'waiting') return 'waiting'
  // Servers, timers and detached programs can outlive the work.
  const jobs = tasks.filter((t) => t.kind === 'command' || t.kind === 'agent' || t.kind === 'workflow')
  if (state !== 'working' && !jobs.length) return
  if (jobs.length > 1 || doing?.act === 'agent') return 'multitasking'
  switch (doing?.act) {
    case 'plan':
    case 'wait':
      return 'thinking'
    case 'search':
    case 'web':
      return 'searching'
    case 'read':
    case 'skill':
      return 'learning'
    default:
      return 'working'
  }
}

function workScene({ op, phase }: Progress) {
  if (op === 'memoryLook') return 'thinking'
  if (phase === 'testing' || op === 'testSkills' || op === 'testDrafts') return 'testing'
  if (phase === 'learning' || op === 'quickLearn' || op === 'readDocuments') return 'learning'
  if (op === 'scan' || op === 'costScan' || op === 'checkSkills') return 'searching'
  return 'working'
}

/** One question takes priority even if a different agent is still running. */
export function bitScene({ sessions, outside, live, works, busy, notice }: BitActivity, now: Date) {
  const active: (
    | NonNullable<ReturnType<typeof sessionScene>>
    | ReturnType<typeof workScene>
    | 'launch'
  )[] = works.map(workScene)
  for (const x of sessions) {
    // A run of the app itself is among the works already.
    if (x.ended || x.run) continue
    if (x.look) {
      const scene = sessionScene(x.look)
      if (scene) {
        active.push(scene)
        continue
      }
    }
    if (moodOf(x) === 'starting') active.push('launch')
  }
  // Use the shared outside feed while watching it, then fall back to the open project.
  for (const x of outside ?? live ?? []) {
    if (
      ('terminal' in x && x.terminal) ||
      ('copy' in x && x.copy) ||
      (x.key && sessions.some((s) => !s.ended && s.client === x.client && s.resume === x.key))
    )
      continue
    const scene = sessionScene(
      'tasks' in x ? x : { state: x.state, tasks: x.look?.tasks ?? [], doing: x.look?.doing ?? null },
    )
    if (scene) active.push(scene)
  }
  if (active.includes('waiting')) return 'waiting'
  if (active.length > 1) return 'multitasking'
  if (active[0]) return active[0]
  if (busy) return 'working'
  // A result is transient, never tied to an unread badge that could last all night.
  if (notice?.failed) return 'error'
  if (notice?.topic?.startsWith('terminal:') && !notice.asks) {
    const terminal = sessions.find((s) => 'terminal:' + s.id === notice.topic)
    if (terminal && moodOf(terminal) === 'failed') return 'error'
    if (terminal?.look?.state === 'idle') return 'done'
  }
  if (notice?.op && !notice.started) return 'done'
  return idleScene(now)
}

export type BitScene = ReturnType<typeof bitScene>
