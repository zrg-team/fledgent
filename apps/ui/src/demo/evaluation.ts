import {
  callsPerTest,
  maxSkills,
  maxSkills021,
  maxOwnSkills,
  type Client,
  type Evaluation,
  type LearnedFrom,
  type Skill,
  type TestedSkill,
  type View,
} from '@fledgent/contracts'
import { beginRun, endRun, replays, skillTest } from './runs'

/** How long a sample client takes for one answer. */
const takes = 420
const lanes = 2
const sessionCalls = 9
const over = (i: TestedSkill) => ['added', 'same', 'kept', 'stopped'].includes(i.state)
/** One that is slower than the others, so that somebody can see it work. */
const pace = new WeakMap<Evaluation, number>()
/** The version that a run has made, so that all its skills are one step to undo. */
const made = new WeakMap<Evaluation, number>()

function begin(
  a: View,
  from: LearnedFrom,
  client: Client,
  auto: boolean,
  items: Evaluation['items'],
  each = takes,
) {
  const now = Date.now()
  const run = { from, client, auto, since: now, pulse: now, items }
  a.evaluation = { ...a.evaluation, [from]: run }
  pace.set(run, each)
  const requests = a.trial?.examples.map((x) => x.intent)
  const questions =
    from === 'sessions'
      ? replays(requests ?? [''], sessionCalls, takes)
      : items.flatMap((i, n) => skillTest(i.label, each, startOf(n)))
  beginRun({ op: opOf[from], agent: a.id, client, auto, questions, stop: () => stopTests(a, from) })
}
/** The work in Terminals and among the notifications. */
export const opOf = { sessions: 'drive', documents: 'testDrafts' } as const
/** Two skills are tested at the same time. */
const startOf = (n: number) => Math.floor(n / lanes) * callsPerTest * takes
/** Starts the tests of these drafts. Their results arrive with the time, as in the real app. */
export function beginDrafts(a: View, names: string[], client: Client, auto = false, each = takes) {
  const items = (a.documents?.drafts ?? [])
    .filter((s) => names.includes(s.name))
    .map((s) => ({
      name: s.name,
      label: s.description,
      file: s.file,
      state: 'waiting' as const,
      step: 0,
      steps: callsPerTest,
    }))
  // An agent that learns by itself also tests what it already has.
  const known = a.kit?.skills.filter((s) => s.scope === 'learned' && s.test).map((s) => s.name)
  const old = (a.policy.skills ?? [])
    .filter((s) => auto && s.origin === 'resource' && !known?.includes(s.name))
    .map((s) => ({
      ...{ name: s.name, label: s.description, file: s.file },
      ...{ state: 'waiting' as const, step: 0, steps: callsPerTest },
    }))
  if (items.length + old.length) begin(a, 'documents', client, auto, [...items, ...old], each)
}
export function beginSessions(a: View, client: Client, auto = false) {
  const item = { name: 'sessions', label: '', state: 'testing' as const, step: 0, steps: sessionCalls }
  begin(a, 'sessions', client, auto, [item])
}
export function stopTests(a: View, from: LearnedFrom = 'documents') {
  const run = a.evaluation?.[from]
  if (!run) return
  run.items = run.items.filter(over)
  run.ended = Date.now()
  if (from === 'sessions') delete a.trial
  endRun(opOf[from], a.id, 'stopped')
}
/** A new version. `save` keeps the state before the first change of a run. */
function step(a: View, save: () => void, run?: Evaluation) {
  if (run && made.get(run) === a.rev) return
  save()
  a.rev++
  if (run) made.set(run, a.rev)
}
/** Gives the agent a skill. */
export function addSample(a: View, skill: Skill, save: () => void, run?: Evaluation) {
  step(a, save, run)
  a.usage = a.usage?.filter((u) => u.name !== skill.name)
  const proof = { ...skill.proof!, appliedAt: Date.now(), appliedRev: a.rev }
  a.policy.skills = [
    ...(a.policy.skills ?? []).filter((s) => s.name !== skill.name),
    { ...skill, proof, ...(run?.auto && { auto: true }) },
  ]
  if (a.trial) a.trial.rev = a.rev
}
/** What the draft from sessions looks like after its test. */
function learned(a: View): Skill {
  const trial = a.trial!
  return {
    name: a.policy.skills?.find((s) => s.origin === 'sleep')?.name ?? 'verify-demo',
    origin: 'sleep',
    description: '{{demo.interfaceTesting}}',
    body: '{{demo.interfaceBody}}',
    source_trajectories: trial.train,
    validation: trial.validation,
    baseline: 0.5,
    candidate: 1,
    proof: {
      at: Date.now(),
      inputRev: a.rev,
      processed: trial.examples.length,
      changed: 1,
      rounds: 1,
      examples: trial.examples.map(({ id, client, expected }, i) => ({
        id,
        client,
        expected,
        before: i >= 3 ? Number(i === 3) : undefined,
        after: i >= 3 ? 1 : undefined,
      })),
    },
  }
}
/** Ends the test of the draft from sessions, which adds the skill. */
export function endSessions(a: View, save: () => void) {
  const run = a.evaluation!.sessions!,
    [item] = run.items
  const skill = learned(a)
  if (
    !a.settings.allowMoreSkills &&
    a.policy.skills?.length === maxSkills021 &&
    !a.policy.skills.some((s) => s.name === skill.name)
  ) {
    item.state = 'stopped'
    run.ended = Date.now()
    endRun(opOf.sessions, a.id, 'stopped')
    return
  }
  delete a.trial
  addSample(a, skill, save, run)
  Object.assign(item, { state: 'added', step: item.steps, before: 0.5, after: 1 })
  if (run.auto) note(a, 'growSessions', '+1 ~0 -0')
  run.ended = Date.now()
  endRun(opOf.sessions, a.id)
}
const note = (a: View, kind: string, detail: string) =>
  a.events.unshift({ at: Date.now(), rev: a.rev, kind, detail })

/** Brings the tests to where they would be by now. */
export function advance(a: View, save: () => void) {
  const { sessions, documents } = a.evaluation ?? {}
  const now = Date.now()
  if (sessions && !sessions.ended) {
    sessions.pulse = now
    const [item] = sessions.items
    item.step = Math.min(item.steps, Math.floor((now - sessions.since) / takes))
    if (item.step === item.steps && a.trial) endSessions(a, save)
  }
  if (!documents || documents.ended) return
  documents.pulse = now
  let added = 0,
    stopped = 0
  for (const [i, item] of documents.items.entries()) {
    if (over(item)) continue
    const spent = now - documents.since - startOf(i)
    if (spent < 0) continue
    item.state = 'testing'
    item.step = Math.min(item.steps, Math.floor(spent / (pace.get(documents) ?? takes)))
    if (item.step < item.steps) continue
    const draft = a.documents!.drafts.find((s) => s.name === item.name)
    // Every third one shows no gain, so that both results can be seen.
    const skills = a.policy.skills ?? []
    const fits =
      skills.length < maxSkills &&
      (skills.length !== maxSkills021 || a.settings.allowMoreSkills) &&
      (!documents.auto || skills.filter((s) => s.auto).length < maxOwnSkills)
    const helps = i % 3 !== 2 && (fits || skills.some((s) => s.name === item.name))
    Object.assign(item, { before: helps ? 0.44 : 0.67, after: helps ? 0.89 : 0.67 })
    item.state = helps ? 'added' : 'same'
    const same = { tasks: 3, with: 0.67, without: 0.67, trigger: 1, at: now, client: documents.client }
    const old = !draft && a.policy.skills?.find((s) => s.name === item.name)
    if (old && (helps || !old.auto)) item.state = 'kept'
    else if (old) {
      item.state = 'stopped'
      step(a, save, documents)
      a.policy.skills = a.policy.skills!.filter((s) => s !== old)
      a.documents!.drafts.push({ ...old, test: same })
      stopped++
    }
    if (!draft) continue
    if (helps) {
      addSample(a, draft, save, documents)
      a.documents!.drafts = a.documents!.drafts.filter((s) => s !== draft)
      added++
    } else draft.test = same
  }
  if (added + stopped && documents.auto) note(a, 'growDocuments', `+${added} ~0 -${stopped}`)
  if (!documents.items.every(over)) return
  documents.ended = Date.now()
  endRun(opOf.documents, a.id)
}
