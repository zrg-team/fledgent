import type {
  AgentTerminal,
  LiveQuestion,
  LiveRun,
  TeamAnswer,
  TeamQuestion,
  TerminalPage,
  ViewRow,
} from '@fledgent/contracts'

/** `from` is when it is asked, after the start of its run. */
type Question = { about?: string; text: string; says: string; from: number; takes: number }
type Run = Pick<
  LiveRun,
  | 'id'
  | 'op'
  | 'agent'
  | 'client'
  | 'auto'
  | 'since'
  | 'ended'
  | 'member'
  | 'memberName'
  | 'question'
  | 'round'
  | 'title'
> & {
  questions: Question[]
  /** Ends the work that it is part of. */
  stop: () => void
}

const json = (value: unknown) => '```json\n' + JSON.stringify(value, null, 2) + '\n```'

/** Compares notes, and then looks at what came of it once more. */
export function comparison(takes: number): Question[] {
  const first = takes * 0.6
  const changes = [
    { kind: 'merge', notes: [2, 10], reason: '{{tidyText.mergeWhy}}' },
    { kind: 'update', notes: [21], reason: '{{tidyText.updateWhy}}' },
  ]
  return [
    { text: '{{demo.runCompare}}', says: json({ changes }), from: 0, takes: first },
    { text: '{{demo.runCheck}}', says: json({ right: [1, 2] }), from: first, takes: takes - first },
  ]
}
const checks = ['{{demo.reviewLint}}', '{{demo.draftTests}}']
/** Three of them go on at the same time. `at` and `for` count answers. */
const parts = [
  {
    at: 0,
    for: 1,
    text: '{{demo.runTasks}}',
    says: { tasks: [{ task: '{{demo.runTask}}', checks }] },
  },
  { at: 1, for: 1, text: '{{demo.runTask}}', says: { answers: ['`pnpm test`'] } },
  {
    ...{ at: 1, for: 2, text: '{{demo.runHelped}}\n\n{{demo.runTask}}' },
    says: { answers: ['{{demo.runAnswer}}'] },
  },
  {
    ...{ at: 1, for: 3, text: '{{demo.runChoose}}' },
    says: { skills: ['doc-mobile', 'doc-review', 'none'] },
  },
  {
    ...{ at: 4, for: 1, text: '{{demo.runJudge}}' },
    says: { results: [{ x: [false, true], y: [true, true] }] },
  },
]
/** What it takes to test one skill. An answer comes every `pace` milliseconds. */
export const skillTest = (about: string, pace: number, from = 0): Question[] =>
  parts.map(({ at, for: takes, text, says }) => ({
    ...{ about, text, says: json(says), from: from + at * pace, takes: takes * pace },
  }))
/** The work of earlier sessions, asked for again. */
export const replays = (requests: string[], count: number, takes: number): Question[] =>
  Array.from({ length: count }, (_, i) => {
    const text = requests[i % requests.length]!
    return { about: text, text, says: '`pnpm test`', takes, from: i * takes }
  })

const load = { cpu: 1.8, memory: 214e6, count: 2, threads: 41 }
const newId = () => 'f' + (++last).toString(16).padStart(15, '0')
const some = Date.now() - 34 * 60000
let last = 0
/** The agent has tested two skills by itself, some time ago. */
let runs: Run[] = [
  {
    ...{ id: newId(), op: 'testDrafts', agent: 'demo-0', client: 'claude', auto: true },
    ...{ since: some, ended: { at: some + 214000, how: 'done' }, stop() {} },
    questions: [
      ...skillTest('{{demo.apiTitle}}', 21400),
      ...skillTest('{{demo.reviewTitle}}', 21400, 107000),
    ],
  },
]

/** Sample replies appear in Sessions as soon as they appear on the Team page. */
export function sampleAnswer(agent: string, round: TeamQuestion, answer: TeamAnswer) {
  const { text, parent } = round
  const at = answer.at ?? round.at
  const previous =
    parent &&
    runs.find(
      (r) =>
        r.op === 'teamAsk' &&
        r.agent === agent &&
        r.question === parent &&
        r.member === answer.member &&
        r.client === answer.client,
    )
  const turn = { about: answer.name, text, says: answer.text ?? '', from: 0, takes: 1 }
  if (previous) {
    previous.questions.push({ ...turn, from: Math.max(0, at - previous.since - 1) })
    previous.round = round.id
    previous.title = text
    previous.memberName = answer.name
    previous.ended = { at, how: 'done' }
    return previous.id
  }
  const id = newId()
  runs.push({
    id,
    op: 'teamAsk',
    agent,
    client: answer.client,
    auto: false,
    since: at - 1,
    ended: { at, how: 'done' },
    member: answer.member,
    memberName: answer.name,
    question: parent ?? round.id,
    round: round.id,
    title: text,
    questions: [turn],
    stop() {},
  })
  return id
}

/** A client gets work. Its questions and answers come with the time. */
export const beginRun = (run: Omit<Run, 'id' | 'since' | 'ended'>) =>
  runs.push({ ...run, id: newId(), since: Date.now(), ended: null })
/** Of each kind only the last one stays, as in the app. */
export function endRun(op: LiveRun['op'], agent: string | null, how: 'done' | 'stopped' = 'done') {
  const run = runs.find((r) => !r.ended && r.op === op && r.agent === agent)
  if (!run) return
  run.ended = { at: Date.now(), how }
  runs = runs.filter((r) => r === run || !r.ended || r.op !== op || r.agent !== agent)
}
/** The questions that were asked until now. */
function askedIn({ since, ended, questions }: Run): LiveQuestion[] {
  const spent = (ended?.at ?? Date.now()) - since
  return questions.flatMap(({ about = null, from, takes }, i): LiveQuestion[] => {
    if (from > spent) return []
    const at = since + from,
      over = from + takes <= spent
    return [
      {
        ...{ id: String(i + 1), about, since: at, ended: over ? at + takes : null, failed: false },
        load: over || ended ? null : load,
      },
    ]
  })
}
function shown(run: Run): LiveRun {
  const { questions, stop: _, ...about } = run
  const none = { cpu: 0, memory: 0, count: 0, threads: 0 }
  return { ...about, of: questions.length, asked: askedIn(run), load: run.ended ? none : load }
}
/** Those that go on. */
export const openRuns = () => runs.filter((run) => !run.ended).map(shown)
/** How many answers there are, and how many there will be. */
export function answersOf(op: LiveRun['op']) {
  const all = openRuns().filter((run) => run.op === op)
  return {
    step: all.flatMap((run) => run.asked).filter((q) => q.ended).length,
    steps: all.reduce((n, run) => n + run.of, 0),
  }
}
/** All of them, as Terminals has them. */
export const listedRuns = (): AgentTerminal[] =>
  runs.map(shown).map((run) => {
    const { id, agent, client, since, ended } = run,
      stopped = ended?.how === 'stopped'
    return {
      ...{ id, agent: agent ?? '', client, since, run },
      ...(ended && { ended: { at: ended.at, code: 0, ...(stopped && { stopped }) } }),
    }
  })

/** What was asked and answered in it, or in one of its questions. */
export function rowsOfRun(id: string, task?: string): ViewRow[] | undefined {
  const run = runs.find((r) => r.id === id)
  if (!run) return
  const said = askedIn(run).flatMap((q, i) => {
    const { text, says } = run.questions[i]!
    if (task && q.id !== task) return []
    const ask = { id: q.id, at: q.since, kind: 'ask' as const, text }
    return q.ended ? [ask, { id: q.id, at: q.ended, kind: 'say' as const, text: says }] : [ask]
  })
  return said.map((row, place) => ({ ...row, place }))
}
export function pageOfRun(
  id: string,
  task: string | undefined,
  from: number,
): TerminalPage | undefined {
  const rows = rowsOfRun(id, task)
  if (!rows) return
  const to = rows.length
  return { from, to, more: false, start: from, end: to, rows: rows.slice(from) }
}
/** Answers whether there is such a run. */
export function stopRun(id: string) {
  const run = runs.find((r) => r.id === id)
  if (run && !run.ended) {
    endRun(run.op, run.agent, 'stopped')
    run.stop()
  }
  return !!run
}
export function dropRun(id: string) {
  const known = stopRun(id)
  runs = runs.filter((run) => run.id !== id)
  return known
}
/** A project was deleted, and its runs with it. */
export function dropRuns(agent: string) {
  for (const run of runs) if (run.agent === agent) dropRun(run.id)
}
