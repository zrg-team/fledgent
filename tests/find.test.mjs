// Very long and very many conversations: reading them in parts, and finding what was said.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { age, home, until } from './home.mjs'

const id = (n) => `bbbbbbbb-0000-4000-8000-00000000000${n}`
/** Says like Claude Code that a session is open. */
const claude = String.raw`
const fs = require('fs'), path = require('path')
const dir = path.join(process.env.CLAUDE_CONFIG_DIR, 'sessions')
fs.mkdirSync(dir, { recursive: true })
const entry = { pid: process.pid, sessionId: process.argv[2], cwd: process.cwd(), startedAt: Date.now() }
fs.writeFileSync(path.join(dir, process.pid + '.json'), JSON.stringify({ ...entry, status: 'idle' }))
setInterval(() => {}, 1000)
`

test('a long conversation is read in parts without gaps', { timeout: 120000 }, async (t) => {
  const w = await home(t)
  const root = w.dir('shop'),
    long = Array.from({ length: 3000 }, (_, i) => `question ${i} ${'and more about it '.repeat(40)}`)
  long[700] = 'where is the purple walrus'
  const file = w.talk(id(1), root, long)
  w.start()
  const view = (more) => w.ask({ op: 'terminalView', client: 'claude', key: id(1), from: 0, ...more })
  const said = (rows) =>
    rows.filter((r) => r.kind === 'ask').map((r) => +(/question (\d+)/.exec(r.text)?.[1] ?? 700))

  const end = await view()
  assert.equal(end.to, fs.statSync(file).size)
  assert.ok(end.start > 0, 'only a part of it')
  assert.equal(said(end.rows).at(-1), 2999)
  let all = said(end.rows),
    { start } = end
  while (start > 0) {
    const page = await view({ at: { place: start, side: 'before' } })
    assert.ok(page.rows.length, 'each part has something')
    assert.ok(page.start < start)
    all = [...said(page.rows), ...all]
    start = page.start
  }
  assert.deepEqual(
    all,
    Array.from({ length: 3000 }, (_, i) => i),
  )

  const find = (text, role) => w.ask({ op: 'terminalFind', client: 'claude', key: id(1), text, role })
  const questions = await find('', 'ask')
  assert.equal(questions.count, long.length)
  assert.equal(questions.hits.length, 500)
  assert.ok(questions.hits.every((h) => h.kind === 'ask' && !h.marks.length && h.text.endsWith('…')))
  assert.match(questions.hits[0].text, /^question 2999 /)
  assert.match(questions.hits.at(-1).text, /^question 2500 /)
  const answers = await find('WALRUS purple', 'say')
  assert.equal(answers.count, 1)
  const found = await find('WALRUS purple')
  assert.deepEqual(answers.hits, [found.hits[0]])
  assert.equal(found.count, 2, 'the question and its answer')
  const hit = found.hits.at(-1)
  assert.deepEqual(
    [hit.kind, hit.text, hit.marks.map(([a, b]) => hit.text.slice(a, b))],
    ['ask', long[700], ['purple', 'walrus']],
  )
  const near = await view({ at: { place: hit.place, side: 'near' } })
  assert.ok(near.rows.some((r) => r.id === hit.id))
  assert.ok(said(near.rows).includes(699) && said(near.rows).includes(701))
  const after = await view({ at: { place: near.end, side: 'after' } })
  assert.equal(said(after.rows)[0], said(near.rows).at(-1) + 1)

  // What comes later is added to what is known.
  fs.appendFileSync(file, fs.readFileSync(file, 'utf8').split('\n').slice(-2).join('\n'))
  const more = await view({ from: end.to })
  assert.deepEqual([more.from, more.rows.length], [end.to, 1])
})

test('message jumps use the same rows as the reader and skip tools and summaries', async (t) => {
  const w = await home(t)
  const file = w.talk(id(1), w.dir('shop'), ['First question'])
  const used = { type: 'tool_use', id: 't', name: 'Bash', input: { command: 'echo walrus' } }
  const output = { type: 'tool_result', tool_use_id: 't', content: 'walrus' }
  const rows = [
    { type: 'user', message: { content: 'Another walrus' } },
    {
      type: 'assistant',
      message: { stop_reason: 'tool_use', content: [{ type: 'text', text: 'Checking walrus' }, used] },
    },
    { type: 'user', message: { content: [output] } },
    { type: 'user', isCompactSummary: true, message: { content: 'Summary of the walrus' } },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'The walrus is here' }] } },
  ]
  fs.appendFileSync(file, rows.map((row) => JSON.stringify(row) + '\n').join(''))
  w.start()
  const source = { client: 'claude', key: id(1) }
  const find = (role, text = '') => w.ask({ op: 'terminalFind', ...source, text, role, tools: true })
  const page = await w.ask({ op: 'terminalView', ...source, from: 0 })
  const messages = page.rows
    .filter((r) => ['ask', 'say'].includes(r.kind) && r.complete !== false)
    .reverse()
  assert.deepEqual(
    messages.map((r) => r.kind),
    ['say', 'ask', 'say', 'ask'],
  )
  for (const role of ['messages', 'ask', 'say']) {
    const selected = messages.filter((r) => role === 'messages' || r.kind === role)
    const { hits, count } = await find(role)
    assert.equal(count, selected.length)
    assert.deepEqual(
      hits,
      selected.map(({ kind, at, place, text, id }) => ({ kind, at, place, text, id, marks: [] })),
    )
    const matched = await find(role, 'walrus')
    assert.deepEqual(
      matched.hits.map((h) => h.id),
      selected.filter((r) => r.text.includes('walrus')).map((r) => r.id),
    )
  }
  assert.deepEqual(
    (await find(undefined, 'walrus')).hits.map((h) => h.kind),
    ['say', 'result', 'step', 'say', 'ask'],
  )
})

test('archived Codex and database-backed OpenCode jumps land on the original messages', async (t) => {
  const w = await home(t)
  const key = id(2)
  const message = (role, text, phase) =>
    JSON.stringify({
      type: 'response_item',
      payload: { type: 'message', role, phase, content: [{ text }] },
    })
  w.put(
    `codex/archived_sessions/rollout-2026-12-31-${key}.jsonl`,
    [
      message('user', 'Which file?'),
      message('assistant', 'Checking.', 'commentary'),
      message('assistant', 'One file.', 'final_answer'),
      '',
    ].join('\n'),
  )
  const db = new DatabaseSync(w.env.OPENCODE_DB)
  db.exec(
    'CREATE TABLE session_v2(id TEXT);' +
      'CREATE TABLE session_message(id TEXT,session_id TEXT,type TEXT,seq INT,time_created INT,time_updated INT,data TEXT);' +
      'CREATE TABLE session_part(message_id TEXT,session_id TEXT,ordinal INT,time_updated INT,data TEXT);',
  )
  db.prepare('INSERT INTO session_v2 VALUES(?)').run(key)
  const add = db.prepare('INSERT INTO session_message VALUES(?,?,?,?,1,1,?)')
  add.run('one', key, 'user', 1, JSON.stringify({ text: 'Which file?' }))
  add.run('two', key, 'compaction', 2, JSON.stringify({ text: 'Summary' }))
  add.run('three', key, 'assistant', 3, JSON.stringify({ text: 'One file.' }))
  db.close()
  w.start()

  for (const client of ['codex', 'opencode']) {
    const { hits } = await w.ask({ op: 'terminalFind', client, key, text: '', role: 'messages' })
    assert.deepEqual(
      hits.map((h) => h.text),
      ['One file.', 'Which file?'],
    )
    for (const { id, place, text } of hits) {
      const at = { place, side: 'near' }
      const page = await w.ask({ op: 'terminalView', client, key, from: 0, at })
      assert.equal(page.rows.find((row) => row.id === id && row.place === place)?.text, text)
    }
  }
})

test('all conversations are searched', { timeout: 120000 }, async (t) => {
  const w = await home(t, { claude })
  const shop = w.init('shop'),
    root = path.join(w.base, 'shop')
  w.talk(id(1), root, ['Sửa trang Đăng nhập', 'the footer'], 60)
  w.talk(id(2), w.dir('elsewhere'), ['the header', 'another login footer'], 3)
  w.talk(id(3), root, ['the price list'], 2)
  for (let i = 0; i < 350; i++)
    w.talk(`cccccccc-0000-4000-8000-${String(i).padStart(12, '0')}`, root, ['round ' + i], 10)
  w.elsewhere('claude', root, id(3))
  w.start()

  /** Goes on until all were looked through. */
  async function search(text, agent) {
    const list = []
    for (let from = 0, parts = 0; from !== null; parts++) {
      const page = await w.ask({ op: 'terminalSearch', text, from, ...(agent && { agent }) })
      assert.ok(page.next === null || page.next > from)
      assert.ok(parts < 50)
      list.push(...page.list)
      from = page.next
      if (from === null) assert.equal(page.looked, page.total)
    }
    return list
  }
  const footer = await search('footer')
  assert.deepEqual(
    footer.map((s) => [s.key, s.count]),
    [
      [id(2), 2],
      [id(1), 2],
    ],
    'the newest first',
  )
  assert.deepEqual(
    (await search('footer', shop)).map((s) => s.key),
    [id(1)],
  )
  const [login] = await search('dang nhap')
  assert.equal(login.key, id(1), 'accents do not matter')
  assert.equal(login.hits[0].text.slice(...login.hits[0].marks[0]), 'Đăng')
  assert.equal((await search('round 34')).length, 14, 'also 134, 234, 334 and all from 340')
  assert.deepEqual(await search('nobody said this'), [])

  // One that is open elsewhere is marked, and a compressed one is still found.
  await until(async () => (await search('price list'))[0].runs, 'the mark of a session that runs')
  const { ids } = await w.ask({ op: 'storageIds', text: 'nhap' })
  const { storage } = await w.ask({ op: 'storageChange', act: 'pack', ids })
  assert.equal(storage.done, 1)
  assert.equal((await search('dang nhap'))[0].count, 2)
})

test('a list only has what has changed', { timeout: 60000 }, async (t) => {
  const w = await home(t)
  const agent = w.init('shop')
  const card = (n, more) => {
    const id = String(n).repeat(16)
    const ended = { at: Date.now() - 5e6, code: 0 }
    w.put(
      `state/terminals/${id}.json`,
      JSON.stringify({
        id,
        agent,
        client: 'claude',
        kind: 'agent',
        since: Date.now() - 9e6,
        ended,
        ...more,
      }),
    )
    return id
  }
  const [one, two] = [card(1, { title: 'One' }), card(2, { title: 'Two' })]
  w.start()
  const first = await w.ask({ op: 'terminalList', since: 0 })
  assert.deepEqual(first.ids.toSorted(), [one, two])
  assert.equal(first.list.length, 2)
  const same = await w.ask({ op: 'terminalList', since: first.at })
  assert.deepEqual([same.ids.length, same.list], [2, []])
  await w.ask({ op: 'terminalClose', id: one })
  const next = await w.ask({ op: 'terminalList', since: same.at })
  assert.deepEqual([next.ids, next.list], [[two], []])
  assert.equal((await w.ask({ op: 'terminalList' })).length, 1, 'the whole list, without a time')
})
