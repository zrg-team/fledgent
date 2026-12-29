// The Storage page: sizes, compressing, deleting and cleaning up.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { age, home } from './home.mjs'

const id = (n) => `aaaaaaaa-0000-4000-8000-00000000000${n}`
/** Deletes a session the way Codex does it, and notes each request. */
const codex = String.raw`
const fs = require('fs'), path = require('path')
const home = process.env.CODEX_HOME, dir = path.join(home, 'sessions/2026/11/02')
if (process.argv[2] !== 'app-server') process.exit(2)
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  fs.appendFileSync(path.join(home, 'calls'), method + '\n')
  if (method === 'thread/delete')
    for (const f of fs.readdirSync(dir)) if (f.includes(params.threadId)) fs.unlinkSync(path.join(dir, f))
  if (id !== undefined) console.log(JSON.stringify({ id, result: {} }))
})
`

test('sessions are listed, compressed, put back and deleted', { timeout: 180000 }, async (t) => {
  const w = await home(t, { codex })
  const shop = w.init('shop'),
    root = path.join(w.base, 'shop')
  const long = Array.from({ length: 200 }, (_, i) => `the invoice of customer ${i}`)
  const old = w.talk(id(1), root, long, 60)
  const text = fs.readFileSync(old)
  const helper = w.put(
    old.replace(w.base, '').replace('.jsonl', '/subagents/agent-a1.jsonl'),
    'x'.repeat(5000),
  )
  age(helper, 60)
  const other = w.talk(id(2), w.dir('elsewhere'), ['the header'], 40)
  const fresh = w.talk(id(3), root, ['the footer'])
  const thread = `019d1f55-4bfe-7900-8000-000000000004`
  const rollout = w.put(
    `codex/sessions/2026/11/02/rollout-2026-11-02T10-00-00-${thread}.jsonl`,
    [
      {
        type: 'session_meta',
        payload: { id: thread, cwd: root, timestamp: '2026-11-02T10:00:00.000Z' },
      },
      { type: 'event_msg', payload: { type: 'user_message', message: 'Sort the prices' } },
    ]
      .map((x) => JSON.stringify({ timestamp: '2026-11-02T10:00:00.000Z', ...x }))
      .join('\n') + '\n',
  )
  age(rollout, 50)
  const left = w.put(`claude/file-history/${id(9)}/x@v1`, 'left over')
  age(left, 60)
  w.start()

  const list = (q = {}) => w.ask({ op: 'storageSessions', count: 50, ...q })
  const all = await list({ sort: 'size' })
  assert.equal(all.total, 4)
  const [first] = all.list
  assert.equal(first.key, id(1))
  assert.equal(first.title, 'About the invoice of customer 0')
  assert.equal(first.agent, shop)
  assert.equal(first.agents, 1, 'a session counts with its sub-agents')
  assert.equal(first.bytes, text.length + 5000)
  assert.deepEqual(
    (await list({ sort: 'old' })).list.map((s) => s.key),
    [id(1), thread, id(2), id(3)],
  )
  assert.deepEqual((await list({ sort: 'old', from: 1, count: 1 })).list[0].key, thread)
  assert.equal((await list({ client: 'codex' })).total, 1)
  assert.equal((await list({ agent: shop })).total, 3)
  assert.equal((await list({ text: 'header' })).list[0].key, id(2))
  const month = Date.now() - 30 * 86400000
  assert.equal((await list({ before: month })).total, 3)
  const { rows } = await w.ask({ op: 'storageTotals' })
  const sum = (key) => rows.reduce((n, r) => n + r[key], 0)
  assert.deepEqual([sum('sessions'), sum('bytes'), sum('packed')], [4, all.bytes, 0])

  // One that was used just now is left alone, and so is what cannot be compressed.
  const change = async (act, ids) => (await w.ask({ op: 'storageChange', act, ids })).storage
  const { ids } = await w.ask({ op: 'storageIds' })
  assert.equal(ids.length, 4)
  const packed = await change('pack', ids)
  assert.deepEqual([packed.done, packed.failed], [2, 0])
  assert.ok(packed.freed > text.length / 2, JSON.stringify(packed))
  assert.ok(!fs.existsSync(old) && !fs.existsSync(other) && fs.existsSync(fresh))
  const small = (await list({ packed: true, sort: 'size' })).list
  assert.deepEqual(small.map((s) => s.key).sort(), [id(1), id(2)])
  assert.equal(small[0].title, first.title)
  assert.equal(small[0].used, first.used)
  assert.equal(small[0].full, first.bytes)
  assert.equal((await list({ text: 'invoice' })).list[0].key, id(1), 'the search still finds it')
  const page = await w.ask({ op: 'terminalView', client: 'claude', key: id(1), from: 0 })
  assert.match(JSON.stringify(page), /customer 199/)

  const back = await change('unpack', [small[0].id])
  assert.deepEqual([back.done, back.failed], [1, 0])
  assert.deepEqual(fs.readFileSync(old), text)
  assert.equal(fs.readFileSync(helper, 'utf8').length, 5000)

  const gone = await change('remove', ids)
  assert.deepEqual([gone.done, gone.failed], [2, 0], JSON.stringify(gone))
  assert.deepEqual((await list({ sort: 'old' })).list.map((s) => s.key).sort(), [id(1), id(3)])
  assert.ok(!fs.existsSync(rollout), 'Codex deleted its session itself')
  assert.match(
    fs.readFileSync(path.join(w.base, 'codex/calls'), 'utf8'),
    /^initialize\n[^]*thread\/delete\n$/,
  )

  const { parts } = await w.ask({ op: 'storageParts' })
  assert.equal(parts.find((p) => p.client === 'claude' && p.id === 'left').free, 'left over'.length)
  const clean = await w.ask({ op: 'storageClean', parts: [{ client: 'claude', id: 'left' }] })
  assert.equal(clean.storage.freed, 'left over'.length)
  assert.ok(!fs.existsSync(left))
  assert.equal((await list()).total, 2)
})
