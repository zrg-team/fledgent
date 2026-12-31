// The Memory page: what the agents remember, and changes that reach each of them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { built } from '../evals/home.mjs'
import { madeUp } from '../evals/memory-search/run.mjs'
import { home } from './home.mjs'
import { clients as known, program } from './program.mjs'

const session = 'aaaaaaaa-0000-4000-8000-000000000001'
/** Turns a feature on or off the way Codex does it. */
const codex = String.raw`
const fs = require('fs'), path = require('path')
const [, , what, how, name] = process.argv
if (what !== 'features' || name !== 'memories') process.exit(2)
fs.writeFileSync(path.join(process.env.CODEX_HOME, 'config.toml'), '[features]\nmemories = ' + (how === 'enable') + '\n')
`
const note = (name, text, from = session) =>
  `---\nname: ${name}\ndescription: "About ${name}"\nmetadata:\n  node_type: memory\n  type: project\n  originSessionId: ${from}\n---\n\n${text}\n`

test(
  'memories of all agents are found, added, changed and taken back',
  { timeout: 120000 },
  async (t) => {
    const w = await home(t, { codex })
    const shop = w.init('shop'),
      root = path.join(w.base, 'shop'),
      other = w.dir('elsewhere')
    const folder = (dir) => 'claude/projects/' + dir.replace(/[^a-zA-Z0-9]/g, '-') + '/memory/'
    const at = (file) => path.join(w.base, folder(root), file)
    w.put(folder(root) + 'prices.md', note('prices', 'Prices are in cents. See [[tax]].'))
    w.put(folder(root) + 'tax.md', note('tax', 'Tax is 8%.'))
    w.put(folder(root) + 'MEMORY.md', '- [Prices in cents](prices.md) — never use floats\n')
    w.put(folder(other) + 'x.md', note('x', 'Only here.'))
    w.put('claude/.claude.json', JSON.stringify({ projects: { [other]: {} } }))
    w.talk(session, root, ['the prices'], 3)
    w.start()

    const first = await w.ask({ op: 'memoryHome' })
    assert.equal(first.total, 3)
    const places = first.places.map((p) => [p.agent ?? p.name, p.count])
    assert.deepEqual(
      new Map(places),
      new Map([
        [shop, 2],
        ['elsewhere', 1],
      ]),
    )
    assert.deepEqual(
      first.clients.map((c) => [c.client, c.on, c.count]),
      known.map((c) => [c, c === 'claude', c === 'claude' ? 3 : 0]),
    )
    assert.equal(await w.ask({ op: 'memoryHome', rev: first.rev }), null, 'nothing is new')

    const page = (extra = {}) => w.ask({ op: 'memoryPlace', place: shop, ...extra })
    const before = await page()
    const every = await w.ask({ op: 'memoryPlace' })
    assert.deepEqual([every.list.length, every.links.length, every.place.id], [3, 1, 'all'])
    const prices = before.list.find((m) => m.title === 'Prices in cents')
    assert.equal(prices.reach, 'start')
    assert.equal(before.links.length, 1)
    assert.deepEqual(
      Object.entries(before.ways).map(([client, way]) => [client, way.how]),
      known.map((c) => [c, c === 'claude' ? 'note' : 'told']),
    )
    const from = await w.ask({ op: 'memorySession', client: 'claude', key: session })
    assert.equal(from.title, 'About the prices')

    // A new one reaches all three, each in its own way.
    const clients = ['claude', 'codex', 'opencode']
    const save = async (more) =>
      (await w.ask({ op: 'memorySave', place: shop, kind: 'feedback', clients, ...more })).memory
    const text = 'Run the tests with pnpm. Never with npm.'
    const made = await save({ text })
    const told = async () => (await w.ask({ op: 'list' })).agents[0].memories ?? []
    assert.deepEqual(
      (await told()).map((m) => [m.text, m.clients]),
      [[text, ['codex', 'opencode']]],
    )
    assert.match(
      fs.readFileSync(at('run-the-tests-with-pnpm.md'), 'utf8'),
      /type: feedback[^]*Never with npm\./,
    )
    assert.match(
      fs.readFileSync(at('MEMORY.md'), 'utf8'),
      /\n- \[Run the tests with pnpm\]\(run-the-tests-with-pnpm\.md\)/,
    )
    const added = (await page()).list.find((m) => m.id === made.id)
    assert.deepEqual([added.clients, added.hows, added.mine], [clients, ['note', 'told'], true])
    const guide = () =>
      spawnSync(program, ['guide', '--root', root], {
        env: w.env,
        encoding: 'utf8',
      }).stdout
    assert.match(
      guide(),
      /\[Project memory\]\n.*\n- Run the tests with pnpm\. Never with npm\.\n\[\/Project memory\]/,
    )

    // It is changed everywhere, but not over a newer text.
    const { seen } = await w.ask({ op: 'memoryRead', item: made.id })
    const changed = await save({ item: made.id, seen, text: 'Run the tests with yarn.' })
    assert.equal((await told())[0].text, 'Run the tests with yarn.')
    const late = await w.reply({
      op: 'memorySave',
      item: made.id,
      seen,
      place: shop,
      kind: 'user',
      text: 'x',
      clients,
    })
    assert.deepEqual([late.ok, late.message.code], [false, 'memoryChanged'])
    const gone = (await w.ask({ op: 'memoryRemove', item: changed.id })).memory
    assert.deepEqual(await told(), [])
    assert.ok(!fs.existsSync(at('run-the-tests-with-pnpm.md')) && !/pnpm|yarn/.test(guide()))
    assert.deepEqual(
      (await page()).gone.map((g) => g.title),
      ['Run the tests with yarn'],
    )
    for (const { token } of [gone, changed, made]) await w.ask({ op: 'memoryRestore', token })
    assert.deepEqual([await told(), (await page()).list], [[], before.list], 'as it was')

    // For all projects, each client has a file of its own.
    await save({ place: 'all', text: 'Answer in Vietnamese', kind: 'user' })
    for (const file of [
      'claude/rules/memory/answer-in-vietnamese.md',
      'codex/AGENTS.md',
      'cfg/opencode/AGENTS.md',
    ])
      assert.match(fs.readFileSync(path.join(w.base, file), 'utf8'), /Answer in Vietnamese/)
    const hits = await w.ask({ op: 'memoryFind', text: 'vietnamese', count: 9 })
    assert.deepEqual([hits.total, hits.list[0].place, hits.list[0].clients], [1, 'all', clients])

    // Codex remembers by itself only when the user wants it.
    await w.ask({ op: 'memorySwitch', client: 'codex', on: true })
    assert.equal((await w.ask({ op: 'memoryHome' })).clients[1].on, true)
    assert.equal((await page()).ways.codex.how, 'later')
    await save({ text: 'The shop is closed on Monday', clients: ['codex'] })
    const waits = (await page()).list.find((m) => m.hows[0] === 'later')
    assert.deepEqual([waits.waits, waits.clients], [true, ['codex']])
    await w.ask({ op: 'memorySwitch', client: 'codex', on: false })
    assert.equal((await page()).ways.codex.how, 'told')
  },
)

test('a search finds the right memory at least as often as before', { timeout: 60000 }, async () => {
  const before = JSON.parse(fs.readFileSync('evals/memory-search/results.json', 'utf8'))
  const now = await madeUp(built('memory'))
  const worse = []
  for (const [notes, all] of Object.entries(before))
    for (const [who, numbers] of Object.entries(all))
      for (const [kind, was] of Object.entries(numbers)) {
        const found = now[notes][who][kind]
        // Of questions without an answer, less is better.
        const fine = kind === 'none' ? found <= was : was.every((count, i) => found[i] >= count)
        if (!fine) worse.push(`${notes}, ${who}, ${kind}: ${was} → ${found}`)
      }
  assert.deepEqual(worse, [], 'see evals/README.md')
})
