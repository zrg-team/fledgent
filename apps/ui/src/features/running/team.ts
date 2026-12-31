import type { AgentIcon, AgentTerminal, LiveRun, TeamMember, TeamQuestion } from '@fledgent/contracts'
import type { Session } from './model'

/** The live scan can see a program before the client publishes a conversation key. Prefer the terminal ID. */
export function withMembers(
  sessions: Session[] | undefined,
  terminals: AgentTerminal[],
  runs: LiveRun[],
  project: string,
  icon: AgentIcon | undefined,
  members: TeamMember[],
) {
  if (!sessions?.length) return sessions
  const here = new Map<string, { member?: string; memberName?: string }>()
  for (const x of terminals) {
    if (x.agent !== project || !x.member) continue
    here.set(x.id, x)
    if (x.resume) here.set(x.client + ':' + x.resume, x)
  }
  for (const run of runs) if (run.agent === project && run.member) here.set(run.id, run)
  if (!here.size) return sessions
  const people = new Map(members.map((m) => [m.id, m]))
  return sessions.map((s) => {
    const x = (s.terminal && here.get(s.terminal)) || (s.key && here.get(s.client + ':' + s.key))
    if (!x || !x.member) return s
    const member = people.get(x.member)
    return {
      ...s,
      member,
      memberName: x.memberName ?? member?.name,
      projectIcon: icon,
      projectId: project,
    }
  })
}

/** Pending and skipped members have no process, so only the queue appears outside the map. */
export function queuedAnswers(questions: TeamQuestion[]) {
  return questions.flatMap((q) => q.answers.filter((a) => a.state === 'queued').map((a) => a.name))
}
