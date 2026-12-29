import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { build } from 'esbuild'
import { home } from './home.mjs'
import { program, remove } from './program.mjs'
function fixture(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'ra-costs-')))
  t.after(() => remove(base))
  function dir(x) {
    const p = path.join(base, x)
    fs.mkdirSync(p, { recursive: true })
    return p
  }
  const claude = dir('claude/projects'),
    codex = dir('codex/sessions'),
    root = dir('first'),
    other = dir('second')
  const env = {
    ...process.env,
    HOME: base,
    USERPROFILE: base,
    FLEDGENT_HOME: dir('state'),
    CLAUDE_CONFIG_DIR: dir('claude'),
    CODEX_HOME: dir('codex'),
    OPENCODE_DB: path.join(base, 'opencode.db'),
    FREEHAND_HOME: dir('fh'),
    XDG_CONFIG_HOME: dir('cfg'),
    OPENCODE_CONFIG: '',
  }
  function run(...args) {
    const c = spawnSync(program, args, {
      cwd: root,
      encoding: 'utf8',
      env,
    })
    assert.equal(c.status, 0, c.stderr)
    return JSON.parse(c.stdout)
  }
  const id = run('init', '--name', 'first', '--client', 'claude')
  run('init', other, '--name', 'second', '--client', 'claude')
  const rpc = (change) =>
    JSON.parse(
      spawnSync(program, ['_ask'], {
        cwd: root,
        env,
        encoding: 'utf8',
        input: JSON.stringify({ id, version: 0, ...change }),
      }).stdout,
    )
  const write = (dir, name, rows) =>
    fs.writeFileSync(path.join(dir, name + '.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n'))
  return { run, rpc, root, env, other, write, claude, codex }
}
const timestamp = '2026-08-24T10:30:00Z'
const msg = (cwd, sessionId, model, id, usage, costUSD) => ({
  timestamp,
  cwd,
  sessionId,
  type: 'assistant',
  costUSD,
  message: {
    id,
    role: 'assistant',
    model,
    content: [{ type: 'text', text: 'private conversation' }],
    usage,
  },
})
test('Claude per-message deduplication, all-agent totals, custom rates, exact model fallback, recorded USD takes precedence', (t) => {
  const { run, rpc, root, other, write, claude } = fixture(t)
  const usage = {
    input_tokens: 100,
    output_tokens: 20,
    cache_creation_input_tokens: 15,
    cache_read_input_tokens: 50,
  }
  const partial = msg(root, 'one', 'custom', 'm1', { ...usage, output_tokens: 5 })
  const complete = msg(root, 'one', 'custom', 'm1', usage)
  write(claude, 'a', [partial, complete, msg(root, 'one', 'custom', 'm2', usage, 0.75)])
  write(claude, 'copy', [complete])
  write(claude, 'b', [msg(other, 'two', 'claude-sonnet-4-6', 'm3', usage)])
  write(claude, 'ignored', [{ ...complete, isSidechain: true, sessionId: 'three' }])
  const data = run('costs')
  assert.equal(data.totals.tokens, 370)
  assert.equal(data.totals.calls, 2)
  assert.equal(data.totals.unknown, 1)
  assert.equal(data.totals.reported, 0.75)
  assert.doesNotMatch(JSON.stringify(data), /private conversation/)
  const all = run('costs', 'all')
  assert.equal(all.totals.tokens, 555)
  assert.equal(all.totals.estimated, (300 + 300 + 15 * 3.75 + 50 * 0.3) / 1e6)
  const rate = { client: 'claude', model: 'custom', input: 5, output: 20, read: 1, write: 10 }
  assert.ok(rpc({ op: 'price', rate }).ok)
  assert.equal(run('costs').totals.amount, 0.75 + 1100 / 1e6)
  assert.equal(rpc({ op: 'price', rate: { ...rate, input: -1 } }).ok, false)
  assert.ok(rpc({ op: 'price', rate, remove: true }).ok)
  assert.equal(run('costs').totals.unknown, 1)
  assert.equal(run('list').agents[0].rev, 0)
})
test('Codex cumulative counters, repeated snapshots, cache, per-model attribution and reasoning counted once', (t) => {
  const { run, root, write, codex } = fixture(t)
  const row = (input_tokens, cached_input_tokens, output_tokens) => ({
    timestamp,
    type: 'event_msg',
    payload: {
      type: 'token_count',
      info: {
        total_token_usage: {
          input_tokens,
          cached_input_tokens,
          output_tokens,
          reasoning_output_tokens: 10,
        },
      },
    },
  })
  write(codex, 'session', [
    { type: 'session_meta', timestamp, payload: { id: 'session', cwd: root } },
    { type: 'turn_context', payload: { model: 'first' } },
    row(300, 100, 100),
    row(300, 100, 100),
    { type: 'turn_context', payload: { model: 'second' } },
    row(500, 140, 140),
  ])
  const data = run('costs')
  assert.equal(data.totals.tokens, 640)
  assert.equal(data.totals.input, 360)
  assert.equal(data.totals.read, 140)
  assert.equal(data.totals.output, 140)
  assert.equal(data.totals.calls, 2)
  assert.equal(data.totals.unknown, 2)
  assert.deepEqual(
    data.reports[0].report.rows.map((r) => [r.model, r.input]),
    [
      ['first', 200],
      ['second', 160],
    ],
  )
  assert.equal(run('costs').totals.tokens, 640)
})
test('OpenCode counts a message once across joined parts, includes cache and honors recorded zero', (t) => {
  const { root, env, run } = fixture(t)
  const db = new DatabaseSync(env.OPENCODE_DB)
  db.exec(
    'CREATE TABLE session(id TEXT,directory TEXT,parent_id TEXT);CREATE TABLE message(id TEXT,session_id TEXT,data TEXT);CREATE TABLE part(message_id TEXT,session_id TEXT,data TEXT)',
  )
  db.prepare('INSERT INTO session VALUES(?,?,NULL)').run('s', root)
  for (const [id, cost] of [
    ['m1', 0.5],
    ['m2', 0],
  ]) {
    const m = {
      role: 'assistant',
      providerID: 'local',
      modelID: 'dev',
      cost,
      time: { created: Date.parse(timestamp) },
      tokens: { input: 100, output: 30, cache: { write: 5, read: 70 }, reasoning: 3 },
    }
    db.prepare('INSERT INTO message VALUES(?,?,?)').run(id, 's', JSON.stringify(m))
    for (let i = 0; i < 3; i++) db.prepare('INSERT INTO part VALUES(?,?,?)').run(id, 's', '{}')
  }
  db.close()
  const d = run('costs')
  assert.equal(d.totals.tokens, 416)
  assert.equal(d.totals.calls, 2)
  assert.equal(d.totals.reported, 0.5)
  assert.equal(d.totals.unknown, 0)
  assert.equal(d.reports[0].report.rows[0].model, 'local/dev')
})
test('global report runs from outside a repo, updates only selected scope and flags an unavailable checkout', (t) => {
  const { run, root, env, other, write, claude } = fixture(t)
  const usage = { input_tokens: 100, output_tokens: 20 }
  write(claude, 'a', [msg(root, 'one', 'custom', 'm1', usage, 0.5)])
  write(claude, 'b', [msg(other, 'two', 'custom', 'm2', usage, 0.25)])
  const global = () =>
    JSON.parse(
      spawnSync(program, ['costs', 'all'], {
        env,
        encoding: 'utf8',
        cwd: path.dirname(root),
      }).stdout,
    )
  assert.equal(global().totals.amount, 0.75)
  write(claude, 'a', [msg(root, 'one', 'custom', 'm1', usage, 1)])
  write(claude, 'b', [msg(other, 'two', 'custom', 'm2', usage, 0.75)])
  const agent = run('list').agents[1]
  const rpc = JSON.parse(
    spawnSync(program, ['_ask'], {
      env,
      encoding: 'utf8',
      input: JSON.stringify({ op: 'costScan', all: false, id: agent.id, version: agent.version }),
    }).stdout,
  )
  assert.deepEqual(
    rpc.data.agents.map((a) => a.report.rows[0].usd),
    [0.5, 0.75],
  )
  fs.renameSync(other, other + '-moved')
  const x = global()
  assert.equal(x.totals.amount, 1.75)
  assert.equal(x.reports[1].report.unavailable, true)
})
test('usage and prices of the whole computer need no agent', (t) => {
  const { root, env, write, claude } = fixture(t)
  write(claude, 'a', [msg(root, 'one', 'custom', 'm1', { input_tokens: 100, output_tokens: 20 })])
  const empty = path.join(env.HOME, 'empty')
  fs.mkdirSync(empty)
  const ask = (request) =>
    JSON.parse(
      spawnSync(program, ['_ask'], {
        env: { ...env, FLEDGENT_HOME: empty },
        encoding: 'utf8',
        input: JSON.stringify(request),
      }).stdout,
    )
  const scan = ask({ op: 'costScan', all: true })
  assert.ok(scan.ok, scan.error)
  assert.deepEqual(scan.data.agents, [])
  const rate = { client: 'claude', model: 'custom', input: 5, output: 20, read: 1, write: 10 }
  assert.ok(ask({ op: 'price', rate }).ok)
  const { data } = ask({ op: 'usage' })
  assert.deepEqual(
    data.rows.map((r) => [r.agent, path.basename(r.folder), r.input, r.usd]),
    [[undefined, 'first', 100, 900 / 1e6]],
  )
  // The app also reads by itself while an agent is open.
  write(claude, 'b', [msg(root, 'two', 'custom', 'm2', { input_tokens: 50, output_tokens: 20 })])
  assert.ok(ask({ op: 'costScan', all: true, auto: true }).ok)
  assert.equal(
    ask({ op: 'usage' }).data.rows.reduce((n, r) => n + r.input, 0),
    150,
  )
  // Only one report is wanted, so it has to be clear whose.
  assert.equal(ask({ op: 'costScan', all: false }).message.code, 'agentMissing')
})
test('every folder is counted, with sub-agents, forks and sessions started here kept apart', (t) => {
  const { rpc, run, root, write, claude, codex } = fixture(t)
  const usage = { input_tokens: 100, output_tokens: 20 }
  const elsewhere = path.join(path.dirname(root), 'not-registered')
  const call = (id, extra) => ({ ...msg(elsewhere, 'one', 'claude-opus-5-6', id, usage), ...extra })
  write(claude, 'main', [call('m1')])
  write(claude, 'agent-1', [call('m2', { isSidechain: true })])
  const tool = {
    type: 'tool_use',
    id: 't',
    name: 'mcp__fledgent__Bash',
    input: { command: 'ls' },
  }
  const started = msg(root, 'two', 'claude-opus-5-6', 'm3', usage)
  started.message.content.push(tool)
  write(claude, 'started', [started])
  const count = (input_tokens, output_tokens) => ({
    timestamp,
    type: 'event_msg',
    payload: { type: 'token_count', info: { total_token_usage: { input_tokens, output_tokens } } },
  })
  const meta = (id) => ({ type: 'session_meta', timestamp, payload: { id, cwd: root } })
  const model = { type: 'turn_context', payload: { model: 'gpt-6.3-astra' } }
  write(codex, 'parent', [meta('parent'), model, count(10, 1)])
  // The fork starts with a copy of its parent. Only what follows is new.
  write(codex, 'fork', [meta('fork'), meta('parent'), model, count(10, 1), count(30, 3)])
  run('costs')
  const { ok, data } = rpc({ op: 'usage' })
  assert.ok(ok)
  const name = path.basename(elsewhere)
  assert.deepEqual(
    data.rows
      .map((r) => [r.client, r.folder ? path.basename(r.folder) : 'first', r.part, r.calls, r.input])
      .sort(),
    [
      ['claude', 'first', 'started', 1, 100],
      ['claude', name, 'session', 1, 100],
      ['claude', name, 'subagent', 1, 100],
      ['codex', 'first', 'session', 2, 30],
    ],
  )
  assert.ok(data.rows.every((r) => r.kind === 'estimated' && r.usd > 0))
  assert.ok(data.prices.some((p) => p.model === 'gpt-6.3-astra' && p.input === 8))
  // Clients delete old logs. What they used stays in the report.
  fs.rmSync(path.join(claude, 'main.jsonl'))
  run('costs')
  assert.equal(rpc({ op: 'usage' }).data.rows.length, 4)
})
test('plan limits come from what the clients keep, without account details', (t) => {
  const { rpc, root, env, write, codex } = fixture(t)
  const resets = Date.now() + 86400000
  fs.writeFileSync(
    path.join(env.CLAUDE_CONFIG_DIR, '.claude.json'),
    JSON.stringify({
      oauthAccount: { accountUuid: 'u', planDisplayName: 'Max', emailAddress: 'private@example.com' },
      cachedUsageUtilization: {
        accountUuid: 'u',
        fetchedAtMs: Date.now(),
        utilization: {
          five_hour: null,
          limits: [{ kind: 'weekly_all', percent: 60, resets_at: new Date(resets).toISOString() }],
        },
      },
    }),
  )
  const seconds = Math.floor(Date.now() / 1000)
  write(codex, 'limits', [
    { type: 'session_meta', timestamp, payload: { id: 'limits', cwd: root } },
    {
      timestamp: new Date().toISOString(),
      type: 'event_msg',
      payload: {
        type: 'token_count',
        rate_limits: {
          plan_type: 'plus',
          primary: { used_percent: 90, window_minutes: 300, resets_at: seconds - 60 },
          secondary: { used_percent: 25, window_minutes: 10080, resets_at: seconds + 86400 },
        },
      },
    },
  ])
  const { data } = rpc({ op: 'usage' })
  const [claude, gpt, open] = data.plans
  assert.deepEqual([claude.name, claude.windows[0].used, claude.windows[0].resets], ['Max', 60, resets])
  // Six of the seven days are over.
  assert.equal(Math.round(claude.windows[0].pace.projected), 70)
  assert.deepEqual(
    gpt.windows.map((w) => [w.minutes, w.used]),
    [
      [300, null],
      [10080, 25],
    ],
  )
  assert.deepEqual([open.at, open.windows], [null, []])
  assert.doesNotMatch(JSON.stringify(data), /private@example/)
})

/**
 * Like the real one, it writes the limits into its settings only when it is asked for them. `next`
 * has what its provider says. Without that file it fails.
 */
const claudeCode = `
const fs = require('fs'), path = require('path')
const at = (name) => path.join(process.env.CLAUDE_CONFIG_DIR, name)
if (!process.argv.includes('/usage') || !process.argv.includes('--safe-mode')) process.exit(2)
fs.appendFileSync(at('asked'), '.')
if (!fs.existsSync(at('next'))) process.exit(1)
fs.writeFileSync(at('.claude.json'), settings(Date.now(), +fs.readFileSync(at('next'), 'utf8')))
`
const settings = (at, percent) =>
  JSON.stringify({
    oauthAccount: { accountUuid: 'u', planDisplayName: 'Max' },
    cachedUsageUtilization: {
      accountUuid: 'u',
      fetchedAtMs: at,
      utilization: {
        limits: [
          { kind: 'weekly_all', percent, resets_at: new Date(Date.now() + 5 * 86400000).toISOString() },
        ],
      },
    },
  })
test('looking at the limits asks a client at once, but not again and again', async (t) => {
  const w = await home(t, { claude: `const settings = ${settings}\n${claudeCode}` })
  const file = (name) => path.join(w.env.CLAUDE_CONFIG_DIR, name)
  const asked = () => (fs.existsSync(file('asked')) ? fs.readFileSync(file('asked'), 'utf8').length : 0)
  /** What the page gets: percent used, whether the client was silent, and how often it was asked. */
  async function limit(live) {
    const { plans } = await w.ask({ op: 'usage', live })
    const { windows, failed, asks } = plans.find((p) => p.client === 'claude')
    assert.ok(asks)
    return [windows[0].used, failed, asked()]
  }
  const open = () => limit(true)
  const update = () => w.ask({ op: 'costScan', all: true, live: true })
  /** Its provider now says this. */
  const next = (percent) => fs.writeFileSync(file('next'), percent)
  /** As if it had been asked that many minutes earlier. */
  function wait(minutes) {
    const db = new DatabaseSync(path.join(w.env.FLEDGENT_HOME, 'meter.db'))
    const [{ body }] = db.prepare("SELECT body FROM plan WHERE client='claude'").all()
    const plan = JSON.parse(body)
    plan.tried -= minutes * 60000
    db.prepare("UPDATE plan SET body=? WHERE client='claude'").run(JSON.stringify(plan))
    db.close()
  }
  // Somebody has looked just after the week began, and worked for a day since.
  fs.writeFileSync(file('.claude.json'), settings(Date.now() - 86400000, 0))
  w.start()
  assert.deepEqual(await limit(), [0, false, 0])
  // It does not answer. The old figures stay, and opening the page again does not start it again.
  assert.deepEqual(await open(), [0, true, 1])
  assert.deepEqual(await open(), [0, true, 1])
  next('26')
  wait(4)
  assert.deepEqual(await open(), [0, true, 1])
  wait(1)
  assert.deepEqual(await open(), [26, false, 2])
  // Its answer is new enough for whoever opens the page next. Only Update asks sooner.
  next('27')
  assert.deepEqual(await open(), [26, false, 2])
  await update()
  assert.deepEqual(await open(), [27, false, 3])
  fs.rmSync(file('next'))
  await update()
  assert.deepEqual(await open(), [27, true, 4])
})

test('old figures are never shown as what is left now', async () => {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import { createElement } from 'react'
        import { renderToStaticMarkup } from 'react-dom/server.edge'
        import { firstTexts, I18nProvider } from './i18n/I18nProvider'
        import { Plans } from './features/costs/Plans'
        export const ready = firstTexts
        export const draw = (plans, asking) =>
          renderToStaticMarkup(createElement(I18nProvider, null, createElement(Plans, { plans, asking })))
      `,
      resolveDir: 'apps/ui/src',
    },
    define: { 'navigator.languages': '["en"]' },
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    bundle: true,
    write: false,
  })
  const code = Buffer.from(outputFiles[0].contents).toString('base64')
  const { ready, draw } = await import('data:text/javascript;base64,' + code)
  await ready()
  const now = Date.now(),
    minute = 60000
  const pace = { projected: 140, runsOut: now + 3 * 1440 * minute }
  const week = {
    scope: null,
    minutes: 10080,
    used: 26,
    resets: now + 5 * 1440 * minute,
    pace,
    spent: null,
  }
  const plan = (at, more) => ({
    ...{ client: 'claude', at, name: 'max', windows: at ? [week] : [], credit: null },
    ...{ resetsLeft: null, failed: false, asks: true, tried: at, ...more },
  })
  // An open page asks every half an hour, and these figures are true enough until then.
  for (const asking of [true, false]) {
    const recent = draw([plan(now - 36 * minute)], asking)
    assert.match(recent, /74\.0% left.*Runs out around.*At this pace/)
    assert.doesNotMatch(recent, /Checking|As of/)
  }
  for (const [asking, words] of [
    [true, /74\.0% left.*Checking…/],
    [false, /74\.0% left.*As of /],
  ]) {
    const old = draw([plan(now - 1440 * minute)], asking)
    assert.match(old, words)
    // A forecast from yesterday is no forecast.
    assert.doesNotMatch(old, /Runs out around|At this pace|data-late="true"/)
  }
  const silent = draw([plan(now - 1440 * minute, { failed: true })], false)
  assert.match(silent, /As of .*Claude Code did not answer\. Its figures are from .*Select Update/)
  // It once said that there is no plan. That is no figure to go back to.
  const nothing = draw([plan(now, { windows: [], failed: true })], false)
  assert.match(nothing, /Claude Code did not answer\. Check that it is signed in/)
  // The limit started again meanwhile, so there is no figure at all.
  const again = plan(now - minute, { windows: [{ ...week, used: null, pace: null }] })
  assert.match(draw([again], true), /Checking…/)
  assert.match(draw([again], false), /Started again/)
  // Before the first question, after one without an answer, and for a client that cannot be asked.
  assert.match(draw([plan(null)], true), /Asking your clients/)
  assert.equal(draw([plan(null)], false) + draw([plan(null, { tried: now })], true), '')
  assert.equal(draw([plan(null, { asks: false })], true), '')
})

test('the limit that needs attention first is on top', async () => {
  const { outputFiles } = await build({
    entryPoints: ['apps/ui/src/features/costs/model.ts'],
    bundle: true,
    format: 'esm',
    write: false,
  })
  const code = Buffer.from(outputFiles[0].contents).toString('base64')
  const { byUrgency } = await import('data:text/javascript;base64,' + code)
  const limit = (scope, used, runsOut) => ({ scope, used, pace: runsOut ? { runsOut } : null })
  const list = [
    limit('restarted', null),
    limit('low', 2),
    limit('high', 80),
    limit('later', 30, 900),
    limit('soon', 22, 500),
    limit('full', 100),
  ]
  assert.deepEqual(
    list.sort(byUrgency).map((w) => w.scope),
    ['full', 'soon', 'later', 'high', 'low', 'restarted'],
  )
  // A subscription with only credit has no limit at all.
  assert.ok(byUrgency(undefined, list[4]) > 0)
})
