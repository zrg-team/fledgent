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
import { home } from './home.mjs'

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
  writer.exec('PRAGMA journal_mode=DELETE; BEGIN IMMEDIATE')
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
