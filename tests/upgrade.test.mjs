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
  const ok = (args, extra = {}) => {
    const options = { cwd: root, env: { ...env, ...extra }, encoding: 'utf8', timeout: 20000 }
    const r = spawnSync(program, args, options)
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
  assert.equal(ok(['init', '--name', 'other-agent', '--client', 'claude'], chosen), ok(['show'], chosen).id)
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
