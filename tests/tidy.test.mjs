// Better memories: a client compares them, the user agrees, and everything can be taken back.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { until } from './home.mjs'
import { merge, note, shop } from './notes.mjs'

test('a client finds what repeats, and the user decides', { timeout: 120000 }, async (t) => {
  const w = await shop(t)
  const before = await w.tidy()
  assert.deepEqual(
    [before.auto, before.run, before.problem, before.places.length],
    [false, null, null, 1],
  )
  const [room] = before.places
  assert.deepEqual(
    [room.at, room.notes, room.fresh, room.questions, room.clients],
    [0, 3, 3, 2, ['claude']],
  )
  assert.equal(await w.tidy({ rev: before.rev }), null, 'nothing is new')

  // While the client thinks, everybody sees how far it is.
  w.says(merge)
  w.put('hold', '')
  const work = w.look()
  const { run: now } = await until(async () => {
    const found = await w.tidy({ rev: before.rev })
    return found?.run && w.asked().length ? found : undefined
  }, 'the question')
  assert.deepEqual([now.place, now.client, now.auto, now.step, now.steps], [w.id, 'claude', false, 0, 2])
  const [shown] = await w.ask({ op: 'progress' })
  assert.deepEqual([shown.op, shown.id, shown.phase, shown.steps], ['memoryLook', w.id, 'testing', 2])
  const second = await w.reply({ op: 'memoryLook', place: w.id, language: 'English' })
  assert.equal(second.message.code, 'memoryLooking', 'one at a time')
  fs.rmSync(path.join(w.base, 'hold'))
  assert.deepEqual(await work, { id: null, token: null, found: 1 })
  assert.equal(w.asked().length, 1, 'nothing gets lost, so nobody has to check it')
  assert.ok(!w.asked()[0].includes('Sommer-2026'), 'a password stays here')
  assert.match(w.asked()[0], /English/)

  const { places, run } = await w.tidy()
  const [change] = places[0].changes
  assert.deepEqual([run, places[0].fresh, places[0].changes.length], [null, 0, 1])
  assert.deepEqual(
    [change.kind, change.safe, change.notes.map((n) => n.title)],
    ['merge', true, ['Run the tests', 'Test again']],
  )
  assert.deepEqual(w.files(), w.notes, 'nothing was changed yet')

  const done = (await w.ask({ op: 'memoryApply', place: w.id })).memory
  assert.equal(done.tokens.length, 1)
  const { 'again.md': gone, 'port.md': port, 'MEMORY.md': list, 'run.md': kept } = w.files()
  assert.deepEqual([gone, kept], [undefined, w.notes['run.md']])
  assert.match(port, /See \[\[run\]\]/)
  assert.doesNotMatch(list, /again/)
  const after = (await w.tidy()).places[0]
  assert.deepEqual(
    [after.changes, after.done.map((d) => [d.title, d.less, d.auto])],
    [[], [['Run the tests', 1, false]]],
  )
  // One question was paid for, and it counts for this project.
  const paid = (await w.ask({ op: 'usage' })).rows.filter((r) => r.agent === w.id)
  assert.equal(
    paid.reduce((sum, r) => sum + r.input, 0),
    900,
  )

  // It is as it was, and the same is not proposed again.
  await w.ask({ op: 'memoryRestore', token: done.tokens })
  assert.deepEqual(w.files(), w.notes)
  assert.equal((await w.look()).found, 0)
})

test(
  'what would get lost is for the user, and a look can be stopped',
  { timeout: 120000 },
  async (t) => {
    const w = await shop(t)
    const move = (text) => ({
      ...{ type: 'update', targets: ['port.md'], confidence: 0.9 },
      edits: [{ find: 'The dev server is on port 5173.', put: text }],
      evidence: [{ entry: 'run.md', quote: 'before you say that a change is done.' }],
      ...{ summary: 'There is no dev server', reason: 'The run note says so' },
    })
    w.says(move('There is no dev server.'))
    w.put('check.txt', JSON.stringify({ changes: [{ change: 1, lost: [1], unproven: [] }] }))
    assert.equal((await w.look()).found, 1)
    assert.equal(w.asked().length, 2)
    const [change] = (await w.tidy()).places[0].changes
    assert.deepEqual([change.kind, change.checked, change.safe], ['update', true, false])
    assert.deepEqual(change.gone, [
      { note: 0, part: 'text', text: 'The dev server is on port 5173.', doubt: true },
    ])
    assert.deepEqual(
      [change.proof[0].title, change.new.text.includes('Sommer-2026!')],
      ['Run the tests', true],
    )
    const none = await w.reply({ op: 'memoryApply', place: w.id })
    assert.equal(none.message.code, 'memoryGone', 'nothing here is safe')
    await w.ask({ op: 'memoryApply', place: w.id, change: change.id })
    assert.match(w.files()['port.md'], /There is no dev server\. The password is Sommer-2026!\./)

    // The user wants the other one as it is. A slip can be undone.
    w.says(merge)
    await w.look()
    const [open] = (await w.tidy()).places[0].changes
    const leave = { op: 'memoryLeave', place: w.id, change: open.id }
    await w.ask(leave)
    assert.deepEqual((await w.tidy()).places[0].changes, [])
    await w.ask({ ...leave, back: true })
    assert.deepEqual((await w.tidy()).places[0].changes, [open])
    await w.ask(leave)
    assert.deepEqual((await w.tidy()).places[0].changes, [])

    w.put('answer.txt', 'I would rather not.')
    const bad = await w.reply({ op: 'memoryLook', place: w.id, language: 'English' })
    assert.equal(bad.message.code, 'tidyAnswer')
    assert.equal(w.asked().length, 6, 'it was asked three times')
    w.put('hold', '')
    const work = w.look()
    await until(async () => w.asked().length === 7, 'the next question')
    await w.ask({ op: 'memoryStop' })
    assert.deepEqual(await work, { id: null, token: null, found: 0, stopped: true })
    assert.equal((await w.tidy()).run, null)
  },
)

test(
  'a question without an answer is asked again, and costs only its own memories',
  { timeout: 120000 },
  async (t) => {
    const w = await shop(t)
    const refuse = (words) => w.put('refuse.json', JSON.stringify(words))
    const room = async () => (await w.tidy()).places[0]
    // Two of these fill a question, so there are two questions.
    for (const name of ['alpha', 'gamma', 'delta', 'kappa'])
      w.put(w.folder + name + '.md', note(name, `Only ${name}. ` + `${name}word `.repeat(7500)))
    w.says(merge)

    // The client is only busy for a moment. Nobody has to know.
    refuse({ 'Only alpha': 1 })
    const first = w.look()
    const { again } = await until(async () => {
      const { run } = await w.tidy()
      return run?.again && run
    }, 'the second try')
    assert.equal(again, 1)
    assert.deepEqual(await first, { id: null, token: null, found: 1 })
    const firstAsked = w.asked()
    assert.equal(firstAsked.filter((prompt) => prompt.includes('Only alpha')).length, 2)
    assert.ok(firstAsked.some((prompt) => !prompt.includes('Only alpha')))
    assert.deepEqual([(await room()).missed, (await room()).fresh], [0, 0])

    // Without an answer to one of them, what the other one has found is there.
    const [open] = (await room()).changes
    await w.ask({ op: 'memoryApply', place: w.id, change: open.id })
    w.says()
    await w.ask({ op: 'memoryRestore', token: (await room()).done[0].token })
    refuse({ 'Only alpha': 9 })
    const { found, missed } = await w.look()
    assert.deepEqual([found, missed], [0, (await room()).missed])
    assert.ok(missed >= 2 && missed < 6, String(missed))
    const againAsked = w.asked().slice(firstAsked.length)
    assert.equal(againAsked.filter((prompt) => prompt.includes('Only alpha')).length, 3)
    assert.ok(againAsked.some((prompt) => !prompt.includes('Only alpha')))
    const asked = w.asked().length

    // Asked again, it is only about these.
    refuse({})
    const rest = { op: 'memoryLook', place: w.id, language: 'English', missed: true }
    assert.deepEqual((await w.ask(rest)).memory, { id: null, token: null, found: 0 })
    assert.equal(w.asked().length, asked + 1)
    assert.match(w.asked().at(-1), /Only alpha/)
    assert.equal((await room()).missed, 0)
    assert.deepEqual((await w.ask(rest)).memory, { id: null, token: null, found: 0 }, 'nothing is left')
    assert.equal(w.asked().length, asked + 1)
  },
)

test('memories without words for the search get some', { timeout: 120000 }, async (t) => {
  const given = {
    'run.md': ['unit test', 'quality check', 'pnpm test'],
    'again.md': ['regression'],
    'port.md': ['localhost', 'Sommer-2026!', 'địa chỉ'],
  }
  /** What becomes of these: without what the note says anyway, and without a password. */
  const words = {
    'run.md': 'unit test, quality check',
    'again.md': 'regression',
    'port.md': 'localhost, địa chỉ',
  }
  const start = async () => {
    const w = await shop(t, '')
    const notes = Object.entries(given).map(([id, words]) => ({ id, words }))
    w.put('words.txt', JSON.stringify({ notes }))
    const room = async () => (await w.tidy()).places[0]
    const named = (text, name) => text.replace('\nmetadata:', `\nsearch: ${words[name]}\nmetadata:`)
    return { ...w, room, named }
  }
  const w = await start()
  w.says(merge)
  const before = (await w.room()).words
  assert.deepEqual([before.notes, before.questions, before.tokens > 0], [3, 1, true])
  const find = async (text) =>
    (await w.ask({ op: 'memoryFind', text, count: 5, place: w.id })).list.map((hit) => hit.title)
  assert.deepEqual(await find('localhost'), [])

  // One look asks both, and all memories wait as one change.
  assert.equal((await w.look()).found, 2)
  assert.equal(w.asked().length, 2)
  assert.ok(!w.asked().join().includes('Sommer-2026'), 'a password stays here')
  const { changes, words: rest } = await w.room()
  assert.deepEqual([changes.map((c) => c.kind), rest.notes], [['merge', 'words'], 0])
  const change = changes[1]
  assert.deepEqual([change.safe, change.fate, change.notes.length], [true, 'make', 3])
  assert.deepEqual(change.added.map((f) => f.text).sort(), Object.values(words).sort())
  assert.deepEqual(w.files(), w.notes, 'nothing was changed yet')

  // Only the line with the words is new, and it can be taken back.
  const { token } = (await w.ask({ op: 'memoryApply', place: w.id, change: change.id })).memory
  const now = Object.entries(w.notes).map(([name, text]) => [
    name,
    words[name] ? w.named(text, name) : text,
  ])
  assert.deepEqual(w.files(), Object.fromEntries(now))
  assert.deepEqual(await find('localhost'), ['Dev server'])
  const [done] = (await w.room()).done
  assert.deepEqual([done.kind, done.count, done.id, done.auto], ['words', 3, null, false])
  await w.ask({ op: 'memoryRestore', token })
  assert.deepEqual(w.files(), w.notes)

  // The user did not want them, so nobody is asked about these again.
  const only = { op: 'memoryLook', place: w.id, language: 'English', words: true }
  assert.deepEqual((await w.ask(only)).memory, { id: null, token: null, found: 0 })
  assert.equal(w.asked().length, 2)

  // By itself, the words come before the merge, so the memory that stays is found by those of both.
  const other = await start()
  other.says(merge)
  await other.ask({ op: 'memoryAuto', on: true, language: 'English' })
  const { tidied } = await until(async () => {
    const all = await other.ask({ op: 'list' })
    return all.tidied && all
  }, 'the changes')
  assert.deepEqual([tidied.place, tidied.count], [other.id, 4])
  assert.match(other.files()['run.md'], /\nsearch: unit test, quality check, regression\n/)
  assert.deepEqual((await other.room()).changes, [])
})

test('it works by itself only after the user has turned it on', { timeout: 120000 }, async (t) => {
  const w = await shop(t)
  w.says(merge)
  await w.ask({ op: 'memoryAuto', on: true, language: 'Tiếng Việt' })
  const { tidied } = await until(async () => {
    const all = await w.ask({ op: 'list' })
    return all.tidied && all
  }, 'the change')
  assert.deepEqual([tidied.place, tidied.count], [w.id, 1])
  assert.match(w.asked()[0], /Tiếng Việt/)
  const { places, auto } = await w.tidy()
  assert.deepEqual([auto, places[0].changes, places[0].done.map((d) => d.auto)], [true, [], [true]])
  assert.equal(w.files()['again.md'], undefined)
  await w.ask({ op: 'memoryRestore', token: places[0].done[0].token })
  assert.deepEqual(w.files(), w.notes)
  await w.ask({ op: 'memoryAuto', on: false, language: 'English' })
  assert.equal((await w.tidy()).auto, false)

  // A client that gives no answer is told about, but only on the page.
  const other = await shop(t)
  other.put('answer.txt', 'no')
  await other.ask({ op: 'memoryAuto', on: true, client: 'claude', language: 'English' })
  const { problem, client } = await until(async () => {
    const found = await other.tidy()
    return found.problem && found
  }, 'the problem')
  assert.deepEqual([problem.code, client], ['tidyAnswer', 'claude'])
  assert.deepEqual(other.files(), other.notes)
})

test('by itself it decides everything but contradictions', { timeout: 120000 }, async (t) => {
  const w = await shop(t)
  const move = (find, put) => ({
    ...{ type: 'update', targets: ['port.md'], confidence: 0.6, edits: [{ find, put }] },
    evidence: [{ entry: 'run.md', quote: 'before you say that a change is done.' }],
    ...{ summary: 'The port has changed', reason: 'The run note is newer' },
  })
  const room = async () => (await w.tidy()).places[0]
  w.put('answer.txt', 'no')
  await w.ask({ op: 'memoryAuto', place: w.id, on: true, language: 'English' })
  await until(async () => (await w.tidy()).problem, 'the first look, which has no answer yet')

  // Not everything in it is proven. It is made, and says so.
  const old = 'The dev server is on port 5173.'
  w.says(move(old, 'The dev server is on port 5180.'))
  w.put('check.txt', JSON.stringify({ changes: [{ change: 1, lost: [], unproven: [1] }] }))
  const first = await w.look()
  assert.deepEqual([first.found, first.made], [0, 1])
  const [made] = (await room()).done
  assert.deepEqual([made.auto, made.guess, made.reason], [true, true, 'The run note is newer'])
  assert.deepEqual([made.gone[0].text, made.added[0].doubt], [old, true])
  assert.match(w.files()['port.md'], /port 5180/)

  // Its old version comes back, and the same is not done again.
  await w.ask({ op: 'memoryRestore', token: [made.token] })
  assert.deepEqual(w.files(), w.notes)
  assert.deepEqual([(await w.look()).made, (await room()).done], [undefined, []])

  // Something would get lost, so it stays as it is, and nobody is asked.
  const lossy = move(old, 'There is no dev server.')
  w.says({ ...lossy, evidence: [{ entry: 'again.md', quote: 'say a change is done.' }] })
  w.put('check.txt', JSON.stringify({ changes: [{ change: 1, lost: [1], unproven: [] }] }))
  assert.equal((await w.look()).found, 0)
  assert.deepEqual(
    (await room()).changes.map((c) => [c.kind, c.fate]),
    [['update', 'leave']],
  )
  assert.deepEqual(w.files(), w.notes)

  // Two of them disagree. That is for the user, and one click says which one is right.
  const quotes = ['say that a change is done.', 'say a change is done.']
  w.says({
    ...{ type: 'conflict', targets: ['run.md', 'again.md'], edits: [], confidence: 0.9 },
    evidence: ['run.md', 'again.md'].map((entry, i) => ({ entry, quote: quotes[i] })),
    ...{ summary: 'They do not agree', reason: 'Nothing shows it' },
  })
  const look = await w.look()
  assert.deepEqual([look.found, look.made], [1, undefined])
  const open = (await room()).changes.find((c) => c.kind === 'conflict')
  assert.deepEqual([open.fate, open.picks], ['ask', [0, 1]])
  assert.deepEqual(w.files(), w.notes)
  const { token } = (await w.ask({ op: 'memoryApply', place: w.id, change: open.id, right: 0 })).memory
  assert.match(w.files()['again.md'], /before you say that a change is done\./)
  assert.equal(w.files()['run.md'], w.notes['run.md'])
  assert.ok(!(await room()).changes.some((c) => c.kind === 'conflict'))
  // Taken back, it is a contradiction again.
  await w.ask({ op: 'memoryRestore', token })
  assert.deepEqual(w.files(), w.notes)
  assert.ok((await room()).changes.some((c) => c.id === open.id))
})

test('it can work by itself in one project only', { timeout: 120000 }, async (t) => {
  const w = await shop(t)
  w.says(merge)
  const second = w.init('second'),
    auto = (more) => w.ask({ op: 'memoryAuto', language: 'English', ...more })
  const on = ({ agents }) => agents.filter((a) => a.memoryAuto).map((a) => a.id)
  assert.deepEqual(on(await w.ask({ op: 'list' })), [])
  w.put('hold', '')
  // The answer already shows it on, and that somebody compares there.
  assert.deepEqual(on(await auto({ place: w.id, on: true })), [w.id])
  const { run } = await w.tidy()
  assert.deepEqual([run.place, run.auto], [w.id, true])
  fs.rmSync(path.join(w.base, 'hold'))
  await until(async () => (await w.tidy()).places[0].done.length, 'the change')
  assert.equal(w.files()['again.md'], undefined)

  const all = () => w.ask({ op: 'memoryTidy' })
  assert.deepEqual([(await all()).auto, (await all()).except], [false, [w.id]])
  assert.equal((await w.ask({ op: 'memoryTidy', place: second })).auto, false)
  // For all of them it counts everywhere, until one of them is taken out.
  assert.deepEqual(on(await auto({ on: true, client: 'claude' })).sort(), [w.id, second].sort())
  assert.deepEqual(on(await auto({ place: second, on: false })), [w.id])
  const { client, except } = await all()
  assert.deepEqual([client, except], ['claude', [second]])
  assert.deepEqual(on(await auto({ on: false })), [])
  const nowhere = await w.reply({ op: 'memoryAuto', place: 'nowhere', on: true, language: 'English' })
  assert.equal(nowhere.message.code, 'memoryGone')
})
