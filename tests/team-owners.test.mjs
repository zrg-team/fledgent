import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

// Use the board's real parser, writer and refresh with its in-memory demo storage.
const { outputFiles } = await build({
  stdin: {
    contents: [
      "export { loadLocale } from '@fledgent/i18n'",
      "export { sampleQuestions } from '../demo/teamQuestions'",
      "export { listedRuns, rowsOfRun } from '../demo/runs'",
      "export { blank, previous, runOf, resolve, withSessionKeys, linkStep, stepSession } from './tasks/model'",
      "export { Folder, nextTaskName } from './tasks/store'",
      "export { assignMembers, renameMember } from './tasks/owners'",
      "export { assignedMember } from './terminals/assignment'",
      "export { daysOf, doneOf } from './terminals/days'",
      "export { liveRows } from './terminals/list'",
      "export { queuedAnswers, withMembers } from './running/team'",
      "export { answerText, mentions, plan, suggestions, threads, vote, voters } from './team/questionModel'",
    ].join('\n'),
    resolveDir: 'apps/ui/src/features',
    loader: 'ts',
  },
  plugins: [
    {
      name: 'in-memory-task-folder',
      setup(build) {
        build.onResolve({ filter: /^(\.\.\/\.\.\/services\/api|\.\/location)$/ }, ({ path }) => ({
          path,
          namespace: 'sample',
        }))
        build.onLoad({ filter: /.*/, namespace: 'sample' }, () => ({
          contents:
            "export const demo = true, workFiles = {}, useTaskLocation = () => undefined, locationOf = () => ({ location:{mode:'project'}, path:'.tasks' })",
        }))
      },
    },
  ],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  write: false,
})
const {
  sampleQuestions,
  listedRuns,
  rowsOfRun,
  loadLocale,
  blank,
  previous,
  runOf,
  resolve,
  withSessionKeys,
  linkStep,
  stepSession,
  Folder,
  nextTaskName,
  assignMembers,
  renameMember,
  assignedMember,
  daysOf,
  doneOf,
  liveRows,
  queuedAnswers,
  withMembers,
  answerText,
  mentions,
  plan,
  suggestions,
  threads,
  vote,
  voters,
} = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)

const members = [
  { id: 'm-lens', name: 'Lens' },
  { id: 'm-rivet', name: 'Rivet' },
]
const run = { client: 'codex', id: 'run-1', key: 'session1', title: 'Check files', at: 1000 }
const task = (name, owners, state = 'in-progress') => ({
  ...blank(name, state),
  title: 'Project reports',
  owners,
  runs: [run],
  tags: ['reports'],
  checks: [{ text: 'Reopen', ok: false }],
})

test('member removal and undo preserve co-owners, status, history and later edits across reloads', async () => {
  const tasks = new Folder('shop', 'tasks')
  await tasks.load()
  tasks.setColumns([...tasks.columns, { id: 'shipped', stage: 'done', title: 'Shipped' }])
  const first = task('t-001.md', ['Rivet'])
  const shared = task('t-002.md', ['You', 'rivet', 'claude'])
  const done = task('t-003.md', ['Rivet'], 'shipped')
  for (const item of [first, shared, done]) tasks.put(item, true)
  const undo = renameMember(tasks, 'Rivet')
  await tasks.load(true)
  const single = tasks.get(first.name),
    both = tasks.get(shared.name)
  assert.deepEqual(single.owners, [])
  assert.deepEqual(both.owners, ['You', 'claude'])
  assert.deepEqual(both.runs, [run])
  assert.equal(both.state, shared.state)
  assert.deepEqual(tasks.get(done.name).owners, ['Rivet'])
  tasks.put({ ...both, title: 'Edited after removal', owners: [...both.owners, 'Lens'] }, true)
  undo()
  await tasks.load(true)
  assert.deepEqual(tasks.get(first.name).owners, ['Rivet'])
  const restored = tasks.get(shared.name)
  assert.deepEqual(restored.owners, ['You', 'rivet', 'claude', 'Lens'])
  assert.equal(restored.title, 'Edited after removal')
  assert.deepEqual(restored.checks, shared.checks)
  assert.deepEqual(restored.runs, shared.runs)
  assert.equal(nextTaskName(tasks), 't-004.md')
})

test('batch assignment never launches a session or changes who owned a finished task', async () => {
  const tasks = new Folder('office', 'tasks')
  await tasks.load()
  const first = task('t-001.md', ['You'], 'none')
  const second = task('t-002.md', ['Lens'])
  const done = task('t-003.md', ['opencode'], 'done')
  for (const item of [first, second, done]) tasks.put(item, true)
  const undo = assignMembers(tasks, [
    { task: first.name, member: 'Rivet' },
    { task: first.name, member: 'rivet' },
    { task: second.name, member: 'Rivet' },
    { task: done.name, member: 'Rivet' },
  ])
  await tasks.load(true)
  assert.deepEqual(tasks.get(first.name).owners, ['You', 'Rivet'])
  assert.deepEqual(tasks.get(second.name).owners, ['Lens', 'Rivet'])
  assert.deepEqual(tasks.get(done.name).owners, ['opencode'])
  assert.equal(tasks.get(first.name).state, 'none')
  assert.deepEqual(tasks.get(second.name).runs, [run])
  const undoRename = renameMember(tasks, 'RIVET', 'Nimbus')
  await tasks.load(true)
  assert.deepEqual(tasks.get(second.name).owners, ['Lens', 'Nimbus'])
  undoRename()
  undo()
  await tasks.load(true)
  assert.deepEqual(tasks.get(first.name).owners, first.owners)
  assert.deepEqual(tasks.get(second.name).owners, second.owners)
})

test('the first assigned member takes precedence in New session, irrespective of case or co-owners', () => {
  assert.equal(assignedMember(['You', 'codex', 'rIVet', 'Lens'], members), members[1])
  assert.equal(assignedMember(['You', 'codex', 'Former'], members), undefined)
})

test('a member session stays linked to its task and checklist when its key appears and the owner changes', async () => {
  const tasks = new Folder('linked', 'tasks')
  await tasks.load()
  const original = task('t-013.md', ['You', 'Rivet'])
  const terminal = {
    id: 'session1',
    client: 'codex',
    member: 'm-rivet',
    memberName: 'Rivet',
    since: 1,
  }
  const pending = runOf(terminal)
  tasks.put({ ...original, ...linkStep(original, 0, pending) }, true)
  const live = runOf({ ...terminal, resume: 'final' })
  const linked = tasks.get(original.name)
  tasks.put(withSessionKeys(linked, [live, ...original.runs]), true)
  renameMember(tasks, 'Rivet', 'Weld')
  await tasks.load(true)
  const saved = tasks.get(original.name)
  assert.deepEqual(saved.owners, ['You', 'Weld'])
  assert.equal(saved.checks[0].session, stepSession(live))
  const stored = { client: 'codex', key: 'final', member: 'm-rivet', memberName: 'Rivet', used: 8 }
  const source = resolve([{ ...previous(stored), stored }], saved.runs[0])
  assert.equal(source.stored.member, 'm-rivet')
  assert.equal(source.stored.memberName, 'Rivet')
  assert.equal(
    assignedMember(saved.owners, [{ id: 'm-rivet', name: 'Weld' }]).id,
    source.stored.member,
  )
})

test('history keeps replies and rounds with their question, even across days and duplicate prompts', () => {
  const now = new Date(2026, 11, 31, 15).getTime()
  const answer = (id, question, agent = 'shop', at = now) => ({
    id,
    agent,
    title: 'Should we ship?',
    client: 'codex',
    ended: { at },
    memberName: 'Lens',
    run: { question, round: id, op: 'teamAsk' },
  })
  const rows = [
    answer('a', 'one'),
    answer('b', 'two'),
    answer('c', 'one', 'other-project'),
    answer('d', 'one', 'shop', now - 86400000),
    { ...answer('e', 'one'), run: undefined },
  ]
  const done = doneOf(rows, [], ['lens'], new Map())
  const days = daysOf(done, true, now)
  assert.equal(days.length, 1)
  assert.equal(days[0].count, 5)
  assert.deepEqual(
    days[0].stacks.map((s) => s.map((x) => x.key)),
    [['a', 'd'], ['b'], ['c'], ['e']],
  )
  assert.equal(daysOf(done, false, now).length, 2)
})

test('running and Sessions match a member by terminal ID first, then client key, and exclude skipped users', () => {
  const member = { member: 'm-rivet', memberName: 'Original', agent: 'shop', client: 'codex' }
  const terminals = [
    { ...member, id: 'active', resume: 'abc', since: 1, look: { state: 'working', since: 1 } },
    { ...member, id: 'other', agent: 'other', resume: 'abc' },
  ]
  const live = liveRows({
    list: terminals.slice(0, 1),
    outside: [],
    names: new Map(),
    closed: new Set(),
    opened: new Set(),
    fresh: new Set(),
    words: ['original'],
    tab: 'here',
    only: 'shop',
  })
  assert.equal(live.find((row) => row.kind === 'here').key, 'active')
  const runs = [{ ...member, member: 'm-lens', memberName: 'Lens', id: 'answer' }]
  const sessions = [
    { terminal: 'active', client: 'codex' },
    { key: 'abc', client: 'codex' },
    { key: 'abc', client: 'claude' },
    { terminal: 'answer', client: 'codex' },
  ]
  const linked = withMembers(sessions, terminals, runs, 'shop', undefined, members)
  assert.deepEqual(
    linked.map((s) => s.memberName),
    ['Original', 'Original', undefined, 'Lens'],
  )
  assert.equal(linked[0].member, members[1])
  assert.equal(linked[2], sessions[2])
  assert.deepEqual(
    queuedAnswers([
      {
        answers: [
          { state: 'queued', name: 'Lens' },
          { state: 'skipped', name: 'Rivet' },
          { state: 'done', name: 'Guide' },
        ],
      },
    ]),
    ['Lens'],
  )
})

test('recipients support literal multilingual names and quote only available clients', () => {
  const team = [
    ...members,
    { id: 'a', name: 'Ánh', client: 'claude' },
    { id: 'b', name: 'Ánh Kim', client: 'opencode' },
    { id: 'c', name: 'A[B]' },
    { id: 'd', name: 'Lens+' },
  ]
  const project = { client: 'codex', available: { codex: true, claude: false, opencode: true } }
  assert.deepEqual(mentions('dev@Lens.org @Rivet2 @ÁNH KIM, @Ánh! @A[B] @A[B] @Lens+', team), [
    'b',
    'a',
    'c',
    'd',
  ])
  const selected = plan(project, team, ['a', 'b', 'm-lens', 'missing'])
  assert.equal(selected.count, 2)
  assert.deepEqual(
    selected.skipped.map((m) => m.name),
    ['Ánh'],
  )
  assert.equal(plan(project, team, ['a']).count, 0)
  assert.equal(plan(project, team, []).count, 0)
  assert.equal(plan(project, team).count, 5)
})

test('only exact first-line votes from completed answers contribute to the totals', () => {
  const done = (text) => ({ state: 'done', text })
  const yes = done('YES\r\nAll checks passed.\r\nTry a small rollout.')
  const no = done('NO\nNeeds a backup.')
  const other = done('DEPENDS\nCheck the owner.')
  const unknown = done('No, the timeline is too short.')
  const unfinished = ['working', 'failed', 'skipped', 'stopped', 'queued'].map((state) => ({
    text: 'YES',
    state,
  }))
  assert.deepEqual(voters([yes, no, other, unknown, done('This is true.\nYES'), ...unfinished]), {
    YES: [yes],
    NO: [no],
    DEPENDS: [other],
  })
  assert.equal(vote(unknown), undefined)
  assert.equal(answerText(unknown).heading, unknown.text)
  assert.deepEqual(answerText(yes), { heading: 'All checks passed.', body: 'Try a small rollout.' })
})

test('history keeps later rounds with their root and suggests only explicit task bullets', () => {
  const history = threads([
    { id: 's', parent: 'a', at: 5, mode: 'summary' },
    { id: 'p', at: 4, mode: 'describe' },
    { id: 'b', at: 3, mode: 'ask' },
    { id: 'd', parent: 'a', at: 2, mode: 'discuss' },
    { id: 'a', at: 1, mode: 'ask' },
  ])
  assert.deepEqual([...history.keys()], ['a', 'b'])
  assert.deepEqual(
    history.get('a').map((r) => r.id),
    ['a', 'd', 's'],
  )
  assert.deepEqual(
    suggestions('We agree.\n• **Add tests**\n- [ ] Update docs\n1. Update docs\nProceed?'),
    ['Add tests', 'Update docs'],
  )
  assert.deepEqual(suggestions('We disagree. The final decision is yours.'), [])
})

test('demo answers use samples, record sessions per member and remove a question with its follow-ups', async () => {
  await Promise.all([loadLocale('en'), loadLocale('vi')])
  const id = 'demo-test'
  const members = ['builder', 'reviewer', 'tester', 'writer'].map((role) => ({
    id: role,
    name: role.toUpperCase(),
    role,
    prompt: 'private',
  }))
  const book = { members, questions: [] }
  const ask = {
    op: 'teamAsk',
    key: 'q-one',
    id,
    mode: 'ask',
    locale: 'en',
    members: members.map((m) => m.id),
    skipped: ['writer'],
    text: 'Is the search ready?',
  }
  const sessions = () => listedRuns().filter((s) => s.agent === id)
  book.questions = sampleQuestions(ask, book, 'opencode')
  const first = book.questions[0]
  assert.ok(first.answers.every((a) => !vote(a)))
  assert.equal(new Set(first.answers.slice(0, 3).map((a) => a.text)).size, 3)
  assert.equal(first.answers[3].state, 'skipped')
  assert.equal(sessions().length, 3)
  assert.equal(sessions()[0].client, 'opencode')
  assert.equal(sessions()[0].run.member, first.answers[0].member)
  const rows = rowsOfRun(first.answers[0].run)
  assert.equal(rows[1].text, first.answers[0].text)
  assert.match(rows[1].text, /small group first/)
  assert.doesNotMatch(rows[1].text, /private/)
  book.questions = sampleQuestions(
    { ...ask, key: 'q-two', mode: 'discuss', parent: 'q-one' },
    book,
    'opencode',
  )
  assert.equal(sessions().length, 3)
  assert.deepEqual(
    book.questions[0].answers.map((a) => a.run),
    first.answers.map((a) => a.run),
  )
  assert.equal(rowsOfRun(first.answers[0].run).length, 4)
  assert.equal(sessions().at(-1).run.question, 'q-one')
  assert.equal(sessions().at(-1).run.round, 'q-two')
  book.questions = sampleQuestions(
    { ...ask, key: 'q-three', members: ['reviewer'], mode: 'summary', parent: 'q-one' },
    book,
    'opencode',
  )
  assert.equal(sessions().length, 3)
  assert.equal(sessions()[1].run.asked.length, 3)
  assert.equal(suggestions(book.questions[0].answers[0].text).length, 3)
  book.questions = sampleQuestions(
    { ...ask, key: 'q-four', members: [], mode: 'describe', locale: 'vi', text: 'QA' },
    book,
  )
  assert.match(book.questions[0].answers[0].text, /Chỉ dẫn mẫu cho QA/)
  assert.equal(threads(book.questions).size, 1)
  book.questions = sampleQuestions({ op: 'teamForget', id, key: 'q-one' }, book)
  assert.deepEqual(
    book.questions.map((q) => q.id),
    ['q-four'],
  )
  assert.deepEqual(
    sessions().map((x) => x.run.round),
    ['q-four'],
  )
})
