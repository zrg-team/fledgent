// Very long and very many conversations: reading them in parts, and finding what was said.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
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

  const found = await w.ask({ op: 'terminalFind', client: 'claude', key: id(1), text: 'WALRUS purple' })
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
