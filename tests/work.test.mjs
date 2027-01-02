// The chat beside a picture, a video or a text, in a home of its own with clients that only act: who gets
// a message, what it says about the file, and what is linked to it afterwards.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { home, until } from './home.mjs'
import { rolloutClient } from './teamChatClient.mjs'
import { workClient } from './workClient.mjs'

const cover = 'posters/cover.svg'
const member = (id, name, client) => ({
  ...{
    id,
    name,
    client,
    title: 'Painter',
    role: 'builder',
    defaults: 'builder@1',
    look: { hat: 'hat' },
  },
  ...{ memory: { mode: 'private' }, prompt: 'Private role', always: [] },
  skills: { project: false, own: [], off: [], texts: {} },
  servers: { project: false, own: [], off: [], right: 'ask', rights: {}, tools: {} },
})

async function project(t, members = []) {
  const w = await home(t, { claude: workClient, codex: rolloutClient }, { codex: 'bin/codex.js' })
  w.dir('codex/sessions')
  const db = new DatabaseSync(path.join(w.env.CODEX_HOME, 'state_5.sqlite'))
  db.exec(
    'CREATE TABLE threads(id TEXT,rollout_path TEXT,created_at INT,updated_at INT,source TEXT,cwd TEXT,title TEXT,archived INT)',
  )
  db.close()
  const id = w.init('pictures')
  w.put('pictures/' + cover, '<svg>first</svg>')
  w.start()
  await w.mode(id, 'images')
  if (members.length) await w.ask({ op: 'teamSave', id, revision: 0, members })
  const look = (kind = 'picture') => w.ask({ op: 'workLook', id, kind })
  const read = () => w.ask({ op: 'teamRead', id, history: true })
  /** What a message is about, as the page has it from the list. */
  const about = async (file = cover, place, kind) => {
    const { items } = await look(kind)
    const item = items.find((x) => x.versions.some((v) => v.file === file))
    const { stamp } = item.versions.find((v) => v.file === file)
    return { item: item.key, file, stamp, ...(place && { place }) }
  }
  const message = (key, text, more) => ({
    ...{ op: 'teamAsk', id, key, text, mode: 'ask', locale: 'en', members: [], client: 'claude' },
    ...more,
  })
  const ask = async (key, text, more = {}) =>
    w.ask(message(key, text, { work: more.work ?? (await about()), ...more }))
  const round = async (key) => (await read()).questions.find((q) => q.id === key)
  const ends = (key, state = 'done') =>
    until(
      async () => {
        const q = await round(key)
        const [a] = q?.answers ?? []
        return a?.state === state && q
      },
      `${key} is ${state}`,
      20000,
    )
  const turns = () =>
    fs.existsSync(w.env.OPENCODE_DB + '.turns')
      ? fs
          .readFileSync(w.env.OPENCODE_DB + '.turns', 'utf8')
          .trim()
          .split('\n')
          .map((x) => JSON.parse(x))
      : []
  const has = (file) => fs.readFileSync(path.join(w.base, 'pictures', file), 'utf8')
  return { w, id, look, read, about, message, ask, round, ends, turns, has }
}

test(
  'Main answers about a picture without a team, and a change becomes the next version',
  { timeout: 60000 },
  async (t) => {
    const { w, id, look, read, about, ask, ends, turns, has } = await project(t)
    await ask('q-first', 'What works here?', {
      work: await about(cover, { kind: 'point', x: 0.25, y: 0.5 }),
    })
    const first = await ends('q-first')
    const [said] = turns()
    assert.match(
      said.input,
      /^What works here\?\n\nThis is about the project file posters\/cover\.svg\./,
    )
    assert.match(said.input, /25\.0% of the width from the left, 50\.0% of the height from the top/)
    assert.match(said.input, /save the result as posters\/cover-v2\.svg and leave posters\/cover\.svg/)
    assert.equal(said.cwd, path.join(w.base, 'pictures'))
    const [answer] = first.answers
    assert.equal(answer.member, '_main')
    assert.equal(answer.client, 'claude')
    assert.deepEqual(answer.made ?? [], [])
    assert.deepEqual(first.work.place, { kind: 'point', x: 0.25, y: 0.5 })
    // It is the agent of the project, so it is no member and belongs to no chat of the team.
    assert.deepEqual((await read()).members, [])
    assert.equal(said.env.FLEDGENT_SESSION_MEMBER, undefined)
    assert.ok(!Object.keys(said.env).some((key) => key.startsWith('FLEDGENT_TEAM')))

    await ask('q-second', 'Change the moon', { parent: 'q-first' })
    const second = await ends('q-second')
    assert.deepEqual(
      second.answers[0].made.map((x) => x.file),
      ['posters/cover-v2.svg'],
    )
    assert.equal(second.answers[0].changed, undefined)
    assert.equal(has(cover), '<svg>first</svg>')
    // The same session goes on, and it is an ordinary one.
    assert.equal(second.answers[0].session, answer.session)
    assert.equal(turns()[1].pid, said.pid)
    const list = await w.ask({ op: 'terminalList' })
    assert.equal(list.length, 1)
    assert.equal(list[0].id, answer.session)
    assert.equal(list[0].member, undefined)
    const { items } = await look()
    assert.equal(items.length, 1)
    assert.deepEqual(
      items[0].versions.map((v) => [v.file, v.n]),
      [
        [cover, 1],
        ['posters/cover-v2.svg', 2],
      ],
    )

    // Closed or not, a follow-up opens the same conversation once more.
    await w.ask({ op: 'terminalClose', id: answer.session })
    await ask('q-third', 'Is it better now?', {
      parent: 'q-first',
      work: await about('posters/cover-v2.svg'),
    })
    await ends('q-third')
    const third = turns()[2]
    assert.equal(third.resume, said.sessionId)
    assert.match(
      third.input,
      /save the result as posters\/cover-v3\.svg and leave posters\/cover-v2\.svg/,
    )
    await w.ask({ op: 'teamForget', id, key: 'q-first' })
    assert.deepEqual((await read()).questions, [])
  },
)

test(
  'another client and a member have chats of their own, and Main goes on with the first',
  { timeout: 90000 },
  async (t) => {
    const { w, id, about, message, ask, ends, turns } = await project(t, [
      member('m-ada', 'Ada', 'claude'),
    ])
    await ask('q-main', 'What is this?')
    const main = await ends('q-main')
    await ask('q-codex', 'And you?', { client: 'codex' })
    const codex = await ends('q-codex')
    assert.equal(codex.answers[0].client, 'codex')
    assert.match(codex.answers[0].text, /^Ready in/)
    await ask('q-ada', 'Your turn', { members: ['m-ada'] })
    const ada = await ends('q-ada')
    assert.equal(ada.answers[0].name, 'Ada')
    assert.equal(turns().at(-1).env.FLEDGENT_SESSION_MEMBER, 'm-ada')
    const sessions = [main, codex, ada].map((q) => q.answers[0].session)
    assert.equal(new Set(sessions).size, 3)
    await ask('q-again', 'Once more', { parent: 'q-main' })
    assert.equal((await ends('q-again')).answers[0].session, sessions[0])
    // A chat belongs to one agent and one work, so neither can be taken for the other.
    const work = await about()
    const refused = async (more) => {
      const { ok } = await w.reply(message('q-wrong', 'Hello', { work, ...more }))
      assert.equal(ok, false, JSON.stringify(more))
    }
    await refused({ parent: 'q-ada' })
    await refused({ parent: 'q-main', work: { ...work, item: 'posters/else.svg' } })
    await refused({ members: ['m-nobody'] })
    await refused({ members: ['m-ada', 'm-nobody'] })
    await refused({ work: undefined })
    // Team chats have only their own.
    await w.ask({
      op: 'teamAsk',
      id,
      key: 'q-team',
      text: 'Hello',
      mode: 'ask',
      locale: 'en',
      members: ['m-ada'],
    })
    const team = await ends('q-team')
    assert.equal(team.work, undefined)
    assert.ok(!sessions.includes(team.answers[0].session))
  },
)

test(
  'what is no longer the same on the disk is never sent, and an old version is never lost',
  { timeout: 90000 },
  async (t) => {
    const { w, id, look, about, message, ask, ends, has, turns } = await project(t)
    const old = await about()
    w.put('pictures/' + cover, '<svg>somebody has changed it</svg>')
    const refused = async (work, kind) => {
      const { ok, message: said } = await w.reply(message('q-no', 'Change it', { work }))
      assert.equal(ok, false)
      assert.equal(said.code, kind)
    }
    await refused(old, 'workChanged')
    await refused({ ...old, file: 'posters/cover-v9.svg' }, 'workGone')
    await refused({ ...old, file: '../outside.svg' }, 'invalidInput')
    assert.deepEqual(turns(), [])
    // The agent does not keep to it and writes over the file. The version of the message comes back.
    await ask('q-over', 'Overwrite it')
    const over = await ends('q-over')
    assert.equal(over.answers[0].changed, true)
    assert.equal(over.work.kept, true)
    assert.equal(has(cover), 'written over')
    const back = await w.ask({ op: 'workBack', id, key: 'q-over' })
    assert.equal(back, 'posters/cover-v2.svg')
    assert.equal(has(back), '<svg>somebody has changed it</svg>')
    assert.equal(has(cover), 'written over')
    // A file with another name belongs to the message too, because its session has written it.
    await ask('q-else', 'Put it elsewhere', { parent: 'q-over' })
    assert.deepEqual(
      (await ends('q-else')).answers[0].made.map((x) => x.file),
      ['posters/other-idea.svg'],
    )
    assert.equal((await look()).items.length, 2)
  },
)

test(
  'a late answer belongs to its message, and can be stopped, can fail and can wait',
  { timeout: 90000 },
  async (t) => {
    const { w, id, about, ask, ends, round, turns } = await project(t)
    await ask('q-late', 'Hold and change it')
    await until(() => turns().length === 1, 'the client has it', 15000)
    // Meanwhile somebody saves the version that was asked for, so the name of the next message is free.
    const other = await about()
    await ask('q-stop', 'Hold on', { work: other })
    await until(() => turns().length === 2, 'the second one', 15000)
    assert.match(turns()[1].input, /as posters\/cover-v3\.svg/)
    await w.ask({ op: 'teamStop', id, key: 'q-stop' })
    await ends('q-stop', 'stopped')
    assert.equal(fs.readFileSync(w.env.OPENCODE_DB + '.escape', 'utf8'), '1\n')
    assert.equal((await round('q-late')).answers[0].state, 'working')
    fs.writeFileSync(w.env.OPENCODE_DB + '.go', '')
    const late = await ends('q-late')
    assert.deepEqual(
      late.answers[0].made.map((x) => x.file),
      ['posters/cover-v2.svg'],
    )

    await ask('q-wait', 'Needs approval to change it')
    const waiting = await until(
      async () => {
        const [a] = (await round('q-wait')).answers
        return a.waiting && a
      },
      'it asks',
      15000,
    )
    await w.ask({ op: 'terminalWrite', id: waiting.session, text: 'y' })
    assert.deepEqual(
      (await ends('q-wait')).answers[0].made.map((x) => x.file),
      ['posters/cover-v3.svg'],
    )
    // Its session ends in the middle, and a client that is not on this computer is not asked.
    await ask('q-broken', 'Break')
    const broken = await ends('q-broken', 'stopped')
    assert.deepEqual(broken.answers[0].made ?? [], [])
    await ask('q-absent', 'Change it', { client: 'opencode' })
    await ends('q-absent', 'skipped')
  },
)

test('a passage and a moment reach the client as they were chosen', { timeout: 90000 }, async (t) => {
  const { w, about, message, ask, ends, turns } = await project(t)
  const text = '# One\n\nIt was late. 🌙\n\nIt was late. 🌙\n'
  w.put('pictures/story.md', text)
  const start = text.lastIndexOf('It was'),
    end = start + 'It was late. 🌙'.length
  const place = { kind: 'text', start, end, text: text.slice(start, end) }
  await ask('q-text', 'Shorter?', { work: await about('story.md', place, 'text') })
  await ends('q-text')
  assert.match(
    turns()[0].input,
    /Selected text in line 5: "It was late\. 🌙" This text stands there 2 times, and number 2 is meant\./,
  )
  // The same words at another place are not what was chosen.
  const wrong = { ...place, start: start - 1, end: end - 1 }
  const { ok } = await w.reply(
    message('q-bad', 'Shorter?', { work: await about('story.md', wrong, 'text') }),
  )
  assert.equal(ok, false)
  w.put('pictures/film.mp4', 'not a real one')
  await ask('q-time', 'Too fast?', {
    work: await about('film.mp4', { kind: 'time', from: 61.5, to: 64, name: 'Harbor' }, 'video'),
  })
  await ends('q-time')
  assert.match(turns()[1].input, /Selected time: Harbor, 01:01\.5 to 01:04\.0\./)
  const point = await w.reply(
    message('q-point', 'Here?', {
      work: await about('story.md', { kind: 'point', x: 0, y: 0 }, 'text'),
    }),
  )
  assert.equal(point.ok, false)
})

test('one version is approved at a time, and it says when its file has changed', async (t) => {
  const { w, id, look } = await project(t)
  w.put('pictures/posters/cover-v2.svg', '<svg>second</svg>')
  const [item] = (await look()).items
  const approve = (v, on = true) =>
    w.ask({ op: 'workApprove', id, kind: 'picture', item: item.key, file: v.file, stamp: v.stamp, on })
  const [one, two] = item.versions
  assert.equal((await approve(one)).approved.file, one.file)
  const both = await approve(two)
  assert.deepEqual([both.approved.file, both.approved.same], [two.file, true])
  // The file of the project says so, and nothing else has to be asked.
  const file = path.join(w.env.FLEDGENT_HOME, 'projects', id, 'files/project.json')
  const kept = () => JSON.parse(fs.readFileSync(file, 'utf8')).approved
  const sha256 = createHash('sha256').update('<svg>second</svg>').digest('hex')
  assert.deepEqual(kept(), [{ file: two.file, sha256 }])
  // Another time, as after a checkout, changes nothing as long as the picture is the same.
  const disk = path.join(w.base, 'pictures', two.file)
  fs.utimesSync(disk, 1e9, 1e9)
  const [again] = (await look()).items
  assert.notEqual(again.versions[1].stamp, two.stamp)
  assert.deepEqual(again.approved, { file: two.file, same: true })
  w.put('pictures/posters/cover-v2.svg', '<svg>changed since</svg>')
  assert.equal((await look()).items[0].approved.same, false)
  const late = await w.reply({
    ...{
      op: 'workApprove',
      id,
      kind: 'picture',
      item: item.key,
      file: two.file,
      stamp: two.stamp,
      on: true,
    },
  })
  assert.equal(late.ok, false)
  const now = (await look()).items[0].versions[1]
  assert.equal((await approve(now, false)).approved, undefined)
  assert.equal(kept(), undefined)
})
