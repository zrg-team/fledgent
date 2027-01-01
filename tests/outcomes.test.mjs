import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: `
      export * from './apps/ui/src/features/tasks/model'
      export * from './apps/ui/src/features/productivity/outcomes'
      export * from './apps/ui/src/features/productivity/signals'
      export * from './apps/ui/src/features/productivity/board'
      export { dayOf } from './apps/ui/src/lib/dates'
      export { daysAgo } from './apps/ui/src/lib/dates'
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'browser',
  format: 'esm',
  write: false,
})
const {
  effort,
  signals,
  readOutcomes,
  dayOf,
  activity,
  boardFile,
  boardMarkdown,
  taskMarkdown,
  blank,
  compare,
  daysAgo,
  initialColumns,
  outcome,
  readTask,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))

const run = (client, id, age = 0) => ({ client, id, at: daysAgo(age), title: id })
const task = (data, project = 'one') =>
  outcome(project, { ...blank('t-001.md', 'done'), ...data }, initialColumns)

test('shared solves count once overall and once for each linked client, even on repeat runs', () => {
  const shared = task({ runs: [run('codex', '1'), run('codex', '2'), run('claude', '1')] })
  const extra = task({ runs: [run('codex', '3'), run('codex', '3')] }, 'two')
  const unseen = task({ name: 't-002.md', owners: ['codex'] })
  const { sum, groups } = compare([shared, extra, unseen], 'client', 0)
  assert.deepEqual(sum, {
    total: 3,
    solved: 3,
    working: 0,
    linked: 2,
    single: 1,
    lists: 0,
    complete: 0,
    blocked: 0,
    shared: 1,
  })
  assert.deepEqual(
    groups.map((g) => [g.key, g.sum.solved]),
    [
      ['codex', 2],
      ['claude', 1],
      ['', 1],
    ],
  )
  assert.equal(groups[1].sum.single, 0)
  assert.equal(groups[2].sum.linked, 0)
})

test('only solved tasks with checklists provide checklist evidence, including custom Done columns', () => {
  const card = readTask({
    name: 't-002.md',
    revision: '1',
    text: '---\ntype: task\ntitle: Check\nx-fledgent-status: shipped\n---\n## Checklist\n- [x] First\n- [ ] Second\n',
  })
  const rows = [
    outcome('one', card, [{ id: 'shipped', stage: 'done' }]),
    task({ checks: [{ ok: true }] }),
    task({ name: 't-003.md', state: 'in-progress', checks: [{ ok: true }] }),
    task({ name: 't-004.md', state: 'unknown' }),
    task({ name: 't-005.md' }),
  ]
  assert.equal(rows[0].checked, 1)
  assert.equal(rows[0].steps, 2)
  assert.equal(rows[0].unchecked, 'Second')
  assert.deepEqual(compare(rows, 'project', 0).sum, {
    total: 5,
    solved: 3,
    working: 1,
    linked: 0,
    single: 0,
    lists: 2,
    complete: 1,
    blocked: 0,
    shared: 0,
  })
})

test('same-name assignees and task numbers stay local to a project, co-owners share credit', () => {
  const rows = [
    task({ owners: ['Atlas', 'You'] }),
    task({ name: 't-002.md', owners: ['atlas'] }),
    task({ owners: ['Atlas'] }, 'two'),
  ]
  const { sum, groups } = compare(rows, 'owner', 0)
  assert.equal(sum.solved, 3)
  assert.deepEqual(
    groups.map((g) => g.sum.solved),
    [2, 1, 1],
  )
  assert.deepEqual(
    compare(rows, 'project', 0).groups.map((g) => [g.key, g.sum.solved]),
    [
      ['one', 2],
      ['two', 1],
    ],
  )
})

test('the period uses local run days and preserves earlier runs when counting single-run solves', () => {
  const rows = [
    task({ runs: [run('codex', 'a', 6), run('claude', 'b', 7), run('codex', 'c', 10)] }),
    task({ name: 't-002.md', runs: [run('claude', 'd', 7)] }),
    task({ name: 't-003.md' }),
  ]
  const { sum, groups } = compare(rows, 'client', 7)
  assert.deepEqual(
    groups.map((g) => g.key),
    ['codex'],
  )
  assert.equal(sum.solved, 1)
  assert.equal(sum.single, 0)
  assert.equal(compare(rows, 'owner', 7).sum.total, 1)
  assert.equal(compare(rows, 'project', 7).sum.total, 1)
  assert.equal(compare(rows, 'client', 0).sum.total, 3)
  assert.deepEqual(compare([], 'client', 0).groups, [])
})

test('daily activity separates repeat runs and distinct tasks, with a disjoint previous period', () => {
  const rows = [
    task({
      runs: [
        run('codex', 'a'),
        run('claude', 'a'),
        run('claude', 'a'),
        run('codex', 'b', 1),
        run('codex', 'old', 7),
      ],
    }),
    task({
      name: 't-002.md',
      runs: [run('codex', 'c', 1), run('claude', 'outside', 14), run('codex', 'future', -1)],
    }),
  ]
  const { current, previous } = activity(rows, 7)
  assert.equal(current.tasks, 2)
  assert.equal(current.runs, 4)
  assert.equal(current.bars.at(-1).rows.length, 1)
  assert.equal(current.bars.at(-2).rows.length, 2)
  assert.equal(previous.runs, 1)
  assert.equal(previous.tasks, 1)
})

test('a dependency completed outside the period stays resolved, missing dependencies block open work', async () => {
  const tasks = [
    blank('t-001.md', 'done'),
    {
      ...blank('t-002.md', 'in-progress'),
      priority: 'Urgent',
      needs: ['t-001.md'],
      runs: [run('codex', 'a')],
    },
    { ...blank('t-003.md', 'todo'), needs: ['t-004.md'], runs: [run('claude', 'b')] },
  ]
  const { rows } = await readOutcomes(
    'one',
    tasks.map((task) => ({ name: task.name, text: taskMarkdown({ ...task, title: task.name }) })),
    () => false,
  )
  const all = rows.toSorted((a, b) => a.name.localeCompare(b.name))
  const { groups, sum } = compare(all, 'priority', 7)
  assert.equal(sum.blocked, 1)
  assert.deepEqual(all[1].waiting, [])
  assert.deepEqual(all[2].waiting, ['t-004.md'])
  assert.equal(groups.find((g) => g.key === 'Urgent').sum.blocked, 0)
  assert.equal(groups.find((g) => g.key === 'Medium').sum.blocked, 1)
})

const date = (ago) => dayOf(daysAgo(ago))
const counts = (passes, fails) => ({ passes, fails })
const projectScan = () => ({
  id: 'one',
  name: 'Project',
  scan: {
    at: Date.now(),
    skipped: 0,
    missing: [],
    children: 2,
    totals: { codex: 9, claude: 2 },
    daily: {
      [date(0)]: { codex: 4, claude: 2 },
      [date(6)]: { codex: 1 },
      [date(7)]: { codex: 2 },
      [date(15)]: { codex: 1 },
    },
    verification: [
      {
        client: 'codex',
        day: date(0),
        clean: 1,
        mixed: 1,
        failed: 0,
        limited: 1,
        commands: { lint: counts(2, 0), test: counts(0, 1) },
      },
      {
        client: 'claude',
        day: date(0),
        clean: 0,
        mixed: 0,
        failed: 1,
        limited: 0,
        commands: { lint: counts(0, 1) },
      },
      {
        client: 'codex',
        day: date(7),
        clean: 1,
        mixed: 0,
        failed: 0,
        limited: 0,
        commands: { test: counts(1, 0) },
      },
      {
        client: 'codex',
        day: '',
        clean: 1,
        mixed: 0,
        failed: 0,
        limited: 0,
        commands: { test: counts(1, 0) },
      },
    ],
    candidates: [],
  },
})

test('project quality without a board separates check coverage, failures, cross-folder and silent sessions', () => {
  const { total, byClient, children } = signals([projectScan()], 7)
  assert.equal(children, 2)
  assert.deepEqual(
    [
      total.sessions,
      total.eligible,
      total.checked,
      total.clean,
      total.mixed,
      total.failed,
      total.quiet,
      total.limited,
    ],
    [7, 6, 3, 1, 1, 1, 3, 1],
  )
  assert.deepEqual(
    [total.active, total.current.sessions, total.previous.sessions, total.previous.clean],
    [2, 7, 2, 1],
  )
  assert.deepEqual(total.checks, [
    { command: 'lint', passes: 2, fails: 1 },
    { command: 'test', passes: 0, fails: 1 },
  ])
  assert.deepEqual(
    byClient.map((r) => [r.client, r.sessions, r.checked, r.clean, r.failed, r.previous.sessions]),
    [
      ['codex', 5, 2, 1, 0, 2],
      ['claude', 2, 1, 0, 1, 0],
    ],
  )
  assert.equal(byClient[0].checks[0].command, 'test')
  assert.equal(byClient[1].checks[0].command, 'lint')
})

test('all time includes undated work only in totals and preserves a previous 14-day baseline', () => {
  const { total } = signals([projectScan()], 0)
  assert.deepEqual(
    [total.sessions, total.active, total.clean, total.current.sessions, total.previous.sessions],
    [11, 4, 3, 9, 1],
  )
  assert.equal(total.checks.find((c) => c.command === 'test').passes, 2)
  const combined = signals([projectScan(), projectScan()], 7).total
  assert.deepEqual([combined.sessions, combined.active, combined.bars.at(-1).clean], [14, 2, 2])
})

test('missing and legacy project scans never fabricate harness outcomes', () => {
  const old = projectScan()
  delete old.scan.verification
  old.scan.candidates = [{ command: 'test', passes: 5, fails: 3, sessions: ['codex-1'] }]
  const data = signals([old, { scan: { at: 0 } }], 0)
  assert.equal(data.unscanned, 1)
  assert.deepEqual([data.total.unknown, data.total.eligible, data.total.checks.length], [11, 0, 1])
  assert.ok(data.byClient.every((r) => r.checked === 0 && !r.checks.length))
  assert.deepEqual(signals([old], 7).total.checks, [])
  assert.equal(signals([old, projectScan()], 7).total.eligible, 6)
})

test('skill scores belong to the testing client and require finished, scored trials within the period', () => {
  const item = { state: 'same', name: 'format', before: 0, after: 0 }
  const source = projectScan()
  const trial = {
    client: 'claude',
    ended: Date.now(),
    items: [item, { ...item, state: 'failed' }, { ...item, before: undefined }],
  }
  source.evaluation = { sessions: trial, documents: { ...trial, ended: daysAgo(9) } }
  const data = signals([source], 7)
  assert.deepEqual(
    data.tests.map((t) => [t.client, t.before, t.after]),
    [['claude', 0, 0]],
  )
  trial.ended = undefined
  assert.equal(signals([source], 7).tests.length, 0)
})

test('recent effort uses measured samples and medians, preserving unsupported tool data', () => {
  const session = (client, turns, active, failed) => ({ client, work: { turns, active, failed } })
  const rows = effort([
    null,
    session('codex', 2, 100, 0),
    session('codex', 4, 200, 3),
    session('codex', 0, 900, 2),
    session('claude', 4, 0, null),
  ])
  assert.deepEqual(rows, [
    { client: 'codex', count: 2, turns: 3, active: 150, timed: 2, known: 2, failures: 1 },
    { client: 'claude', count: 1, turns: 4, active: undefined, timed: 0, known: 0, failures: 0 },
  ])
})

test('an older participant keeps a task shared even outside the selected period', () => {
  const shared = task({ runs: [run('codex', '1'), run('claude', '2', 10)] })
  const alone = task({ runs: [run('codex', '3'), run('codex', '4')] })
  const { groups } = compare([shared, alone, task({ owners: ['claude'] })], 'client', 7)
  assert.deepEqual(
    groups.map((g) => g.client),
    ['codex'],
  )
  assert.deepEqual([groups[0].solo.solved, groups[0].solo.total, groups[0].sum.shared], [1, 1, 1])
})

test('a report reads the board once, resolves later dependencies and keeps no raw task text', async () => {
  const tasks = [
    { ...blank('t-010.md', 'todo'), title: 'Review', needs: ['t-002.md', 't-999.md'] },
    { ...blank('t-001.md', 'todo'), title: 'Deliver', needs: ['t-002.md'] },
    { ...blank('t-002.md', 'accepted'), title: 'Build' },
  ]
  const columns = [...initialColumns, { id: 'accepted', stage: 'done' }]
  const files = tasks.map((task) => ({ name: task.name, text: taskMarkdown(task) }))
  files.push({ name: 't-003.md', text: 'broken' })
  files.push({
    name: boardFile,
    text: boardMarkdown(columns, undefined, new Map(), ['t-002.md', 't-010.md']),
  })
  const { rows, invalid } = await readOutcomes('one', files, () => false)
  assert.equal(invalid, true)
  assert.deepEqual(
    rows.map((r) => [r.name, r.stage, r.waiting]),
    [
      ['t-001.md', 'todo', []],
      ['t-002.md', 'done', []],
      ['t-010.md', 'todo', ['t-999.md']],
    ],
  )
  assert.ok(rows.every((r) => !('raw' in r) && !('description' in r)))
  await assert.rejects(readOutcomes('one', [{ name: boardFile, text: 'broken' }], () => false))
})

test('a large board releases the event loop and can be cancelled without partial totals', async () => {
  const files = Array.from({ length: 1000 }, (_, i) => ({
    name: 't-' + i + '.md',
    text: '---\ntype: task\ntitle: Report\nx-fledgent-status: done\n---\n',
  }))
  let cancelled = false
  queueMicrotask(() => {
    cancelled = true
  })
  assert.equal(await readOutcomes('one', files, () => cancelled), undefined)
  const result = await readOutcomes('one', files, () => false)
  assert.equal(result.rows.length, files.length)
  assert.equal(compare(result.rows, 'project', 0).sum.solved, files.length)
})

test('the run timeline preserves local midnight and period boundaries', () => {
  const times = [
    daysAgo(14),
    daysAgo(13),
    daysAgo(6) - 1,
    daysAgo(6),
    daysAgo(0) - 1,
    daysAgo(0),
    daysAgo(-1),
  ]
  const rows = times.map((at, i) => task({ runs: [{ ...run('codex', String(i)), at }] }))
  const { current, previous } = activity(rows, 7)
  assert.deepEqual(
    previous.bars.map((b) => b.runs),
    [1, 0, 0, 0, 0, 0, 1],
  )
  assert.deepEqual(
    current.bars.map((b) => b.runs),
    [1, 0, 0, 0, 0, 1, 1],
  )
})

test('a year of daily summaries across 100 projects keeps the chart bounded and totals exact', () => {
  const days = Array.from({ length: 365 }, (_, i) => date(i))
  const totals = { codex: 3650, claude: 3650, opencode: 3650 }
  const daily = Object.fromEntries(days.map((day) => [day, { codex: 10, claude: 10, opencode: 10 }]))
  const verification = days.flatMap((day) =>
    Object.keys(totals).map((client) => ({
      day,
      client,
      clean: 4,
      mixed: 1,
      limited: 1,
      failed: 1,
      commands: { test: counts(5, 1), lint: counts(2, 1) },
    })),
  )
  const projects = Array.from({ length: 100 }, (_, i) => ({
    id: String(i),
    scan: { ...projectScan().scan, totals, daily, verification },
  }))
  const { total, byClient } = signals(projects, 0)
  assert.equal(total.sessions, 1095000)
  assert.equal(total.checked, 657000)
  assert.equal(total.active, 365)
  assert.equal(total.bars.length, 14)
  assert.equal(byClient.length, 3)
  const week = signals(projects, 7).total
  assert.equal(week.sessions, 21000)
  assert.equal(week.previous.sessions, 21000)
  assert.equal(week.checks[0].fails, 2100)
  assert.equal(week.bars.length, 7)
})
