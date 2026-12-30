// Fledgent also asks a client itself: to compare memories, or to test a skill. Such a run is never
// hidden. It is in Terminals and on the page of its project, it can be read, and it can be stopped.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { standIn } from './codex.mjs'
import { home, until } from './home.mjs'
import { merge, note, shop } from './notes.mjs'
import { program } from './program.mjs'

/** The list of a window, which only gets what is new, as in the app. */
function follow(window) {
  const known = new Map()
  let since = 0
  return async () => {
    const { at, ids, list } = await window.ask({ op: 'terminalList', since })
    since = at
    for (const x of list) known.set(x.id, x)
    return ids.map((id) => known.get(id))
  }
}
/** The run whose client thinks right now. */
const thinking = (list) =>
  until(
    async () => (await list()).find((x) => !x.ended && x.run.asked.some((q) => !q.ended)),
    'the client',
  )
/** The number of the client that got the first question. */
function clientOf(w, id) {
  const lines = fs.readFileSync(path.join(w.base, 'state/runs', id + '.jsonl'), 'utf8').split('\n')
  return JSON.parse(lines.find((line) => line.includes('"kind":"ask"'))).pid
}
async function gone(pid) {
  const alive = () => {
    try {
      return process.kill(pid, 0)
    } catch {
      return false
    }
  }
  await until(() => !alive(), 'the end of ' + pid, 5000)
}

test(
  'a look at memories is shown with its project, and can be stopped',
  { timeout: 120000 },
  async (t) => {
    const w = await shop(t),
      { first } = w
    const other = w.init('other'),
      second = w.start(),
      list = follow(second)
    // This folder is no project.
    const folder = `claude/projects/${w.dir('loose').replace(/[^a-zA-Z0-9]/g, '-')}/memory/`
    w.put(folder + 'run.md', note('run', 'Always run the tests.'))
    w.put(folder + 'again.md', note('again', 'Always run the tests again.'))
    assert.deepEqual(await list(), [])
    w.says(merge)
    w.put('hold', '')
    const look = first.reply({ op: 'memoryLook', place: w.id, language: 'English' })
    const { id, agent, client, ended, run } = await thinking(list)
    assert.deepEqual([agent, client, ended], [w.id, 'claude', undefined])
    assert.deepEqual([run.op, run.auto, run.of, run.asked.length], ['memoryLook', false, 2, 1])
    // The system can need a moment to list it. On Windows its console is a program, too.
    const load = async () => (await list()).find((x) => x.id === id).run.load.count >= 1
    await until(load, 'its client to be known')

    // It belongs to this project and to no other one.
    const runs = async (id) => (await second.ask({ op: 'live', id })).runs.map((x) => x.id)
    assert.deepEqual([await runs(w.id), await runs(other)], [[id], []])
    const [work] = await first.ask({ op: 'progress' })
    assert.deepEqual([work.run, (await first.ask({ op: 'memoryTidy', place: w.id })).run.id], [id, id])

    // It can be read while the client thinks.
    await until(() => w.asked().length, 'the question')
    const view = (more) => ({ op: 'terminalView', client, key: id, from: 0, ...more })
    const page = await second.ask(view())
    assert.deepEqual(
      page.rows.map((r) => [r.kind, r.text]),
      [['ask', w.asked()[0]]],
    )
    assert.deepEqual(await second.ask(view({ task: '1' })), page)
    const found = await second.ask({ op: 'terminalFind', client, key: id, text: 'pnpm test' })
    assert.equal(found.count, 1)

    // Every window can stop it.
    await second.ask({ op: 'terminalStop', id })
    assert.deepEqual((await look).data.memory, { id: null, token: null, found: 0, stopped: true })
    await gone(clientOf(w, id))
    for (const all of [await list(), await first.ask({ op: 'terminalList' })])
      assert.deepEqual(
        all.map((x) => [x.id, x.ended.stopped, x.run.ended.how]),
        [[id, true, 'stopped']],
      )
    assert.deepEqual(await runs(w.id), [])

    // Each place has its own run. One that is no project belongs to the whole computer.
    fs.rmSync(path.join(w.base, 'hold'))
    await first.ask({ op: 'memoryLook', language: 'English' })
    const both = await list()
    assert.deepEqual(both.map((x) => [x.agent, x.run.agent, x.run.ended.how]).sort(), [
      ['', null, 'done'],
      [w.id, w.id, 'done'],
    ])
    const last = both.find((x) => x.agent === w.id)
    const { rows } = await second.ask(view({ key: last.id }))
    assert.equal(rows.map((r) => r.kind).join(' '), 'ask say')
    assert.match(rows[1].text, /Both say to run the tests/)

    // Whoever takes them off the list has read them.
    for (const x of both) await second.ask({ op: 'terminalClose', id: x.id })
    assert.deepEqual([await list(), await first.ask({ op: 'terminalList' })], [[], []])
    assert.deepEqual(fs.readdirSync(path.join(w.base, 'state/runs')), [])
    assert.equal((await second.reply(view({ key: last.id }))).message.code, 'viewGone')
  },
)

test('a run ends with its app, and everybody sees how', { timeout: 120000 }, async (t) => {
  const w = await shop(t),
    list = follow(w.start())
  w.put('hold', '')
  const ends = async (window, end) => {
    window.reply({ op: 'memoryLook', place: w.id, language: 'English' })
    const { id } = await thinking(list)
    end(window.child)
    const over = async () => (await list()).find((x) => x.id === id && x.ended)
    const { ended, run } = await until(over, 'the end of the run')
    return { ended, how: run.ended.how, client: clientOf(w, id) }
  }
  const closed = await ends(w.first, (app) => app.stdin.end())
  assert.deepEqual([closed.how, closed.ended.stopped], ['stopped', true])
  await gone(closed.client)
  const killed = await ends(w.start(), (app) => app.kill('SIGKILL'))
  assert.deepEqual([killed.how, killed.ended.lost], ['lost', true])
  // Elsewhere the client goes on until it has its answer, which nobody reads.
  if (process.platform === 'win32') await gone(killed.client)
})

test(
  'tests of skills and of drafts can be stopped where they are shown',
  { timeout: 120000 },
  async (t) => {
    const w = await home(t),
      root = w.dir('shop')
    // No answer comes as long as this test takes.
    standIn(w.dir('bin'), { wait: 300000 })
    const about = 'Check screens in a browser. Use when a page has changed.'
    const steps = 'Use the browser to compare screens.\nTake a picture first.\nName what is wrong.\n'
    w.put(
      'shop/.claude/skills/screen/SKILL.md',
      `---\nname: screen\ndescription: ${about}\n---\n${steps}`,
    )
    w.put('shop/docs/build.md', '# Build\n- Run the compiler first.\n- Never skip the linter.\n')
    const id = w.init('shop')
    const first = w.start(),
      second = w.start(),
      list = follow(second)
    const { version, kit } = (await first.ask({ op: 'checkSkills', id, version: 0 })).agents[0]
    const ids = kit.skills.filter((s) => s.name === 'screen').map((s) => s.id)
    const tests = first.reply({ op: 'testSkills', id, version, client: 'codex', ids })
    const of = ({ agent, run }) => [agent, run.op, run.auto, run.asked.map((q) => q.about), run.of]
    const own = await thinking(list)
    assert.deepEqual(of(own), [id, 'testSkills', false, ['screen'], 5])
    await second.ask({ op: 'terminalStop', id: own.id })
    assert.equal((await tests).message.code, 'runStopped')
    await gone(clientOf(w, own.id))

    // Drafts are tested by a program in the background, which goes on without the app.
    const cli = (...args) => {
      const done = spawnSync(program, args, { cwd: root, env: w.env, encoding: 'utf8' })
      assert.equal(done.status, 0, done.stderr)
      return JSON.parse(done.stdout)
    }
    const [draft] = cli('docs', 'add', 'docs').drafts
    cli('docs', 'test')
    const test = await thinking(list)
    assert.deepEqual(of(test), [id, 'testDrafts', false, [draft.description], 5])
    await second.ask({ op: 'terminalStop', id: test.id })
    await until(async () => (await list()).every((x) => x.run.ended?.how === 'stopped'), 'its end')
    await gone(clientOf(w, test.id))
    // Nothing was learned about the draft, and nobody asks again. The program has nothing left to do.
    await until(() => {
      const db = new DatabaseSync(path.join(w.env.FLEDGENT_HOME, 'agents.db'), { timeout: 8000 })
      const { generation } = db.prepare('SELECT generation FROM workers').get()
      db.close()
      return !generation
    }, 'the end of the program')
    const { queue, drafts } = cli('show').documents
    assert.deepEqual([queue, drafts.length, drafts[0].test], [undefined, 1, undefined])
    assert.deepEqual((await list()).map((x) => x.run.op).sort(), ['testDrafts', 'testSkills'])
  },
)

test('nothing asks a client without a run', () => {
  const root = 'engines/app/src'
  const read = (name) => fs.readFileSync(path.join(root, name), 'utf8')
  const files = fs.readdirSync(root, { recursive: true }).filter((name) => name.endsWith('.rs'))
  const found = files.filter((name) => /\breplay(?:\(|::)/.test(read(name)))
  assert.deepEqual(found.map((name) => name.replaceAll('\\', '/')).sort(), [
    'learning/runs/mod.rs',
    'learning/runs/replay.rs',
  ])
  // The compiler lets nobody else in.
  assert.match(read('learning/runs/mod.rs'), /^mod replay;$/m)
})
