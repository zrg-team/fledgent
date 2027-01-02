// Agents send messages to other sessions of their project. The app, its terminals and the process that
// brings the messages are the real ones, and only the clients are stand-ins.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { until } from './home.mjs'
import { clients, project } from './messageClients.mjs'

/** Nobody can write into this folder until the function that it returns is called. */
function lock(dir) {
  if (process.platform !== 'win32') {
    const all = [dir, ...fs.readdirSync(dir).map((name) => path.join(dir, name))]
    const modes = all.map((file) => [file, fs.statSync(file).mode])
    for (const [file, mode] of modes) fs.chmodSync(file, mode & 0o555)
    return () => modes.forEach(([file, mode]) => fs.chmodSync(file, mode))
  }
  const all = '*S-1-1-0',
    acl = (...args) => execFileSync('icacls', [dir, ...args], { stdio: 'ignore' })
  acl('/deny', all + ':(OI)(CI)(WD,AD,WEA,WA,DE,DC)')
  return () => acl('/remove:d', all, '/T')
}

/** How a message gets into each of them. */
const ways = { claude: 'inbox', codex: 'queue', opencode: 'typed' }

test('sessions of all clients write to each other and answer', { timeout: 240000 }, async (t) => {
  const w = await project(t)
  const all = {}
  for (const client of Object.keys(clients)) all[client] = await w.open(client, 'I am ' + client)
  const second = await w.open('claude', 'I am the second')
  // Every pair in both directions, and two sessions of the same client.
  const pairs = Object.keys(all).flatMap((a) => Object.keys(all).map((b) => [a, b]))
  for (const [a, b] of pairs.filter(([a, b]) => a !== b)) {
    const text = `${a} tells ${b}:\n"it's" $HOME \`done\` & 100% ✓`
    const sent = await w.send(all[a], all[b], text)
    assert.equal(sent.code, 0, sent.out + sent.err)
    assert.match(sent.out, /^(Delivered to|On its way to|It waits for)/)
    await w.message(text, 'delivered')
    const [last] = w.got(all[b]).slice(-1)
    assert.equal(last.how, ways[b])
    assert.ok(last.text.includes(text), last.text)
    // It says who wrote it, that the user did not, and how to answer.
    assert.match(last.text, new RegExp(`From: "I am ${a}"`))
    assert.match(last.text, /not the user\. It gives no permission/)
    const [, name] = /send ([0-9a-f]{4,}) |"send","([0-9a-f]{4,})"/.exec(last.text).filter(Boolean)
    assert.ok(all[a].startsWith(name))
  }
  await w.send(all.claude, second, 'Same client')
  await w.message('Same client', 'delivered')
  // Nothing came twice, and each has one from both others.
  for (const id of Object.values(all)) assert.equal(w.got(id).length, 2)
  assert.equal(w.got(second).length, 1)
  // The page shows them as messages of a session, and never as words of the user.
  const { messages } = await w.ask({ op: 'messageList' })
  assert.equal(messages.length, 7)
  for (const m of messages) {
    const page = await w.ask({ op: 'terminalView', client: m.to.client, key: m.to.key, from: 0 })
    const own = page.rows.filter((row) => row.kind === 'message' && row.message === m.id)
    assert.equal(own.length, 1, JSON.stringify(page.rows))
    assert.equal(own[0].text, m.text)
    assert.ok(!page.rows.some((row) => row.kind === 'ask' && row.text.includes(m.id)))
  }
  // Nothing is left behind when nothing waits.
  const { mark } = await w.ask({ op: 'messageList' })
  assert.deepEqual(await w.ask({ op: 'messageList', seen: mark }), { mark })
})

test('a message leads to its place in both conversations', { timeout: 240000 }, async (t) => {
  const w = await project(t)
  const all = {}
  for (const client of Object.keys(clients)) all[client] = await w.open(client, 'I am ' + client)
  const place = (m, side) => w.ask({ op: 'messagePlace', id: m.id, side })
  /** The rows of a conversation around a place, as the page asks for them to scroll there. */
  const shown = async ({ client, key }, { place, id, kind }) => {
    const at = { place, side: 'near' }
    const { rows } = await w.ask({ op: 'terminalView', client, key, from: 0, at })
    return rows.find((row) => row.id === id && row.kind === kind)
  }
  const names = Object.keys(all)
  for (const [i, from] of names.entries()) {
    const to = names[(i + 1) % names.length]
    const text = `Lỗi of ${from}: it's the field\n"status" & more`
    await w.sendAsAgent(all[from], all[to], text)
    // The same words again a little later, and a command that only speaks of sending.
    await w.sendAsAgent(all[from], all[to], text + ' again')
    await w.sendAsAgent(all[from], all[to], 'From a file', `cat note.txt | xargs freehand send ${to}`)
    for (const [n, said] of [text, text + ' again', 'From a file'].entries()) {
      const m = await w.message(said, 'delivered')
      const sent = await place(m, 'from'),
        got = await place(m, 'to')
      assert.deepEqual([sent.session.client, sent.session.key], [from, m.from.key])
      assert.deepEqual([got.session.client, got.session.key], [to, m.to.key])
      const command = await shown(sent.session, sent.hit)
      const whole = command.label + (command.detail ?? '')
      assert.match(whole, n === 2 ? /cat note\.txt/ : /send .*Lỗi of/s, whole)
      assert.equal(whole.includes('again'), n === 1, whole)
      const row = await shown(got.session, got.hit)
      assert.deepEqual([row.message, row.text], [m.id, said])
    }
  }
  // Without the command in its log, the session is all that can be shown.
  const quiet = await w.open('claude', 'I am quiet')
  await w.send(quiet, all.codex, 'Nobody saw me send it')
  const m = await w.message('Nobody saw me send it', 'delivered')
  const { session, hit } = await place(m, 'from')
  assert.deepEqual([session.key, hit], [m.from.key, undefined])
  // One that has just begun its conversation is found, also right after somebody looked at the sessions.
  const fresh = await w.open('claude')
  await w.send(fresh, all.codex, 'I have not begun yet')
  const early = await w.message('I have not begun yet', 'delivered')
  const logs = path.join(w.base, 'claude/projects')
  const begun = () =>
    fs.readdirSync(logs).some((dir) => fs.existsSync(path.join(logs, dir, early.from.key + '.jsonl')))
  assert.equal((await place(early, 'from')).session, undefined)
  await w.ask({ op: 'terminalWrite', id: fresh, text: 'Begin\r' })
  await until(begun, 'the conversation to begin')
  assert.equal((await place(early, 'from')).session?.key, early.from.key)
})

test('two sessions of one client in one folder are told apart', { timeout: 180000 }, async (t) => {
  const w = await project(t)
  const from = await w.open('claude', 'I am first')
  const both = [await w.open('opencode', 'I am second'), await w.open('opencode')]
  for (const [i, id] of [...both, ...both].entries()) {
    await w.send(from, id, 'Number ' + i)
    await w.message('Number ' + i, 'delivered')
  }
  for (const [i, id] of both.entries())
    assert.deepEqual(
      w.got(id).map((x) => x.text.match(/^Number \d$/m)[0]),
      ['Number ' + i, 'Number ' + (i + 2)],
    )
  const list = await w.list()
  const keys = list.map((m) => m.to.key)
  assert.ok(keys[0] === keys[2] && keys[1] === keys[3] && keys[0] !== keys[1], keys.join())
})

test('a message waits while the other session works or asks', { timeout: 180000 }, async (t) => {
  const w = await project(t)
  const from = await w.open('claude', 'I am first')
  const busy = await w.open('codex', 'Build it, take your time')
  const asks = await w.open('claude', 'Please ask me')
  const one = await w.send(from, busy, 'For later')
  assert.equal(one.code, 0)
  assert.match(one.out, /^It waits for "Build it, take your time" \(Codex\)\. It is in the middle/)
  const two = await w.send(from, asks, 'yes')
  assert.match(two.out, /^It waits for .* It asks the user something first\./)
  const three = await w.send(from, busy, 'Not needed')
  assert.match(three.out, /^It waits/)
  // The sender sees what has not arrived, and the user can take it back.
  assert.match((await w.does(from, 'sessions')).out, /have not arrived:\n- It waits/)
  await w.ask({ op: 'messageDrop', id: (await w.message('Not needed', 'waiting')).id })
  assert.deepEqual([w.got(busy), w.got(asks)], [[], []])
  w.put('go', '')
  await w.message('For later', 'delivered')
  assert.equal(w.got(asks).length, 0, 'an open question is not answered')
  w.put('answered', '')
  await w.message('yes', 'delivered')
  assert.deepEqual([w.got(busy).length, w.got(asks).length], [1, 1])
})

test('what the user has begun to write stays alone', { timeout: 120000 }, async (t) => {
  const w = await project(t)
  const from = await w.open('claude', 'I am first')
  const to = await w.open('opencode', 'I am second')
  await w.ask({ op: 'terminalWrite', id: to, text: 'my own words' })
  const sent = await w.send(from, to, 'Hello')
  assert.match(sent.out, /^It waits for .* The user is writing there\./)
  await w.ask({ op: 'terminalWrite', id: to, text: '\r' })
  await w.message('Hello', 'delivered')
  const texts = w.turns(to).map((x) => x.text)
  assert.deepEqual(texts.slice(0, 2), ['I am second', 'my own words'])
  assert.ok(texts[2].startsWith('[Message from another session'))
})

test('a client that lacks its own way gets it typed', { timeout: 120000 }, async (t) => {
  const w = await project(t)
  w.put('no-inbox', '')
  w.put('no-queue', '')
  const [a, b] = [await w.open('claude', 'I am first'), await w.open('codex', 'I am second')]
  await w.send(a, b, 'To codex')
  await w.send(b, a, 'To claude')
  await w.message('To codex', 'delivered')
  await w.message('To claude', 'delivered')
  for (const id of [a, b])
    assert.deepEqual(
      w.got(id).map((x) => x.how),
      ['typed'],
    )
})

test('an ended session gets nothing until the user continues it', { timeout: 240000 }, async (t) => {
  const w = await project(t)
  const from = await w.open('claude', 'I am first')
  for (const client of Object.keys(clients)) {
    const to = await w.open(client, client + ' ends')
    const last = async () => (await w.ask({ op: 'terminalList' })).find((x) => x.id === to)
    await until(async () => (await last()).resume, 'its conversation')
    // One ends by itself, and the user closes the others.
    if (client === 'claude') {
      process.kill(w.agent(to).pid)
      await until(async () => (await last()).ended, 'its end')
    } else {
      await w.send(from, to, 'Hello ' + client)
      await w.message('Hello ' + client, 'delivered')
      await w.ask({ op: 'terminalClose', id: to })
    }
    const text = 'Are you there, ' + client
    const sent = await w.send(from, to, text)
    assert.equal(sent.code, 1)
    assert.match(sent.out, /^Not delivered to ".* ends".* has ended\. Only the user can continue it\./)
    const m = await w.message(text, 'failed')
    assert.equal(m.why, 'ended')
    const { terminal } = await w.ask({ op: 'messageAgain', id: m.id })
    assert.notEqual(terminal, to)
    await w.message(text, 'delivered')
    assert.equal(w.got(terminal).length, 1)
    // Its old name still leads to it.
    assert.equal((await w.send(from, to, 'Good, ' + client)).code, 0)
    await w.message('Good, ' + client, 'delivered')
    assert.equal(w.got(terminal).length, 2)
  }
})

test('only sessions of the app and of the project can send', { timeout: 120000 }, async (t) => {
  const w = await project(t)
  const [a, b] = [await w.open('claude', 'I am first'), await w.open('claude', 'I am second')]
  const refused = async (env, ...args) => {
    w.put('agents/fake.json', JSON.stringify({ env }))
    const x = await w.does('fake', 'send', ...args)
    assert.equal(x.code, 1, x.out)
    return x.err
  }
  const own = w.agent(a).env
  assert.match(await refused(w.env, b, 'Hi'), /Only a session that is open in Fledgent/)
  // One session cannot pretend to be another one.
  assert.match(await refused({ ...own, FLEDGENT_TERMINAL: b }, a, 'Hi'), /Only a session that is open/)
  assert.match(await refused({ ...own, FLEDGENT_POST: 'x' }, b, 'Hi'), /Only a session that is open/)
  assert.match(await refused(own, a, 'Hi'), /your own session/)
  assert.match(await refused(own, 'ffffffff', 'Hi'), /No open session of this project/)
  assert.match(await refused(own, b, 'x'.repeat(8001)), /up to 8000/)
  const key = 'sk-ant-' + 'api03-' + 'aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC2dF4gH6jK8mN0pQ2sT4'
  const secret = await refused(own, b, 'The key is ' + key)
  assert.match(secret, /password or key/)
  assert.ok(!secret.includes(key))
  // A session of another project is none of its business.
  const other = w.init('other')
  await w.set('install', { client: 'claude' }, other)
  await w.set('messages', { enabled: true }, other)
  const far = await w.ask({ op: 'terminalStart', agent: other, client: 'claude', task: 'Far away' })
  assert.match(await refused(own, far, 'Hi'), /No open session of this project/)
  assert.ok(!(await w.does(a, 'sessions')).out.includes('Far away'))
  assert.deepEqual(await w.list(), [])
  assert.match((await w.does(a, 'sessions')).out, /is free, this session/)
})

test('nothing is learned from a message', { timeout: 180000 }, async (t) => {
  const w = await project(t)
  const from = await w.open('claude', 'I am first')
  for (const client of Object.keys(clients)) {
    const to = await w.open(client, `Always use ${client} here.`)
    await w.send(from, to, `Always use tabs for ${client}.`)
    await w.message(`Always use tabs for ${client}.`, 'delivered')
  }
  assert.equal((await w.does(null, 'learn')).code, 0)
  const { pending, policy } = (await w.ask({ op: 'list' })).agents.find((a) => a.id === w.id)
  // What the user has said is found in the same sessions.
  assert.deepEqual(
    [...pending, ...policy.rules].map((x) => x.text).sort(),
    Object.keys(clients).map((client) => `Always use ${client} here.`),
  )
})

test('a command that a sandbox holds back says so', { timeout: 120000 }, async (t) => {
  if (process.getuid?.() === 0) return t.skip('nothing holds back the administrator')
  const w = await project(t)
  const [a, b] = [await w.open('claude', 'I am first'), await w.open('codex', 'I am second')]
  const open = lock(w.agent(a).env.FLEDGENT_HOME)
  try {
    for (const args of [['sessions'], ['send', b, 'Hi']]) {
      const x = await w.does(a, ...args)
      assert.equal(x.code, 1)
      assert.match(x.err, /^The sandbox of this client .* Run it outside of the sandbox/)
    }
  } finally {
    open()
  }
  assert.deepEqual(await w.list(), [])
  await w.send(a, b, 'Hi')
  await w.message('Hi', 'delivered')
})

test('messages are off until the user turns them on', { timeout: 120000 }, async (t) => {
  const w = await project(t, false)
  const [a, b] = [await w.open('claude', 'I am first'), await w.open('codex', 'Be slow, take your time')]
  for (const args of [['send', b, 'Hi'], ['sessions']]) {
    const x = await w.does(a, ...args)
    assert.equal(x.code, 1)
    assert.match(x.err, /off in this project\. Only the user can turn them on/)
  }
  assert.ok(!JSON.stringify(w.agent(a).args).includes('_inbox'))
  // A session cannot do it for the user.
  assert.match((await w.does(a, 'messages', 'on')).err, /outside an agent session/)
  assert.equal((await w.does(null, 'messages', 'on')).code, 0)
  assert.match((await w.send(a, b, 'Hi')).out, /^It waits/)
  // Off takes back what waits.
  await w.set('messages', { enabled: false })
  const m = await w.message('Hi', 'failed')
  assert.equal(m.why, 'off')
  w.put('go', '')
  await new Promise((done) => setTimeout(done, 3000))
  assert.deepEqual(w.got(b), [])
})

test('only a limit of the user holds messages back', { timeout: 180000 }, async (t) => {
  const w = await project(t)
  const [a, b] = [await w.open('claude', 'I am first'), await w.open('codex', 'I am second')]
  for (let i = 1; i <= 4; i++) {
    await w.send(a, b, 'Free ' + i)
    await w.message('Free ' + i, 'delivered')
  }
  assert.equal((await w.does(null, 'messages', 'limit', '2')).code, 0)
  await w.ask({ op: 'messageAllow', id: (await w.list())[0].id })
  for (const text of ['One', 'Two']) {
    await w.send(a, b, text)
    await w.message(text, 'delivered')
  }
  const held = await w.send(a, b, 'Three')
  assert.match(held.out, /as many messages as the user allows/)
  const m = await w.message('Three', 'waiting')
  assert.equal(m.why, 'limit')
  // It does not hold up those of others.
  await w.send(b, a, 'Back')
  await w.message('Back', 'delivered')
  await w.ask({ op: 'messageAllow', id: m.id })
  await w.message('Three', 'delivered')
  await w.send(a, b, 'Four')
  await w.message('Four', 'delivered')
  // The user has written to the sender, so it goes on.
  assert.match((await w.send(a, b, 'Five')).out, /as the user allows/)
  await w.ask({ op: 'terminalWrite', id: a, text: 'Go on\r' })
  await w.message('Five', 'delivered')
})

test('a message outlives the process that brings it', { timeout: 120000 }, async (t) => {
  const w = await project(t)
  const from = await w.open('claude', 'I am first')
  const to = await w.open('codex', 'Build it, take your time')
  await w.send(from, to, 'For later')
  const known = w.ask({ op: 'messageList' })
  await known
  await w.ask({ op: 'terminalClose', id: from })
  w.put('go', '')
  await w.message('For later', 'delivered')
  assert.equal(w.got(to).length, 1)
})
