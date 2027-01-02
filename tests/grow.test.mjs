// Learning without questions: skills follow sessions, files and folders.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { DatabaseSync } from 'node:sqlite'
import { build } from 'esbuild'
import { standIn } from './codex.mjs'
import { oldProfiles } from './profiles.mjs'
import { program, remove } from './program.mjs'

const clientFile = /^(?:claude|codex|opencode)(?:\.exe|\.cmd)?$/i
/** The real clients must never answer a test. */
const safePath = (process.env.PATH ?? '')
  .split(path.delimiter)
  .filter((dir) => {
    try {
      return !fs.readdirSync(dir).some((name) => clientFile.test(name))
    } catch {
      return false
    }
  })
  .join(path.delimiter)

function setup(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'ra-grow-')))
  t.after(() => remove(base))
  const dir = (...p) => {
    const d = path.join(base, ...p)
    fs.mkdirSync(d, { recursive: true })
    return d
  }
  const root = dir('repo'),
    env = {
      ...process.env,
      PATH: safePath,
      FLEDGENT_HOME: dir('db'),
      CLAUDE_CONFIG_DIR: dir('claude'),
      CODEX_HOME: dir('codex'),
      XDG_CONFIG_HOME: dir('cfg'),
      OPENCODE_DB: path.join(base, 'opencode.db'),
      OPENCODE_CONFIG: '',
      OPENCODE_CONFIG_CONTENT: '',
    }
  // Windows spells it "Path", and both would be passed on.
  for (const key of Object.keys(env)) if (key !== 'PATH' && /^path$/i.test(key)) delete env[key]
  const raw = (...args) => spawnSync(program, args, { cwd: root, env, encoding: 'utf8', timeout: 30000 })
  const ok = (...args) => {
    const r = raw(...args)
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout)
  }
  const write = (name, text) => {
    const file = path.resolve(root, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
    return file
  }
  /** One Claude Code session that asks for something and runs a check. */
  const session = (
    id,
    text,
    { cmd = 'pnpm test', at = '2026-12-01T10:00:00.000Z', pass = true } = {},
  ) => {
    const line = (type, content) => ({
      type,
      sessionId: id,
      cwd: root,
      timestamp: at,
      message: { role: type, content },
    })
    const rows = [
      line('user', text),
      line('assistant', [{ type: 'tool_use', id: 'c', name: 'Bash', input: { command: cmd } }]),
      line('user', [{ type: 'tool_result', tool_use_id: 'c', content: 'done', is_error: !pass }]),
    ]
    const file = path.join(dir('claude', 'projects', 'repo'), id + '.jsonl')
    fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n')
  }
  ok('init', '--name', 'grower', '--client', 'claude')
  /** Puts the stand-in client on the PATH. */
  const client = (options) => {
    standIn(dir('bin'), options)
    env.PATH = path.join(base, 'bin') + path.delimiter + safePath
  }
  /** Turns it on without the background process, so each step of a test can be checked. */
  const grow = (what) => still('grow', what, 'on')
  const still = (...args) => {
    const db = new DatabaseSync(path.join(env.FLEDGENT_HOME, 'agents.db'), { timeout: 8000 })
    // Before the command, or the process could already test something on a busy computer.
    db.exec(
      "CREATE TRIGGER still AFTER INSERT ON workers BEGIN UPDATE workers SET generation='none'; END",
    )
    ok(...args)
    db.exec('DROP TRIGGER still')
    db.close()
  }
  /** Reads the documents and lets the background process test what is new, until `done`. */
  const learn = async (done = () => true) => {
    const db = new DatabaseSync(path.join(env.FLEDGENT_HOME, 'agents.db'), { timeout: 8000 })
    const turn = randomBytes(16).toString('hex')
    ok('docs', 'read')
    const { id } = state()
    db.prepare('INSERT OR REPLACE INTO workers VALUES(?,?,?)').run(id, turn, 0)
    const quiet = () => {
      const {
        documents: d,
        grow: g,
        policy,
      } = JSON.parse(db.prepare('SELECT body FROM agents').get().body)
      const { items, ended } = run() ?? { ended: 1 }
      if (!ended || items?.some((i) => i.state === 'testing')) return false
      const updates = (s) => policy.skills?.some((x) => x.name === s.name)
      const free = 11 - (policy.skills?.length ?? 0) > 0
      const today = (g.tests && Date.now() - g.tests.at < 86400000 ? g.tests.count : 0) < 12
      return !!d.halted || !today || !d.drafts.some((s) => !s.test && !s.problem && (free || updates(s)))
    }
    const worker = spawn(program, ['_watch', id, turn], {
      cwd: root,
      env,
      stdio: 'ignore',
    })
    const over = new Promise((resolve) => worker.on('exit', resolve))
    for (let i = 0; i < 600 && !(quiet() && done()); i++) await sleep(100)
    assert.ok(quiet() && done(), JSON.stringify([run(), state().documents.drafts]).slice(0, 3000))
    db.close()
    worker.kill()
    await over
    return state().documents
  }
  /** The last run of tests, as the app shows it. */
  const run = (source = 'documents') => {
    const db = new DatabaseSync(path.join(env.FLEDGENT_HOME, 'agents.db'), { timeout: 8000 })
    const row = db.prepare('SELECT body FROM evaluation WHERE source=?').get(source)
    db.close()
    return row && JSON.parse(row.body)
  }
  const state = () => ok('show')
  /** The agent as it is saved. The command shows messages as text. */
  const saved = () => {
    const db = new DatabaseSync(path.join(env.FLEDGENT_HOME, 'agents.db'), { timeout: 8000 })
    const { body } = db.prepare('SELECT body FROM agents').get()
    db.close()
    return JSON.parse(body)
  }
  /** Changes the saved agent the way an older version of the app would have left it. */
  const edit = (change) => {
    const a = saved()
    change(a)
    const db = new DatabaseSync(path.join(env.FLEDGENT_HOME, 'agents.db'), { timeout: 8000 })
    db.prepare('UPDATE agents SET body=?').run(JSON.stringify(a))
    db.close()
  }
  const bodies = () => Object.fromEntries((state().policy.skills ?? []).map((s) => [s.name, s.body]))
  return {
    base,
    root,
    env,
    dir,
    raw,
    ok,
    grow,
    still,
    learn,
    write,
    session,
    state,
    saved,
    edit,
    bodies,
    run,
    client,
  }
}
/** Reads the database, which is lighter than a command for every look. */
async function watching(t, f, run) {
  const db = new DatabaseSync(path.join(f.env.FLEDGENT_HOME, 'agents.db'), { timeout: 8000 })
  const agent = () => JSON.parse(db.prepare('SELECT body FROM agents').get().body)
  const until = async (what, done, seconds = 60) => {
    for (let i = 0; i < seconds * 5; i++) {
      if (done(agent())) return agent()
      await sleep(200)
    }
    assert.fail(
      what + ' ' + JSON.stringify({ ...agent(), undo: undefined, scan: undefined }).slice(0, 3000),
    )
  }
  try {
    await run({ agent, until, db })
  } finally {
    for (const what of ['sessions', 'documents']) f.ok('grow', what, 'off')
    db.close()
    // The worker looks every three seconds and has to close its files.
    await sleep(3600)
  }
}
const names = (a) => (a.policy.skills ?? []).map((s) => s.description).sort()
const steps = (topic, a, b) => `## ${topic}\n- Run ${a} first.\n- Never skip ${b}.\n`

test('documents are written, updated and deleted as skills without a question', async (t) => {
  const f = setup(t)
  f.client()
  f.write('docs/build.md', '# Build\n' + steps('Compile', 'the compiler', 'the linter'))
  f.write('docs/ship.md', '# Ship\n' + steps('Release', 'the smoke test', 'the changelog'))
  // Drafts that already wait are taken over.
  assert.equal(f.ok('docs', 'add', 'docs').drafts.length, 2)
  f.grow('documents')
  // Reading alone adds nothing. A client has to say that a skill helps.
  assert.equal(f.ok('docs', 'read').drafts.length, 2)
  assert.deepEqual(names(f.state()), [])
  const { rev } = f.state()
  let d = await f.learn()
  assert.deepEqual([d.drafts.length, d.halted, d.queue], [0, undefined, undefined])
  let a = f.state()
  assert.deepEqual(names(a), ['Compile · Build', 'Release · Ship'])
  // Both came from one run, so they are one step to undo.
  assert.equal(a.rev, rev + 1)
  assert.ok(a.policy.skills.every((s) => s.auto && s.proof.appliedRev === a.rev))
  assert.equal(
    a.events
      .filter((e) => e.kind === 'growDocuments')
      .map((e) => e.detail)
      .join(),
    '+2 ~0 -0',
  )
  assert.equal(a.grow.tests.count, 2)
  const run = f.run()
  assert.deepEqual([run.auto, run.client, run.ended > run.since], [true, 'codex', true])
  assert.deepEqual(
    run.items.map((i) => [i.state, i.step, i.steps, i.before, i.after]),
    [
      ['added', 5, 5, 0, 1],
      ['added', 5, 5, 0, 1],
    ],
  )
  // Update: the same skill gets the new text.
  f.write('docs/build.md', '# Build\n' + steps('Compile', 'the new compiler', 'the linter'))
  await f.learn()
  assert.match(Object.values(f.bodies()).join(), /the new compiler/)
  assert.equal(names(f.state()).length, 2)
  // The document no longer says what the skill says, and its new text does not help.
  f.write('docs/build.md', '# Build\n' + steps('Compile', 'the useless compiler', 'the linter'))
  d = await f.learn()
  assert.deepEqual(names(f.state()), ['Release · Ship'])
  f.ok('rollback')
  assert.deepEqual(names(f.state()), ['Compile · Build', 'Release · Ship'])
  assert.deepEqual(
    d.drafts.map((s) => [s.test.with, s.test.without]),
    [[0, 0]],
  )
  // Delete: with the file, its skill goes. Undo brings it back for good.
  fs.rmSync(path.join(f.root, 'docs', 'ship.md'))
  d = f.ok('docs', 'read')
  assert.equal(d.last.removed, 1)
  assert.deepEqual(names(f.state()), ['Compile · Build'])
  f.ok('rollback')
  f.ok('docs', 'read')
  assert.deepEqual(names(f.state()), ['Compile · Build', 'Release · Ship'])
})
test('a skill the user removed stays away until its text changes', async (t) => {
  const f = setup(t)
  f.client()
  f.grow('documents')
  f.write('GUIDE.md', '# Guide\n' + steps('Checks', 'the unit tests', 'a review'))
  f.ok('docs', 'add', 'GUIDE.md')
  await f.learn()
  const [skill] = f.state().policy.skills
  f.ok('remove-skill', skill.name)
  f.write('GUIDE.md', '# Guide\nA new introduction.\n' + steps('Checks', 'the unit tests', 'a review'))
  assert.deepEqual([f.ok('docs', 'read').last.changed, f.state().documents.drafts.length], [1, 0])
  f.write('GUIDE.md', '# Guide\n' + steps('Checks', 'the browser tests', 'a review'))
  await f.learn()
  assert.match(f.bodies()[skill.name], /browser tests/)
  // The same holds for an update the user takes back.
  f.write('GUIDE.md', '# Guide\n' + steps('Checks', 'the slow tests', 'a review'))
  await f.learn()
  f.ok('rollback')
  assert.match(f.bodies()[skill.name], /browser tests/)
  f.write('GUIDE.md', '# Guide\nHello.\n' + steps('Checks', 'the slow tests', 'a review'))
  await f.learn()
  assert.match(f.bodies()[skill.name], /browser tests/)
})
test('skills the user approved or asked for by topic are never deleted', async (t) => {
  const f = setup(t)
  f.client()
  const text = '# Guide\n' + steps('Checks', 'the unit tests', 'a review')
  f.write('A.md', text)
  f.write('B.md', '# Other\n' + steps('Deploy', 'the staging server', 'the backup'))
  f.ok('docs', 'add', 'A.md')
  const byHand = f
    .ok('docs', 'read', 'A.md', '--query', 'review')
    .drafts.find((s) => s.description === 'review')
  f.ok('docs', 'accept', byHand.name)
  f.grow('documents')
  f.ok('docs', 'add', 'B.md')
  await f.learn()
  assert.ok(names(f.state()).includes('Deploy · Other'))
  fs.rmSync(path.join(f.root, 'A.md'))
  fs.rmSync(path.join(f.root, 'B.md'))
  f.ok('docs', 'read')
  assert.deepEqual(names(f.state()), ['review'])
})
test('an unplugged folder keeps its skills, and a removed source takes its own away', async (t) => {
  const f = setup(t)
  f.client()
  const drive = f.dir('drive')
  f.write(
    path.join(drive, 'team', 'docs', 'ship.md'),
    '# Ship\n' + steps('Release', 'the smoke test', 'the changelog'),
  )
  f.grow('documents')
  f.ok('docs', 'add', path.join(drive, 'team', 'docs'))
  await f.learn()
  assert.equal(names(f.state()).length, 1)
  fs.renameSync(drive, drive + '-away')
  f.ok('docs', 'read')
  assert.equal(names(f.state()).length, 1)
  fs.renameSync(drive + '-away', drive)
  f.ok('docs', 'read')
  assert.equal(names(f.state()).length, 1)
  f.ok('docs', 'remove', path.join(drive, 'team', 'docs'))
  assert.equal(names(f.state()).length, 0)
})
test(
  'skills the user added are tested once, and stay whatever the test shows',
  { timeout: 120000 },
  async (t) => {
    const f = setup(t)
    const log = path.join(f.base, 'calls')
    const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').length : 0)
    f.client({ log })
    f.write('docs/build.md', '# Build\n' + steps('Compile', 'the compiler', 'the linter'))
    f.write('docs/ship.md', '# Ship\n' + steps('Release', 'the useless test', 'the changelog'))
    f.write('docs/team.md', '# Team\n' + steps('Review', 'the broken list', 'the second opinion'))
    for (const s of f.ok('docs', 'add', 'docs').drafts) f.ok('docs', 'accept', s.name)
    f.session('one', 'Run the unit tests.')
    const before = names(f.state())
    assert.equal(before.length, 3)
    // Without the permission no client is asked.
    await watching(t, f, async ({ until, agent }) => {
      f.ok('auto', 'on')
      await until('scan', (a) => a.scan.totals.claude === 1)
      assert.deepEqual([calls(), f.run()], [0, undefined])
      const { rev } = agent()
      f.ok('grow', 'documents', 'on')
      await until('test', () => f.run()?.ended && f.run().items.length === 3)
      const { items, auto } = f.run()
      assert.equal(auto, true)
      const found = Object.fromEntries(items.map((i) => [i.label, [i.state, i.before, i.after]]))
      assert.deepEqual(found, {
        Compile: ['kept', 0, 1],
        Release: ['kept', 0, 0],
        Review: ['failed', undefined, undefined],
      })
      const a = agent()
      assert.deepEqual([names(a), a.rev], [before, rev])
      assert.equal(a.grow.tests.count, 3)
      // The one without an answer waits an hour. The others have their result for good.
      assert.equal(Object.keys(a.grow.tried).length, 1)
      const used = calls()
      await sleep(7000)
      assert.deepEqual([calls(), agent().grow.tests.count], [used, 3])
      // A restart of the background process does not pay for them again either.
      f.ok('grow', 'documents', 'on')
      await until('look', (x) => x.documents.at > a.documents.at)
      await sleep(4000)
      assert.deepEqual([calls(), agent().grow.tests.count], [used, 3])
    })
  },
)
test(
  'an own skill without a gain is stopped, and stays once the user brings it back',
  { timeout: 120000 },
  async (t) => {
    const f = setup(t)
    f.client()
    f.write('docs/build.md', '# Build\n' + steps('Compile', 'the compiler', 'the linter'))
    f.write('docs/ship.md', '# Ship\n' + steps('Release', 'the useless test', 'the changelog'))
    f.ok('docs', 'add', 'docs')
    for (const s of f.state().documents.drafts) f.ok('docs', 'accept', s.name)
    // An older version of the app added skills by itself without a test.
    f.edit((a) => a.policy.skills.forEach((s) => (s.auto = true)))
    const before = names(f.state())
    assert.equal(before.length, 2)
    await watching(t, f, async ({ until, agent }) => {
      const { rev } = agent()
      f.ok('grow', 'documents', 'on')
      await until('test', () => f.run()?.ended && f.run().items.length === 2)
      const states = Object.fromEntries(f.run().items.map((i) => [i.label, i.state]))
      assert.deepEqual(states, { Compile: 'kept', Release: 'stopped' })
      const a = agent()
      const [left] = names(a)
      const gone = before.find((name) => name !== left)
      assert.deepEqual([names(a).length, a.rev], [1, rev + 1])
      // Its text and its result are still there, so the user can add it again.
      assert.deepEqual(
        a.documents.drafts.map((s) => [s.description, s.test.without, s.test.with]),
        [[gone, 0, 0]],
      )
      assert.equal(a.events.find((e) => e.kind === 'growDocuments').detail, '+0 ~0 -1')
      const profile = () =>
        fs.readFileSync(path.join(f.root, '.claude', 'agents', a.name + '.md'), 'utf8')
      oldProfiles(f.env.FLEDGENT_HOME, f.ok('show'), 'claude')
      f.ok('install', 'claude')
      assert.doesNotMatch(profile(), /useless/)
      f.ok('rollback')
      const back = agent()
      assert.deepEqual([names(back).sort(), back.documents.drafts], [before.sort(), []])
      // It has its result, so nothing asks again and nothing takes it away again.
      f.write(
        'docs/ship.md',
        fs.readFileSync(path.join(f.root, 'docs/ship.md'), 'utf8') + '\nMore text.\n',
      )
      await until('reading', (x) => x.documents.at > a.documents.at)
      await sleep(5000)
      assert.deepEqual(names(agent()).sort(), before.sort())
      assert.equal(agent().grow.tests.count, 2)
    })
  },
)
test('sessions are up to date when the agent has learned from documents', async (t) => {
  const f = setup(t)
  f.client()
  f.write('docs/build.md', '# Build\n' + steps('Compile', 'the compiler', 'the linter'))
  await watching(t, f, async ({ until }) => {
    f.ok('auto', 'on')
    await until('first look', (a) => a.settings.poll > 0)
    assert.equal(f.state().settings.interval, 3600)
    f.session('one', 'Run the unit tests.')
    // The next look at the sessions is an hour away. A new process has not looked at all.
    f.ok('grow', 'documents', 'on')
    f.ok('docs', 'add', 'docs')
    const a = await until('skill', (x) => names(x).length === 1)
    assert.equal(a.scan.totals.claude, 1)
  })
})
test(
  'the agent stops at its limits: places for skills, and tests for one day',
  { timeout: 180000 },
  async (t) => {
    const f = setup(t)
    const log = path.join(f.base, 'calls')
    f.client({ log })
    f.grow('documents')
    const topic = (i, x, word = 'step') => steps(`Topic ${i}${x}`, `${word} ${i}${x}`, `check ${i}${x}`)
    for (let i = 0; i < 4; i++)
      // One of them does not help, so it takes no place.
      f.write(
        `docs/p${i}.md`,
        ['a', 'b', 'c', 'd'].map((x) => topic(i, x, i + x === '0a' ? 'useless step' : 'step')).join(''),
      )
    // Eleven places are free, because one is kept for the sessions.
    assert.equal(f.ok('docs', 'add', 'docs').drafts.length, 11)
    await f.learn()
    // The one without a gain left its place free, so the next section takes it.
    let d = await f.learn()
    let a = f.state()
    assert.deepEqual([names(a).length, d.drafts.length, a.grow.tests.count], [11, 1, 12])
    assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').length, 12 * 5)
    // A free place is filled the next day, not at once: twelve tests are what a day allows.
    f.ok('remove-skill', a.policy.skills[0].name)
    d = await f.learn()
    assert.ok(d.drafts.some((s) => !s.test))
    assert.equal(names(f.state()).length, 10)
    const db = new DatabaseSync(path.join(f.env.FLEDGENT_HOME, 'agents.db'), { timeout: 8000 })
    db.exec(`UPDATE agents SET body=json_set(body,'$.grow.tests.at',${Date.now() - 86400000})`)
    db.close()
    await f.learn()
    a = f.state()
    assert.deepEqual([names(a).length, a.grow.tests.count], [11, 1])
  },
)
test('a client that fails stops the tests, and the reason is kept as a code', async (t) => {
  const f = setup(t)
  f.client()
  f.grow('documents')
  for (const n of [1, 2, 3, 4])
    f.write(`docs/p${n}.md`, '# Page\n' + steps(`Topic ${n}`, `the broken step ${n}`, `check ${n}`))
  f.ok('docs', 'add', 'docs')
  let d = await f.learn()
  assert.deepEqual([names(f.state()).length, d.drafts.length], [0, 4])
  assert.equal(f.saved().documents.halted.problem.code, 'clientNoReply')
  assert.deepEqual(
    f
      .saved()
      .documents.drafts.map((s) => s.problem?.code)
      .filter(Boolean),
    ['clientNoReply', 'clientNoReply'],
  )
  assert.equal(
    f.run().items.every((i) => i.state === 'failed'),
    true,
  )
  // The user can add one without a test.
  f.ok('docs', 'accept', d.drafts[0].name)
  assert.equal(names(f.state()).length, 1)
  // Without any client nothing is tried again and again.
  f.env.PATH = safePath
  f.ok('grow', 'documents', 'on')
  f.grow('documents')
  await f.learn()
  assert.equal(f.saved().documents.halted.problem.code, 'testClientMissing')
})
test(
  'the user sends drafts to the test, and those that help are added',
  { timeout: 120000 },
  async (t) => {
    const f = setup(t)
    f.client({ wait: 700 })
    f.write('docs/build.md', '# Build\n' + steps('Compile', 'the compiler', 'the linter'))
    f.write('docs/ship.md', '# Ship\n' + steps('Release', 'the useless test', 'the changelog'))
    f.write('docs/team.md', '# Team\n' + steps('Review', 'the checklist', 'the second opinion'))
    const [first] = f.ok('docs', 'add', 'docs').drafts
    assert.equal(f.raw('docs', 'test', 'nothing').status, 1)
    const until = async (done) => {
      for (let i = 0; i < 300 && !done(); i++) await sleep(200)
      assert.ok(done(), String(done))
    }
    // Nobody wants the draft any more while it is being tested, so the test ends.
    f.ok('docs', 'test', first.name)
    await until(() => f.run()?.items[0]?.state === 'testing')
    f.ok('docs', 'dismiss', first.name)
    await until(() => f.run().ended)
    assert.deepEqual([f.run().items, names(f.state())], [[], []])
    assert.ok(!f.state().documents.queue)
    // Stop leaves the drafts as they were.
    f.ok('docs', 'test')
    await until(() => !f.run().ended && f.run().items.some((i) => i.state === 'testing'))
    f.ok('docs', 'stop')
    await until(() => f.run().ended)
    assert.deepEqual([f.state().documents.drafts.length, names(f.state())], [2, []])
    const { rev } = f.state()
    f.ok('docs', 'test')
    await until(() => !f.state().documents.queue && f.run().ended)
    const a = f.state()
    assert.deepEqual([a.policy.skills.length, a.rev, a.policy.skills[0].auto], [1, rev + 1, undefined])
    // The one without a gain stays, with its result, and can still be added by hand.
    const [left] = a.documents.drafts
    assert.deepEqual([left.test.client, left.test.with, left.test.without], ['codex', 0, 0])
    assert.deepEqual(
      f
        .run()
        .items.map((i) => i.state)
        .sort(),
      ['added', 'same'],
    )
    // Tests of the user do not count as those of the agent.
    assert.equal(a.grow?.tests, undefined)
    // Whatever the client was asked can be read, with the name of the draft.
    const kept = f.dir('db', 'runs')
    const lines = (name) => fs.readFileSync(path.join(kept, name), 'utf8').trim().split('\n')
    const runs = fs.readdirSync(kept).map((name) => lines(name).map((line) => JSON.parse(line)))
    runs.sort(([x], [y]) => x.at - y.at)
    assert.deepEqual(
      runs.map((run) => [run[0].op, run[0].auto, run.at(-1).how]),
      [
        ['testDrafts', false, 'stopped'],
        ['testDrafts', false, 'stopped'],
        ['testDrafts', false, 'done'],
      ],
    )
    const last = (kind) => runs.at(-1).filter((x) => x.kind === kind)
    assert.deepEqual([...new Set(last('ask').map((x) => x.about))].sort(), ['Release', 'Review'])
    assert.deepEqual([last('ask').length, last('say').length], [10, 10])
    // Without work the background process ends.
    await until(() => {
      const db = new DatabaseSync(path.join(f.env.FLEDGENT_HOME, 'agents.db'), { timeout: 8000 })
      const { generation } = db.prepare('SELECT generation FROM workers').get()
      db.close()
      return !generation
    })
    await sleep(500)
  },
)
test('files and folders are watched', { timeout: 150000 }, async (t) => {
  const f = setup(t)
  f.client()
  f.write('docs/build.md', '# Build\n' + steps('Compile', 'the compiler', 'the linter'))
  f.ok('docs', 'add', 'docs')
  await watching(t, f, async ({ until, agent }) => {
    f.ok('grow', 'documents', 'on')
    await until('write', (a) => names(a).join() === 'Compile · Build')
    f.write('docs/more/ship.md', '# Ship\n' + steps('Release', 'the smoke test', 'the changelog'))
    await until('new file', (a) => names(a).length === 2)
    f.write('docs/build.md', '# Build\n' + steps('Compile', 'the fast compiler', 'the linter'))
    await until('update', (a) => a.policy.skills.some((s) => /fast compiler/.test(s.body)))
    fs.rmSync(path.join(f.root, 'docs', 'build.md'))
    await until('delete', (a) => names(a).join() === 'Release · Ship')
    // Without a change it stays quiet.
    const { version } = agent()
    await sleep(7000)
    assert.equal(agent().version, version)
  })
})
test('conventions from sessions are added, replaced and never taken from the user', (t) => {
  const f = setup(t)
  const rules = () =>
    f
      .state()
      .policy.rules.map((n) => n.text)
      .sort()
  const day = (n) => ({ at: `2026-12-0${n}T10:00:00.000Z` })
  f.session('one', 'Always use pnpm here.', day(1))
  f.session('two', 'Never edit the generated files.', day(2))
  f.ok('learn')
  assert.deepEqual([rules().length, f.state().pending.length], [0, 2])
  f.grow('sessions')
  f.ok('learn')
  assert.deepEqual(rules(), ['Always use pnpm here.', 'Never edit the generated files.'])
  assert.equal(f.state().pending.length, 0)
  f.session('three', 'Please use bun instead of pnpm.', day(3))
  const before = f.state().rev
  f.ok('learn')
  assert.deepEqual(rules(), ['Never edit the generated files.', 'Please use bun instead of pnpm.'])
  assert.equal(f.state().rev, before + 1)
  // The logs of old sessions are deleted by the client. What was learned stays.
  fs.rmSync(path.join(f.base, 'claude', 'projects', 'repo', 'two.jsonl'))
  f.ok('learn')
  assert.equal(rules().length, 2)
  // Undo brings the old one back as the user's own, so what goes against it has to wait.
  f.ok('rollback')
  assert.deepEqual(rules(), ['Always use pnpm here.', 'Never edit the generated files.'])
  f.session('four', 'Always use bun instead of pnpm.', day(4))
  f.ok('learn')
  assert.deepEqual(rules(), ['Always use pnpm here.', 'Never edit the generated files.'])
  assert.deepEqual(
    f.state().pending.map((n) => n.text),
    ['Always use bun instead of pnpm.'],
  )
})
test('rules from an agent and from a document need no question either, and the user has the last word', (t) => {
  const f = setup(t)
  const texts = (list) => list.map((n) => n.text).sort()
  const rules = () => texts(f.state().policy.rules)
  const note = (text) => {
    const r = spawnSync(program, ['note'], { cwd: f.root, env: f.env, input: text, encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout)
  }
  // As long as the user decides, both wait.
  f.still('auto', 'on')
  assert.deepEqual(note('Always use pnpm for tests.'), { queued: true, published: false })
  f.write('RULES.md', '- Rule: Use a stable ordering for the events.\n')
  f.ok('resource', 'RULES.md')
  assert.deepEqual([rules().length, f.state().pending.length], [0, 2])
  f.ok('adopt', f.state().pending.find((n) => n.source === 'agent').id)

  // Each switch is for its own source.
  f.grow('sessions')
  assert.deepEqual(note('Dates are always saved in UTC.'), { queued: false, published: true })
  assert.deepEqual(rules(), ['Always use pnpm for tests.', 'Dates are always saved in UTC.'])
  assert.deepEqual(texts(f.state().pending), ['Use a stable ordering for the events.'])
  const own = f.state().policy.rules.find((n) => n.text.startsWith('Dates'))
  assert.ok(own.auto && own.since > 0)
  f.grow('documents')
  f.write('MORE.md', 'Rule: Money is kept in cents.\n')
  f.ok('resource', 'MORE.md')
  assert.ok(rules().includes('Money is kept in cents.'))
  // What was known before the switch follows with the next reading.
  f.ok('learn')
  assert.ok(rules().includes('Use a stable ordering for the events.'))

  // It says the opposite of what the user approved, so it is left out until they want it.
  assert.deepEqual(note('Always use bun instead of pnpm for tests.'), { queued: true, published: false })
  assert.ok(rules().includes('Always use pnpm for tests.'))
  const [left] = f.state().pending
  const before = f.state().rev
  f.ok('adopt', left.id)
  assert.ok(!rules().includes('Always use pnpm for tests.'))
  assert.ok(rules().includes('Always use bun instead of pnpm for tests.'))
  // One step takes back both.
  assert.equal(f.state().rev, before + 1)
  f.ok('rollback')
  assert.ok(rules().includes('Always use pnpm for tests.'))
})
test(
  'a skill from sessions is tested by the client, applied, and deleted with its command',
  { timeout: 180000 },
  async (t) => {
    const f = setup(t)
    const bin = f.dir('bin'),
      log = path.join(f.base, 'calls')
    const script = `const fs=require('fs'),s=fs.readFileSync(0,'utf8');fs.appendFileSync(${JSON.stringify(log)},process.cwd()+'\\n')
const text=s.includes('actionable-feedback')?JSON.stringify([{op:'add',content:'Use pnpm test for unit checks.'}]):s.includes('Use pnpm test')?'pnpm test':'npm test'
console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text}}))
console.log(JSON.stringify({type:'turn.completed',usage:{input_tokens:9,cached_input_tokens:1,output_tokens:5}}))`
    if (process.platform === 'win32') {
      const pkg = f.dir('bin', 'node_modules', '@openai', 'codex')
      fs.writeFileSync(path.join(bin, 'codex.cmd'), '@exit 1')
      fs.writeFileSync(
        path.join(pkg, 'package.json'),
        JSON.stringify({ name: '@openai/codex', bin: { codex: 'codex.js' } }),
      )
      fs.writeFileSync(path.join(pkg, 'codex.js'), script)
    } else fs.writeFileSync(path.join(bin, 'codex'), '#!/usr/bin/env node\n' + script, { mode: 0o755 })
    f.env.PATH = bin + path.delimiter + f.env.PATH
    f.write('package.json', JSON.stringify({ scripts: { test: 'x', lint: 'x' } }))
    for (const name of ['login', 'sidebar', 'search', 'dashboard', 'export', 'storage'])
      f.session(name, `Run unit tests for the ${name} module.`)
    const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : [])
    await watching(t, f, async ({ until, agent }) => {
      f.ok('sleep', 'auto-on')
      f.ok('auto', 'on', '--interval', '3')
      await until('draft', (a) => a.trial?.state === 'waiting')
      // Without the permission nothing is sent.
      await sleep(4000)
      assert.equal(calls().length, 0)
      f.ok('grow', 'sessions', 'on')
      const a = await until('skill', (x) => x.policy.skills?.length === 1, 100)
      const [skill] = a.policy.skills
      assert.ok(skill.auto && skill.origin === 'sleep' && skill.candidate > skill.baseline)
      assert.equal(a.trial, undefined)
      assert.ok(calls().length > 6 && calls().length <= 24)
      assert.ok(calls().every((cwd) => cwd !== f.root))
      // New sessions on the same day start no other test.
      const used = calls().length
      f.session('menu', 'Run unit tests for the menu module.')
      await sleep(7000)
      assert.equal(calls().length, used)
      assert.equal(agent().trial, undefined)
      f.write('package.json', JSON.stringify({ scripts: { check: 'x' } }))
      const b = await until('delete', (x) => !x.policy.skills?.length)
      assert.deepEqual(b.policy.automatic, [])
    })
  },
)
