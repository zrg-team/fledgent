import type { AgentTerminal, ElsewhereSession, LiveSession } from '@fledgent/contracts'
import { moodOf, type Mood } from '../terminals/model'
import {
  completed,
  external,
  ref,
  reference,
  resolve,
  runOf,
  stepSession,
  sameSession,
  sameRun,
  type Column,
  type Run,
  type Source,
  type Task,
} from './model'

/** A run in the file may refer to an earlier terminal of a conversation that has since resumed. */
export function openSessions(
  id: string,
  terminals: AgentTerminal[],
  outside: ElsewhereSession[],
): Source[] {
  return [
    ...terminals
      .filter((x) => x.agent === id && !x.ended && !x.run)
      .map((terminal) => ({ ...runOf(terminal), terminal })),
    // An app keeps the original session open when it lets Fledgent work on a copy.
    ...outside.filter((x) => x.agent === id).map((outside) => ({ ...external(outside), outside })),
  ]
}

/** Start from the live sessions so several links to the same one count just once. */
export const linkedSessions = (task: Task, open: Source[]) =>
  open.filter((s) => task.runs.some((r) => sameSession(r, s)))

// Ending a terminal also stops its children. MCP servers live as long as the client.
export function resting({ terminal: x }: Source) {
  return !!x && !x.run && moodOf(x) === 'idle' && !x.look?.tasks.some((t) => t.kind !== 'server')
}

export type FinishSession = Source & {
  canClose: boolean
  question?: string
  mood: Mood
}

/** Prefer live handles over history. A history flag alone is never a stop target. */
export function finishList(task: Task, open: Source[], live: LiveSession[], sources: Source[] = []) {
  const linked = linkedSessions(task, open)
  for (const run of task.runs) {
    const s = resolve(sources, run)
    if (s?.stored?.runs && !linked.some((x) => sameSession(x, s))) linked.push(s)
  }
  return linked.map((s): FinishSession => {
    const info = live.find(
      (x) =>
        x.client === s.client && (s.terminal ? x.terminal === s.id : !x.terminal && x.key === s.key),
    )
    const state = s.terminal ? moodOf(s.terminal) : s.outside?.state
    const question = info?.asks?.id ?? (state === 'waiting' ? 'waiting' : undefined)
    let mood: Mood = !state || state === 'unknown' ? 'open' : state
    if (question) mood = 'waiting'
    else if ((s.terminal?.look ?? s.outside?.look)?.tasks.some((t) => t.kind !== 'server')) mood = 'working'
    return {
      ...s,
      canClose: !!s.terminal || (s.outside?.host === 'terminal' && !!info?.closes),
      question,
      mood,
    }
  })
}

/** Reconfirm a new process, newly active work or a new question before interrupting it. */
export function confirmedSessions(current: FinishSession[], confirmed: FinishSession[]) {
  return current.every((s) => {
    const before = confirmed.find((x) => sameRun(x, s))
    return (
      s.canClose &&
      before?.canClose &&
      s.outside?.started === before.outside?.started &&
      (!s.question || before.question === s.question) &&
      (s.mood === before.mood || s.mood === 'idle')
    )
  })
}

export function lastTasks(tasks: Task[], columns: Column[], ended: Run[], open: Source[]) {
  return tasks.filter(
    (task) =>
      !completed(task, columns) &&
      task.runs.some((r) => ended.some((s) => sameSession(r, s))) &&
      !linkedSessions(task, open).length,
  )
}

/** Build once per activity snapshot. A busy run always wins over a resting copy of the same session. */
export function reviewIndex(open: Source[]) {
  const idle = new Set<string>()
  const busy = new Set<string>()
  for (const s of open) {
    const group = resting(s) ? idle : busy
    group.add(ref(s))
    if (s.key) group.add(stepSession(s))
  }
  return (task: Task) => {
    let first: Run | undefined
    for (const r of task.runs) {
      const id = ref(r),
        key = stepSession(r)
      if (busy.has(id) || busy.has(key)) return
      if (!first && (idle.has(id) || idle.has(key))) first = r
    }
    return first
  }
}

/** Shared steps stay visible. A step assigned to a different conversation stays there. */
export function sessionSteps(task: Task, run: Run) {
  const keys = new Set([stepSession(run)])
  for (const linked of task.runs) {
    if (!sameSession(run, linked)) continue
    keys.add(stepSession(linked))
    keys.add(stepSession({ ...linked, key: undefined }))
  }
  return task.checks.flatMap((step, index) =>
    !step.session || keys.has(step.session) ? [{ step, index }] : [],
  )
}

/** A conversation can ask a question while still working, or wait without publishing a form. */
export type Pending = { source: Source; session?: LiveSession }

export function questionIndex(open: Source[], live: LiveSession[]) {
  const forms = new Map<string, LiveSession>()
  for (const session of live) {
    if (!session.asks) continue
    if (session.terminal) forms.set(session.client + '/' + session.terminal, session)
    else if (session.key) forms.set(session.client + ':' + session.key, session)
  }
  const questions = new Map<string, Pending>()
  for (const source of open) {
    const session = forms.get(source.terminal ? ref(source) : stepSession(source))
    const state = source.terminal?.look?.state ?? source.outside?.state
    if (!session && state !== 'waiting') continue
    const pending = { source, session }
    questions.set(ref(source), pending)
    if (source.key) questions.set(stepSession(source), pending)
  }
  return (task: Task) => {
    if (!questions.size) return []
    const found = new Set<Pending>()
    for (const r of task.runs) {
      const item = questions.get(ref(r)) ?? questions.get(stepSession(r))
      if (item) found.add(item)
    }
    return [...found]
  }
}

/** Sessions present on the first read are the baseline, including clients still publishing their ID. */
export type SessionEvent = Run & { agent: string; resumed?: boolean; outside?: boolean }
type Snapshot = { list: AgentTerminal[]; ready: boolean; outside: ElsewhereSession[]; seen: boolean }

export function transitions(
  before: Snapshot,
  now: Snapshot,
  initial?: ReadonlySet<string>,
): SessionEvent[] {
  const events: SessionEvent[] = []
  if (before.ready) {
    const previous = new Map(before.list.map((x) => [x.id, x]))
    for (const x of now.list) {
      if (!x.agent || x.run) continue
      const old = previous.get(x.id)
      if (x.ended) {
        if (old && !old.ended && !x.ended.lost && (x.ended.stopped || !x.ended.code))
          events.push({ agent: x.agent, ...runOf(x) })
      } else if (x.resume && !x.copyOf && !old?.resume && !initial?.has(x.id)) {
        events.push({ agent: x.agent, ...runOf(x), resumed: true })
      }
    }
  }
  if (before.seen && now.seen) {
    const known = new Set(before.outside.map((x) => stepSession(external(x))))
    for (const x of now.outside) {
      if (!x.agent || x.copy || known.has(stepSession(external(x)))) continue
      if (before.list.some((t) => !t.ended && t.client === x.client && t.resume === x.key)) continue
      events.push({ agent: x.agent, ...external(x), resumed: true, outside: true })
    }
  }
  return events
}

/** A task must already link the conversation. A new task run has its own launch flow. */
export function resumedRuns(task: Task, events: SessionEvent[], open?: Source[]) {
  return events.filter(
    (event) =>
      event.key &&
      task.runs.some((r) => sameSession(r, event) && (r.id !== event.id || event.outside)) &&
      (!open || open.some((s) => ref(s) === ref(event) && s.key === event.key)),
  )
}
export function reopenTask(task: Task, state: string, resumed: Run[]) {
  const fresh = resumed.filter((r) => !task.runs.some((x) => ref(x) === ref(r)))
  return { ...task, state, runs: [...fresh.map(reference), ...task.runs] }
}
