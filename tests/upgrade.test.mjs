// The app was called RepoAgent before. Its data and the logs it left behind must still work.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import { program, remove } from './program.mjs'
import { home, until } from './home.mjs'

function fixture(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'upgrade-')))
  const opened = []
  t.after(() => {
    for (const db of opened) db.close()
    remove(base)
  })
  const dir = (...items) => {
    const folder = path.join(base, ...items)
    fs.mkdirSync(folder, { recursive: true })
    return folder
  }
  const root = dir('project')
  const env = {
    ...process.env,
    HOME: base,
    USERPROFILE: base,
    CLAUDE_CONFIG_DIR: dir('claude'),
    CODEX_HOME: dir('codex'),
    XDG_CONFIG_HOME: dir('config'),
    FREEHAND_HOME: dir('freehand'),
    OPENCODE_DB: path.join(base, 'opencode.db'),
  }
  delete env.FLEDGENT_HOME
  const ok = (args, extra = {}, executable = program) => {
    const options = { cwd: root, env: { ...env, ...extra }, encoding: 'utf8', timeout: 20000 }
    const r = spawnSync(executable, args, options)
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout)
  }
  return { base, root, env, dir, ok, opened }
}

test('data from the earlier name is copied once, while an older version still has it open', async (t) => {
  const { base, root, env, dir, ok, opened } = fixture(t)
  const old = dir('.repoagent-ts')
  const agent = ok(['init', '--name', 'my-agent', '--client', 'claude'], { FLEDGENT_HOME: old })
  // This change stays in the write-ahead log, because the connection is still open.
  const open = new DatabaseSync(path.join(old, 'agents.db'))
  opened.push(open)
  open.exec(
    'PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; CREATE TABLE late(x); INSERT INTO late VALUES(7)',
  )
  const before = fs.readFileSync(path.join(old, 'agents.db'))

  const starts = Array.from({ length: 4 }, () =>
    spawn(program, ['show'], { cwd: root, env, stdio: ['ignore', 'pipe', 'inherit'] }),
  )
  const codes = await Promise.all(starts.map((p) => once(p.stdout.resume() && p, 'exit')))
  assert.deepEqual(
    codes.map(([code]) => code),
    [0, 0, 0, 0],
  )

  assert.equal(ok(['show']).id, agent)
  const copy = new DatabaseSync(path.join(base, '.fledgent', 'agents.db'), { readOnly: true })
  assert.equal(copy.prepare('SELECT x FROM late').get().x, 7)
  copy.close()
  assert.deepEqual(fs.readFileSync(path.join(old, 'agents.db')), before)
  assert.deepEqual(
    fs.readdirSync(base).filter((x) => x.startsWith('.fledgent')),
    ['.fledgent'],
  )

  // Later changes in the old folder are not copied again.
  open.exec('DELETE FROM agents')
  assert.equal(ok(['show']).id, agent)
})

test('a program that starts while another one writes to a new database waits for it', async (t) => {
  const { root, env, dir, ok, opened } = fixture(t)
  const home = dir('new')
  ok(['init', '--name', 'my-agent', '--client', 'claude'], { FLEDGENT_HOME: home })
  const writer = new DatabaseSync(path.join(home, 'agents.db'))
  opened.push(writer)
  // COMMIT may need to wait for the other connection's journal-mode check to release its read lock.
  writer.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=DELETE; BEGIN IMMEDIATE')
  const start = spawn(program, ['show'], {
    cwd: root,
    env: { ...env, FLEDGENT_HOME: home },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  const ended = once(start, 'exit')
  assert.equal(
    await Promise.race([ended, new Promise((done) => setTimeout(done, 1500, 'waits'))]),
    'waits',
  )
  writer.exec('COMMIT')
  assert.deepEqual(await ended, [0, null])
})

test('a chosen data folder is used as it is', (t) => {
  const { base, dir, ok } = fixture(t)
  ok(['init', '--name', 'my-agent', '--client', 'claude'], { FLEDGENT_HOME: dir('.repoagent-ts') })
  const chosen = { FLEDGENT_HOME: dir('chosen') }
  assert.equal(
    ok(['init', '--name', 'other-agent', '--client', 'claude'], chosen),
    ok(['show'], chosen).id,
  )
  assert.ok(!fs.existsSync(path.join(base, '.fledgent')))
})

for (const name of ['Fledgent', 'RepoAgent'])
  test(`guidance sent by ${name} is not learned as the user's words`, (t) => {
    const { root, dir, ok } = fixture(t)
    ok(['init', '--name', 'my-agent', '--client', 'claude'])
    const content = `[${name} project guidance]\nAlways use yarn here.\n[/${name}]\nAlways use pnpm here.`
    const row = {
      type: 'user',
      cwd: root,
      sessionId: 'a',
      timestamp: '2026-09-01T08:00:00Z',
      message: { content },
    }
    fs.writeFileSync(path.join(dir('claude', 'projects'), 'a.jsonl'), JSON.stringify(row) + '\n')
    assert.deepEqual(
      ok(['learn']).pending.map((x) => x.text),
      ['Always use pnpm here.'],
    )
  })

// Saved by v0.21.0 after init, resource and adopt. Only the temporary path changes.
// Set FLEDGENT_021 to a saved v0.21.0 executable to exercise both writers.
test('a saved 0.21.0 home works in both directions with another connection open', (t) => {
  const { root, dir, ok, opened } = fixture(t)
  const db = new DatabaseSync(path.join(dir('.fledgent'), 'agents.db'))
  opened.push(db)
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE agents(id TEXT PRIMARY KEY,root TEXT UNIQUE NOT NULL,body TEXT NOT NULL);
    CREATE TABLE workers(agent TEXT PRIMARY KEY REFERENCES agents(id), generation TEXT NOT NULL, pulse INTEGER NOT NULL);
    CREATE TABLE cache(agent TEXT REFERENCES agents(id),file TEXT,stamp TEXT,facts TEXT,PRIMARY KEY(agent,file));
    PRAGMA user_version=1`)
  const saved = {
    id: 'ra-4a997172f3ae8a833a372217',
    root: '',
    name: 'example',
    client: 'claude',
    rev: 1,
    version: 2,
    settings: {
      enabled: false,
      source: 'all',
      interval: 3600,
      poll: 0,
      error: '',
      freehand: false,
      onDemand: 'all',
    },
    profiles: {},
    pending: [],
    policy: {
      rules: [
        {
          id: 'ae99989fba0390b2',
          text: 'Always use tabs',
          source: 'resource',
          sessions: [],
          resource: 'rules.md',
          at: 1798833637400,
          since: 1798833637736,
        },
      ],
      checks: [],
      automatic: [],
      blocked: [],
    },
    undo: [{ rules: [], checks: [], automatic: [], blocked: [] }],
    scan: {
      totals: { claude: 0, codex: 0, opencode: 0 },
      daily: {},
      at: 0,
      missing: [],
      skipped: 0,
      limited: 0,
      children: 0,
      candidates: [],
    },
    events: [
      { at: 1798833637736, rev: 1, kind: 'adopt', detail: 'ae99989fba0390b2' },
      { at: 1798833637400, rev: 0, kind: 'resource', detail: 'rules.md · 1' },
      { at: 1798833637278, rev: 0, kind: 'create', detail: 'claude' },
    ],
  }
  saved.root = root
  db.prepare('INSERT INTO agents VALUES (?,?,?)').run(saved.id, root, JSON.stringify(saved))
  const before = ok(['show'])
  assert.deepEqual(before.policy, saved.policy)
  assert.equal(before.canUndo, true)
  // Even a home that is only opened must get the improvement. The old writer may still
  // have the previous version in memory, so it must see that its copy is stale.
  const stored = () => JSON.parse(db.prepare('SELECT body FROM agents').get().body)
  assert.deepEqual(stored().undo, [])
  assert.equal(stored().version, saved.version + 1)
  assert.equal(stored().rev, saved.rev)
  assert.deepEqual(stored().events, saved.events)
  assert.equal(ok(['show']).version, stored().version)
  assert.equal(db.prepare('SELECT count(*) AS n FROM undo').get().n, 1)
  ok(['freehand', 'on'])
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1)
  if (process.env.FLEDGENT_021) {
    const old = (...args) => ok(args, {}, process.env.FLEDGENT_021)
    assert.deepEqual(old('show').policy, saved.policy)
    assert.equal(old('revoke', saved.policy.rules[0].id).policy.rules.length, 0)
    assert.deepEqual(ok(['rollback']).policy, saved.policy)
  }
  assert.equal(ok(['rollback']).policy.rules.length, 0)
  assert.equal(ok(['show']).canUndo, false)
})

test('projects from before the files counted are moved, with a copy of the database', async (t) => {
  const w = await home(t)
  const names = ['one', 'two', 'three', 'four', 'five']
  const ids = names.map((name) => w.init(name))
  const data = (...p) => path.join(w.env.FLEDGENT_HOME, ...p)
  const files = (i, ...p) => data('projects', ids[i], 'files', ...p)
  // As 0.21.0 has left it: no files, and nothing in the database about them.
  const db = new DatabaseSync(data('agents.db'), { timeout: 8000 })
  for (const name of ['files', 'places', 'problems', 'clashes']) db.exec('DROP TABLE project_' + name)
  for (const [i, id] of ids.entries()) {
    const a = JSON.parse(db.prepare('SELECT body FROM agents WHERE id=?').get(id).body)
    const rule = { source: 'agent', sessions: [], at: 1, since: 1 }
    a.policy.rules = [{ ...rule, id: 'ae99989fba0390b' + i, text: 'Rule of ' + a.name }]
    db.prepare('UPDATE agents SET body=? WHERE id=?').run(JSON.stringify(a), id)
  }
  fs.rmSync(data('projects'), { recursive: true })
  // One of them has no place for its files.
  fs.mkdirSync(data('projects', ids[1]), { recursive: true })
  fs.writeFileSync(files(1), 'mine')

  // Two windows open at the same moment.
  w.start()
  const other = w.start()
  const text = (i) => fs.readFileSync(files(i, 'rules.md'), 'utf8')
  const moved = () => {
    const sql = "SELECT count(*) AS n FROM sqlite_master WHERE name='project_places'"
    if (!db.prepare(sql).get().n) return []
    return db.prepare('SELECT agent FROM project_places').all()
  }
  await until(() => moved().length === 4, 'four projects')
  assert.deepEqual(
    [0, 2, 3, 4].map(text),
    ['one', 'three', 'four', 'five'].map((name) => `- Rule of ${name}\n`),
  )
  const agents = (await w.ask({ op: 'list' })).agents
  assert.equal(agents.length, 5)
  const shown = await w.ask({ op: 'written', id: ids[1] })
  assert.deepEqual(shown.differences, [{ file: '', line: 0, why: 'folder' }])
  // The copy can be opened, and has everything from before.
  const days = fs.readdirSync(data('backup'))
  assert.equal(days.length, 1)
  const copy = new DatabaseSync(data('backup', days[0], 'agents.db'), { readOnly: true })
  const rules = copy
    .prepare('SELECT body FROM agents')
    .all()
    .map((row) => JSON.parse(row.body).policy.rules)
  copy.close()
  assert.deepEqual(
    rules.map((all) => all.length),
    [1, 1, 1, 1, 1],
  )
  // The last one follows as soon as there is a place.
  fs.rmSync(files(1))
  assert.deepEqual((await other.ask({ op: 'written', id: ids[1] })).differences, [])
  assert.equal(text(1), '- Rule of two\n')
  assert.equal(moved().length, 5)
  db.close()
})

test(
  '0.21.0 and the current window can work in the same home',
  { skip: !process.env.FLEDGENT_021 },
  async (t) => {
    const w = await home(t)
    const id = w.init('shared')
    const old = w.start(process.env.FLEDGENT_021)
    const current = w.start()
    const project = async (window, op = 'list', more) =>
      (await window.ask(op === 'list' ? { op } : { op, id, ...more })).agents[0]
    const change = async (window, text) => {
      const { version } = await project(window)
      await project(window, 'instructions', { text, version })
    }
    await change(current, 'First')
    await change(old, 'Second')
    await change(old, 'Third')
    await change(current, 'Fourth')
    for (const text of ['Third', 'Second', 'First', undefined]) {
      const { version, canUndo } = await project(current)
      assert.equal(canUndo, true)
      await project(current, 'rollback', { version })
      assert.equal((await project(old)).policy.instructions, text)
    }
    assert.equal((await project(current)).canUndo, false)
  },
)

test(
  'a 0.21.0 window open across the migration cannot replay stale undo',
  { skip: !process.env.FLEDGENT_021 },
  async (t) => {
    const w = await home(t)
    const old = w.start(process.env.FLEDGENT_021)
    const root = w.dir('migrate')
    const created = await old.ask({ op: 'create', root, name: 'migrate', client: 'claude' })
    const { id, version } = created.agents[0]
    const set = (version, text) => ({ op: 'instructions', id, version, text })
    const before = (await old.ask(set(version, 'First'))).agents[0]
    const current = w.start()
    const read = async () => (await current.ask({ op: 'list' })).agents[0]
    const moved = await read()
    assert.equal(moved.version, before.version + 1)
    assert.equal(moved.canUndo, true)
    assert.equal((await old.reply(set(before.version, 'Stale'))).message.code, 'versionChanged')
    await old.ask(set(moved.version, 'Second'))
    for (const expected of ['First', undefined]) {
      const { version } = await read()
      const back = (await current.ask({ op: 'rollback', id, version })).agents[0]
      assert.equal(back.policy.instructions, expected)
    }
    assert.equal((await read()).canUndo, false)
  },
)

if (process.env.FLEDGENT_TIME_LIST === '1') {
  test('time the complete list request in turns against 0.21.0', async (t) => {
    const old = process.env.FLEDGENT_021
    assert.ok(old)
    async function prepare(executable) {
      const w = await home(t)
      const created = spawnSync(old, ['init', '--name', 'seed', '--client', 'claude'], {
        cwd: w.dir('seed'),
        env: w.env,
        encoding: 'utf8',
      })
      assert.equal(created.status, 0, created.stderr)
      const db = new DatabaseSync(path.join(w.env.FLEDGENT_HOME, 'agents.db'))
      const seed = JSON.parse(db.prepare('SELECT body FROM agents').get().body)
      db.exec('DELETE FROM agents')
      const insert = db.prepare('INSERT INTO agents VALUES (?,?,?)')
      for (let i = 0; i < 12; i++) {
        const name = 'project-' + i,
          id = 'ra-' + String(i).padStart(24, '0')
        const policy = {
          ...seed.policy,
          skills: Array.from({ length: 12 }, (_, j) => ({
            name: 'skill-' + j,
            description: 'Example',
            body: 'x'.repeat(2050),
            source_trajectories: [],
            origin: 'resource',
          })),
        }
        const undo = Array.from({ length: 10 }, (_, j) => ({ ...policy, instructions: 'Step ' + j }))
        const events = Array.from({ length: 120 }, () => ({
          at: 1700000000000,
          rev: 10,
          kind: 'scan',
          detail: 'y'.repeat(130),
        }))
        const root = w.dir(name)
        insert.run(id, root, JSON.stringify({ ...seed, id, root, name, policy, undo, events }))
      }
      const window = w.start(executable)
      let seen
      for (let i = 0; i < 5; i++) {
        const data = await window.ask({ op: 'list' })
        assert.equal(data.agents.length, 12)
        assert.ok(data.agents.every((a) => a.canUndo && a.policy.skills.length === 12))
        seen = data.mark
      }
      const rows = db.prepare('SELECT body FROM agents').all()
      db.close()
      const inline = executable === old ? 10 : 0
      assert.ok(rows.every((row) => JSON.parse(row.body).undo.length === inline))
      return async (poll) => {
        const request = poll ? { op: 'list', seen } : { op: 'list' }
        const start = performance.now()
        for (let i = 0; i < 25; i++) {
          const data = await window.ask(request)
          if (poll) assert.equal(data.unchanged, true)
          else assert.equal(data.agents.length, 12)
        }
        return (performance.now() - start) / 25
      }
    }
    const runs = [await prepare(old), await prepare(program)]
    for (let round = 0; round < 10; round++) {
      for (const poll of [true, false]) {
        const times = []
        for (const index of round % 2 ? [1, 0] : [0, 1]) times[index] = await runs[index](poll)
        console.log('list-ms', round + 1, poll ? 'seen' : 'full', ...times.map((n) => n.toFixed(3)))
      }
    }
  })
}
