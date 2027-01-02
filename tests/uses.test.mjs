// How sessions use the memories of a project: read from the logs of the clients, in a home of its own.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { home, until } from './home.mjs'

const id = (n) => `aaaaaaaa-0000-4000-8000-00000000000${n}`
const note = (name) =>
  `---\nname: ${name}\ndescription: "About ${name}"\nmetadata:\n  type: project\n---\n\nText of ${name}.\n`

test('what sessions open and change is counted, in every client', { timeout: 120000 }, async (t) => {
  const w = await home(t, { claude: 'process.exit(0)', codex: 'process.exit(0)' })
  const shop = w.init('shop'),
    root = path.join(w.base, 'shop'),
    folder = 'claude/projects/' + root.replace(/[^a-zA-Z0-9]/g, '-')
  for (const name of ['prices', 'tax', 'colors', 'unused'])
    w.put(`${folder}/memory/${name}.md`, note(name))
  const file = (name) => path.join(w.base, folder, 'memory', name + '.md')
  let calls = 0
  const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString()
  /** A log of Claude Code. Each of the lists is one answer with several calls. */
  const claude = (n, days, answers) => {
    const rows = answers.map((tools) => ({
      ...{ type: 'assistant', sessionId: id(n), cwd: root, timestamp: day(days) },
      message: {
        role: 'assistant',
        content: tools.map(([name, input]) => ({ type: 'tool_use', id: 'c' + ++calls, name, input })),
      },
    }))
    return w.put(`${folder}/${id(n)}.jsonl`, rows.map((r) => JSON.stringify(r) + '\n').join(''))
  }
  const read = (name) => ['Read', { file_path: file(name) }]
  const secret = 'the secret word is heron'
  const first = claude(1, 3, [[read('prices'), read('tax')], [['Bash', { command: 'echo ' + secret }]]])
  claude(2, 2, [[read('prices'), read('tax')], [read('colors')]])
  claude(3, 2, [[read('prices')], [['Write', { file_path: file('tax'), content: secret }]]])
  const shell = `cat "${file('prices')}" "${file('tax')}"`
  w.put(
    `codex/sessions/2026/12/30/rollout-${id(4)}.jsonl`,
    [
      { type: 'session_meta', payload: { id: id(4), cwd: root } },
      {
        type: 'response_item',
        payload: {
          ...{ type: 'function_call', name: 'shell', call_id: 'x1' },
          arguments: JSON.stringify({ command: ['bash', '-lc', shell] }),
        },
      },
    ]
      .map((row) => JSON.stringify({ timestamp: day(1), ...row }) + '\n')
      .join(''),
  )
  w.start()

  const ask = (rev) => w.ask({ op: 'memoryUses', place: shop, ...(rev ? { rev } : {}) })
  const done = (ok) =>
    until(async () => {
      const now = await ask()
      return now.reading === null && ok(now) ? now : undefined
    }, 'all sessions are read')
  const uses = await done((now) => now.sessions === 4)
  const by = Object.fromEntries(uses.list.map((u) => [u.name, u]))
  assert.deepEqual(
    ['prices', 'tax', 'colors'].map((n) => [by[n].reads, by[n].sessions, by[n].writes]),
    [
      [4, 4, 0],
      [3, 3, 1],
      [1, 1, 0],
    ],
  )
  assert.ok(!by.unused?.reads)
  assert.deepEqual(by.prices.clients, { claude: 3, codex: 1 })
  assert.equal(by.prices.weight, 1)
  assert.ok(by.tax.weight < 1 && by.tax.weight > by.colors.weight)
  const tied = uses.ties.map(([a, b, , n]) => [uses.list[a].name, uses.list[b].name].sort().join() + n)
  assert.ok(tied.includes('prices,tax3'), tied.join(' '))
  // An answer can already have what was found while it was made. Then the same comes once more.
  const again = (await ask(uses.rev)) ?? uses
  assert.deepEqual({ ...again, rev: 0 }, { ...uses, rev: 0 })
  assert.equal(await ask(again.rev), null, 'nothing is new')

  // The IDs are those of the page, so that the map finds its dots.
  const page = await w.ask({ op: 'memoryPlace', place: shop })
  const ids = new Set(page.list.map((m) => m.id))
  assert.ok(uses.list.every((u) => ids.has(u.id)))

  // A session goes on, and only its use is kept: nothing of what it said or wrote.
  const more = JSON.parse(fs.readFileSync(first, 'utf8').split('\n')[0])
  more.message.content = [
    { type: 'tool_use', id: 'new', name: 'Read', input: { file_path: file('unused') } },
  ]
  fs.appendFileSync(first, JSON.stringify(more) + '\n')
  const later = await done((now) => now.list.find((u) => u.name === 'unused')?.reads === 1)
  assert.equal(later.sessions, 4)
  const kept = []
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }))
      if (e.isDirectory()) walk(path.join(dir, e.name))
      else if (e.name.startsWith('uses.db')) kept.push(path.join(dir, e.name))
  }
  walk(path.join(w.base, 'state'))
  assert.ok(kept.length)
  for (const f of kept) assert.ok(!fs.readFileSync(f).includes('heron'), f)
})

// Its first version has a table for the parts of a message, and its second one keeps them in the message.
for (const [version, tables, sessions, table] of [
  [1, 'session(id TEXT,directory TEXT,parent_id TEXT)', 'session', 'part'],
  [2, 'session_v2(id TEXT,directory TEXT,parent_id TEXT)', 'session_v2', 'session_message'],
])
  test(`what sessions of OpenCode ${version} open is counted`, { timeout: 60000 }, async (t) => {
    const w = await home(t, { opencode: 'process.exit(0)' })
    const shop = w.init('shop'),
      root = path.join(w.base, 'shop'),
      folder = 'claude/projects/' + root.replace(/[^a-zA-Z0-9]/g, '-') + '/memory/'
    for (const name of ['prices', 'tax']) w.put(folder + name + '.md', note(name))
    const filePath = path.join(w.base, folder, 'prices.md')
    const db = new DatabaseSync(path.join(w.base, 'opencode.db'))
    db.exec(
      `CREATE TABLE ${tables};CREATE TABLE ${table}(id TEXT,message_id TEXT,session_id TEXT,data TEXT)`,
    )
    db.prepare(`INSERT INTO ${sessions} VALUES('s1',?,NULL)`).run(root)
    const call = {
      ...{ type: 'tool', id: 'c1', callID: 'c1', tool: 'read', name: 'read' },
      state: { status: 'completed', input: { filePath }, time: { start: Date.now() - 60_000 } },
    }
    const data = JSON.stringify(version === 1 ? call : { type: 'assistant', content: [call] })
    db.prepare(`INSERT INTO ${table} VALUES('p1','m1','s1',?)`).run(data)
    db.close()
    w.start()
    const uses = await until(async () => {
      const now = await w.ask({ op: 'memoryUses', place: shop })
      return now.reading === null && now.list.length ? now : undefined
    }, 'the database is read')
    assert.deepEqual(
      uses.list.map((u) => [u.name, u.reads, u.clients]),
      [['prices', 1, { opencode: 1 }]],
    )
  })
