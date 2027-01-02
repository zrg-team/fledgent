// Real Team RPCs in a disposable home with a persistent interactive client.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { home, until } from './home.mjs'
import { program } from './program.mjs'
import { DatabaseSync } from 'node:sqlite'
import { chatClient, databaseClient, rolloutClient } from './teamChatClient.mjs'

test(
  'two chats share one agent file but resume their own conversations',
  { timeout: 50000 },
  async (t) => {
    const { w, id, ask, finish, members, log } = await chat(t)
    await ask('q-start', 'First topic')
    const [first] = await finish()
    await w.ask({ op: 'terminalClose', id: first.answers[0].session })
    await w.ask({
      op: 'teamAsk',
      id,
      key: 'q-other',
      mode: 'ask',
      text: 'Separate topic',
      members: [members[0].id],
      locale: 'en',
    })
    await finish()
    await ask('q-back', 'Back to the first topic')
    await finish()
    const folder = path.join(w.env.FLEDGENT_HOME, 'teams', id)
    const read = (key) =>
      JSON.parse(fs.readFileSync(path.join(folder, 'chats', 'chat-' + key + '.json'), 'utf8'))
    const a = read('q-start')
    const b = read('q-other')
    assert.equal(fs.readdirSync(path.join(folder, 'agents')).length, 1)
    assert.equal(fs.readdirSync(path.join(folder, 'chats')).length, 2)
    assert.equal(a.participants[0].agentFile, b.participants[0].agentFile)
    const aId = a.participants[0].sessionId
    const bId = b.participants[0].sessionId
    assert.notEqual(aId, bId)
    assert.deepEqual(
      a.messages.map((m) => m.id),
      ['q-start', 'q-back'],
    )
    assert.deepEqual(
      b.messages.map((m) => m.id),
      ['q-other'],
    )
    assert.deepEqual(
      log().map((turn) => [turn.sessionId, turn.input]),
      [
        [aId, 'First topic'],
        [bId, 'Separate topic'],
        [aId, 'Back to the first topic'],
      ],
    )
  },
)
test(
  'not_related_to_me interrupts only the current group turn and leaves the native session ready',
  { timeout: 60000 },
  async (t) => {
    const { w, id, ask, read, finish, log, members } = await chat(t, 2)
    const db = w.env.OPENCODE_DB
    const load = (file) => fs.existsSync(file) && fs.readFileSync(file, 'utf8')
    const invoke = async (a, code, n) => {
      await w.ask({ op: 'terminalWrite', id: a.session, text: code })
      const file = db + '.pass-' + a.name + '-' + code + n
      const body = await until(() => load(file), 'MCP response ' + code + n, 10000)
      const { init, list, res } = JSON.parse(body)
      assert.equal(init.serverInfo.name, 'fledgent-chat')
      assert.deepEqual(
        list.tools.map((x) => x.name),
        ['not_related_to_me'],
      )
      return res
    }
    await ask('q-start', 'Group kickoff')
    await until(() => log().length === 2, 'both live clients', 12000)
    const [a, b] = (await read()).questions[0].answers
    const first = log().find((m) => m.name === a.name)
    assert.match(first.profile, /not_related_to_me/)
    assert.match(first.profile, /Always answer unmarked direct messages/)
    assert.ok(first.args.includes('--mcp-config'))
    const interrupted = () => load(db + '.interrupt-' + a.name)
    // A caller cannot supply its own recipient or redirect the interrupt.
    assert.equal((await invoke(a, 'x', 1)).isError, true)
    assert.equal(interrupted(), false)
    assert.equal((await invoke(a, 'p', 1)).isError, false)
    await until(() => interrupted() === '1\n', 'one Escape on the passing terminal', 6000)
    const [passed, busy] = (await read()).questions[0].answers
    assert.equal(passed.state, 'quiet')
    assert.equal(passed.text, undefined)
    assert.equal(passed.partial, undefined)
    assert.equal(busy.state, 'working')
    assert.equal(load(db + '.interrupt-' + b.name), false)
    assert.equal((await invoke(a, 'd', 1)).isError, true)
    fs.writeFileSync(db + '.go-' + b.name, 'go')
    const [root] = await finish()
    assert.equal(root.answers[1].text, b.name + ' opened')
    assert.doesNotMatch(JSON.stringify(root), /not_related_to_me|Passed|PASS/)
    const file = path.join(w.env.FLEDGENT_HOME, 'teams', id, 'chats', 'chat-q-start.json')
    await until(
      () =>
        JSON.parse(load(file)).participants.find((p) => p.agentId === members[0].id)?.sessionId ===
        first.sessionId,
      'the passing member’s native session ID was saved',
      10000,
    )

    await ask('q-more', 'Pause now')
    await until(() => log().length === 4, 'next group turn', 10000)
    assert.equal((await invoke(a, 's', 2)).isError, true)
    assert.equal(interrupted(), '1\n')
    assert.equal((await invoke(a, 'p', 2)).isError, false)
    assert.equal((await invoke(b, 'p', 2)).isError, false)
    const [allQuiet] = await finish()
    assert.ok(allQuiet.answers.every((x) => x.state === 'quiet'))
    await ask('q-direct', 'Group kickoff', [members[0]])
    await until(() => log().length === 5, 'direct follow-up', 10000)
    assert.equal((await invoke(a, 'm', 3)).isError, true)
    assert.equal(interrupted(), '1\n2\n')
    fs.writeFileSync(db + '.go-' + a.name, 'go')
    const [direct] = await finish()
    assert.equal(direct.answers[0].state, 'done')
    assert.equal(direct.answers[0].session, a.session)
    assert.equal(log().length, 5)
    assert.equal(log()[4].pid, first.pid)
    assert.equal(log()[4].sessionId, first.sessionId)
    assert.equal(log()[4].input, 'Group kickoff')

    await ask('q-fallback', 'Fallback pass')
    const [fallback] = await finish()
    assert.ok(fallback.answers.every((x) => x.state === 'quiet' && !x.text))
    assert.equal(interrupted(), '1\n2\n')
  },
)

test(
  'multiline group follow-ups stream across tools and leaving closes only this chat',
  { timeout: 75000 },
  async (t) => {
    const { w, id, ask, read, finish, log, members } = await chat(t, 2)
    const terminals = () => w.ask({ op: 'terminalList' })
    const news = async () => (await w.ask({ op: 'terminalList', since: 0 })).chats
    const leave = (turn) => w.ask({ op: 'teamLeave', id, key: 'q-start', turn })
    await ask('q-start', 'Count to 100')
    const [root] = await finish()
    const first = new Map(log().map((m) => [m.name, m]))
    assert.deepEqual((await terminals()).map((t) => t.chat), ['q-start', 'q-start'])
    const activity = (turn, mood) => ({ agent: id, question: 'q-start', turn, mood })
    assert.deepEqual(await news(), [activity('q-start', 'idle')])
    await ask('q-follow', 'rồi ai thắng\nStream the preview')
    await until(() => log().length === 4, 'pasted follow-up reached both members', 12000)
    const advance = () =>
      Promise.all(root.answers.map((a) => w.ask({ op: 'terminalWrite', id: a.session, text: 'y' })))
    for (const m of log().slice(2)) {
      assert.match(m.input, /^\[Teammate replies · context only\]/)
      assert.match(m.input, /\[Team [0-9a-f]{8}\] rồi ai thắng\nStream the preview$/)
      assert.equal(m.sessionId, first.get(m.name).sessionId)
    }
    await advance()
    await until(
      async () =>
        (await read()).questions[0].answers.every(
          (a) => a.partial === 'Reading **the project**.' && !a.waiting,
        ),
      'assistant text before the tool result',
      10000,
    )
    await advance()
    await until(
      async () =>
        (await read()).questions[0].answers.every(
          (a) => a.partial === 'Reading **the project**.\n\nChecking the rules.' && a.waiting,
        ),
      'both real permission prompts',
      10000,
    )
    assert.deepEqual(await news(), [activity('q-follow', 'waiting')])
    const icon = path.join(path.dirname(program), 'fledgent-tray' + path.extname(program))
    const background = JSON.parse(execFileSync(icon, ['--now'], { env: w.env, windowsHide: true }))
    assert.deepEqual(
      background.map((x) => [x.id, x.mood]),
      [[`chat/${id}/q-start`, 'waiting']],
    )
    await advance()
    const [complete] = await finish()
    assert.ok(complete.answers.every((a) => a.state === 'done' && !a.waiting))
    assert.doesNotMatch(
      JSON.stringify(complete),
      /private-input|private-output|pasted_content|partial/,
    )
    await w.ask({
      op: 'teamAsk',
      id,
      key: 'q-other',
      text: 'Other chat',
      mode: 'ask',
      members: [members[0].id],
      locale: 'en',
    })
    const [other] = await finish()
    await ask('q-direct', 'Needs approval', [members[0]])
    await until(() => log().length === 6, 'working on the direct turn', 10000)
    await leave('q-follow')
    assert.equal((await terminals()).length, 3)
    await leave('q-direct')
    await leave('q-direct')
    const waiting = await until(
      async () => {
        const a = (await read()).questions[0].answers[0]
        return a.waiting && a
      },
      'permission survives navigation',
      10000,
    )
    assert.equal((await terminals()).length, 3)
    assert.deepEqual((await news()).find((x) => x.question === 'q-start'), activity('q-direct', 'waiting'))
    await w.ask({ op: 'terminalWrite', id: waiting.session, text: 'y' })
    const [saved] = await finish()
    assert.equal(saved.answers[0].state, 'done')
    assert.equal(saved.answers[0].text, members[0].name + ' turn 3')
    await until(async () => (await terminals()).length === 1, 'other chat remains open', 8000)
    assert.deepEqual(
      (await terminals()).map((x) => x.id),
      [other.answers[0].session],
    )
    assert.deepEqual((await news()).find((x) => x.question === 'q-start'), activity('q-direct', 'idle'))
    await ask('q-back', 'Continue')
    const [back] = await finish()
    assert.ok(back.answers.every((a) => a.state === 'done'))
    assert.equal(log().length, 8)
    for (const m of log().slice(6)) {
      assert.equal(m.sessionId, first.get(m.name).sessionId)
      assert.notEqual(m.pid, first.get(m.name).pid)
      assert.doesNotMatch(m.input, /Other chat|Needs approval|Count to 100|rồi ai thắng/)
    }
    await leave('q-back')
    assert.deepEqual(
      (await terminals()).map((x) => x.id),
      [other.answers[0].session],
    )
  },
)
test(
  'group replies are live to co-recipients during work, without extra turns or directed messages',
  { timeout: 60000 },
  async (t) => {
    const { w, id, ask, read, finish, log, members } = await chat(t, 3)
    await ask('q-start', 'Group kickoff')
    await until(() => log().length === 3, 'members started', 15000)
    const release = (name) => fs.writeFileSync(w.env.OPENCODE_DB + '.go-' + name, 'go')
    release(members[0].name)
    await until(
      async () => (await read()).questions[0].answers[0].state === 'done',
      'first reply',
      12000,
    )
    const lookup = async (session, key) => {
      const file = w.env.OPENCODE_DB + '.live-' + key.replace('?', 'gateway')
      await w.ask({ op: 'terminalWrite', id: session, text: key })
      await until(() => fs.existsSync(file), 'live session lookup', 12000)
      const result = JSON.parse(fs.readFileSync(file, 'utf8'))
      assert.equal(result.status, 0, result.error)
      return JSON.parse(result.data)
    }
    const [root] = (await read()).questions
    assert.match(log()[0].profile, /live replies/)
    const busy = root.answers[1].session
    assert.equal(root.answers[1].state, 'working')
    const shared = [{ from: 'Member 0', text: 'Member 0 opened' }]
    assert.deepEqual(await lookup(busy, '!'), shared)
    assert.equal(log().length, 3)
    await ask('q-private', 'Private question', [members[0]])
    await until(
      async () => (await read()).questions[0].answers[0].state === 'done',
      'direct exchange',
      12000,
    )
    assert.deepEqual(await lookup(busy, '?'), shared)
    assert.equal(log().length, 4)
    release(members[1].name)
    release(members[2].name)
    await finish()
    await w.ask({
      op: 'teamAsk',
      id,
      key: 'q-discuss',
      mode: 'discuss',
      parent: 'q-start',
      members: members.map((m) => m.id),
      text: 'Group kickoff',
      locale: 'en',
    })
    await finish()
    const discussion = log().slice(4)
    assert.equal(discussion.length, 3)
    for (const sent of discussion) {
      assert.doesNotMatch(sent.input, /Private question|Member 0 turn 2|Private role/)
      for (const m of members)
        assert.equal(sent.input.includes(m.name + ' opened'), m.name !== sent.name)
    }
  },
)

test(
  'idle between tools keeps streaming, and leaving waits for every final answer',
  { timeout: 55000 },
  async (t) => {
    const { w, id, ask, read, finish, log } = await chat(t, 2)
    await ask('q-start', 'Split the review')
    await finish()
    await ask('q-review', 'Remaining tasks')
    const replies = async () => (await read()).questions[0].answers
    const live = async (text) => {
      const answers = await replies()
      return answers.every((a) => a.partial === text && a.state === 'working') && answers
    }
    const pair = await until(
      () => live('Reviewing the task list.'),
      'visible terminal summary',
      16000,
    )
    assert.ok(
      log()
        .slice(2)
        .every((turn) => turn.input.startsWith('[Teammate replies')),
    )
    const advance = (a) => w.ask({ op: 'terminalWrite', id: a.session, text: 'y' })
    await Promise.all(pair.map(advance))
    await until(() => live('Checking 13 tasks.'), 'transcript takes over from summary', 10000)
    await Promise.all(pair.map(advance))
    await until(
      () => live('Checking 13 tasks.\n\n9 tasks remain'),
      'terminal text after tools',
      10000,
    )
    await w.ask({ op: 'teamLeave', id, key: 'q-start', turn: 'q-review' })
    await advance(pair[0])
    await until(async () => (await replies())[0].state === 'done', 'first member done', 8000)
    assert.equal((await w.ask({ op: 'terminalList' })).length, 2)
    await advance(pair[1])
    const [saved] = await finish()
    for (const a of saved.answers) {
      assert.equal(a.state, 'done')
      assert.equal(
        a.text,
        'Checking 13 tasks.\n\n9 tasks remain.\n\n' +
          Array.from({ length: 9 }, (_, i) => '- Task ' + (i + 1) + ' needs review.').join('\n'),
      )
      assert.equal(a.partial, undefined)
    }
    await until(
      async () => !(await w.ask({ op: 'terminalList' })).length,
      'both terminals close',
      8000,
    )
    // Recreate an old session whose terminal continued beyond the saved message.
    const file = path.join(w.env.FLEDGENT_HOME, 'teams', id, 'chats', 'chat-q-start.json')
    const expected = JSON.parse(fs.readFileSync(file, 'utf8'))
    const a = expected.messages[1].answers[0]
    const session = expected.participants.find((p) => p.agentId === a.member).sessionId
    const native = path.join(w.env.CLAUDE_CONFIG_DIR, 'projects', 'demo', session + '.jsonl')
    const transcript = fs
      .readFileSync(native, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    const last = transcript.at(-1)
    last.message.stop_reason = 'tool_use'
    const final = 'The review is complete.'
    transcript.push({
      ...last,
      message: {
        role: 'assistant',
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: final }],
      },
    })
    fs.writeFileSync(native, transcript.map((row) => JSON.stringify(row) + '\n').join(''))
    a.text += '\n\n' + final
    const enter = () => w.ask({ op: 'teamEnter', id, key: 'q-start' })
    assert.equal((await enter()).repaired, true)
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), expected)
    assert.equal((await enter()).repaired, false)
    assert.equal((await w.ask({ op: 'terminalList' })).length, 0)
    assert.equal(log().length, 4)
  },
)

test(
  'returning before approval cancels the deferred close without submitting a new message',
  { timeout: 45000 },
  async (t) => {
    const { w, id, ask, read, finish, log } = await chat(t)
    await ask('q-start', 'Needs approval')
    const waiting = await until(
      async () => {
        const a = (await read()).questions[0].answers[0]
        return a.waiting && a
      },
      'permission prompt',
      15000,
    )
    const leave = () => w.ask({ op: 'teamLeave', id, key: 'q-start', turn: 'q-start' })
    await leave()
    await w.ask({ op: 'teamEnter', id, key: 'q-start' })
    await w.ask({ op: 'terminalWrite', id: waiting.session, text: 'y' })
    const [saved] = await finish()
    assert.equal(saved.answers[0].state, 'done')
    assert.equal((await w.ask({ op: 'terminalList' })).length, 1)
    await leave()
    assert.equal((await w.ask({ op: 'terminalList' })).length, 0)
    assert.equal(log().length, 1)
  },
)

async function leaveDuringCommand(t) {
  const room = await chat(t)
  const { w, id, ask, finish } = room
  const terminals = () => w.ask({ op: 'terminalList' })
  await ask('q-start', 'Hello')
  const [saved] = await finish()
  const command = saved.answers[0].session
  await w.ask({ op: 'terminalWrite', id: command, text: '\x1b[200~Needs approval\x1b[201~\r' })
  await until(async () => (await terminals())[0]?.look?.state === 'waiting', 'terminal approval', 12000)
  await w.ask({ op: 'teamLeave', id, key: 'q-start', turn: 'q-start' })
  return { ...room, command, terminals }
}

test(
  'leaving waits for work typed directly in an otherwise idle team terminal',
  { timeout: 35000 },
  async (t) => {
    const { w, command, terminals, log } = await leaveDuringCommand(t)
    assert.equal((await terminals()).length, 1)
    await w.ask({ op: 'terminalWrite', id: command, text: 'y' })
    await until(async () => !(await terminals()).length, 'terminal work finished', 8000)
    assert.equal(log().length, 2)
  },
)

test(
  'after restart, chats close independently as terminal commands and Team replies finish',
  { timeout: 60000 },
  async (t) => {
    const { w, id, read, members, log, restart, command, terminals } = await leaveDuringCommand(t)
    const approve = (id) => w.ask({ op: 'terminalWrite', id, text: 'y' })

    await w.ask({
      op: 'teamAsk',
      id,
      key: 'q-other',
      mode: 'ask',
      text: 'Needs approval',
      members: [members[0].id],
      locale: 'en',
    })
    const reply = await until(
      async () => {
        const answer = (await read()).questions[0].answers[0]
        return answer.waiting && answer.session
      },
      'Team approval',
      12000,
    )
    await w.ask({ op: 'teamLeave', id, key: 'q-other', turn: 'q-other' })
    await restart()

    // Neither chat should need a teamRead to finish closing.
    await until(
      async () => {
        const list = await terminals()
        return list.length === 2 && list.every((x) => x.look?.state === 'waiting')
      },
      'both prompts survive restart',
      8000,
    )
    await approve(command)
    await until(
      async () => !(await terminals()).some((x) => x.id === command),
      'finished terminal command closes',
      8000,
    )
    assert.deepEqual(
      (await terminals()).map((x) => x.id),
      [reply],
    )
    const { sessionId } = log()[0]
    const transcript = path.join(w.env.CLAUDE_CONFIG_DIR, 'projects', 'demo', sessionId + '.jsonl')
    assert.match(fs.readFileSync(transcript, 'utf8'), /Member 0 turn 2/)
    await approve(reply)
    await until(async () => !(await terminals()).length, 'finished Team reply closes', 8000)
    assert.equal((await read()).questions[0].answers[0].state, 'done')
    assert.equal(log().length, 3)
  },
)

test(
  'plain terminal text appears before the client saves its final answer',
  { timeout: 35000 },
  async (t) => {
    const { w, ask, read, finish, log } = await chat(t)
    await ask('q-start', 'Count on screen')
    const answer = async () => (await read()).questions[0]?.answers[0]
    await until(async () => (await answer())?.partial === '1, 2, 3', 'live terminal content', 12000)
    const first = await answer()
    assert.equal(first.state, 'working')
    assert.equal(first.text, undefined)
    const advance = () => w.ask({ op: 'terminalWrite', id: first.session, text: 'y' })
    await advance()
    await until(
      async () => (await answer()).partial === '1, 2, 3, 4, 5',
      'updated terminal content',
      8000,
    )
    await advance()
    const [final] = await finish()
    assert.equal(final.answers[0].text, '1, 2, 3, 4, 5, 6')
    assert.equal(final.answers[0].partial, undefined)
    assert.equal(final.answers[0].at, first.at)
    assert.equal(log().length, 1)
  },
)

test(
  'partial messages reach a peer live, then each new group input carries only unseen finished replies',
  { timeout: 65000 },
  async (t) => {
    const { w, ask, read, finish, log, members } = await chat(t, 2)
    await ask('q-start', 'Stream the preview')
    await until(
      async () =>
        (await read()).questions[0]?.answers.every((a) => a.session) && log().length === 2,
      'two active session IDs',
      15000,
    )
    const [sender, reader] = (await read()).questions[0].answers
    const advance = (id) => w.ask({ op: 'terminalWrite', id, text: 'y' })
    await advance(sender.session)
    await until(
      async () => (await read()).questions[0].answers[0].partial?.includes('the project'),
      'first reply before completion',
      10000,
    )
    const file = w.env.OPENCODE_DB + '.live-gateway'
    await w.ask({ op: 'terminalWrite', id: reader.session, text: '?' })
    await until(() => fs.existsSync(file), 'active recipient looked up the other message', 12000)
    const result = JSON.parse(fs.readFileSync(file, 'utf8'))
    assert.equal(result.status, 0, result.error)
    assert.deepEqual(JSON.parse(result.data), [
      { from: sender.name, text: 'Reading **the project**.', partial: true },
    ])
    assert.equal(log().length, 2)
    await advance(sender.session)
    await until(async () => (await read()).questions[0].answers[0].waiting, 'first approval', 10000)
    await advance(sender.session)
    await advance(reader.session)
    await until(async () => (await read()).questions[0].answers[1].partial, 'second reply', 10000)
    await advance(reader.session)
    await until(
      async () => (await read()).questions[0].answers[1].waiting,
      'second approval',
      10000,
    )
    await advance(reader.session)
    const [first] = await finish()
    assert.doesNotMatch(JSON.stringify(first), /private-input|private-output|"partial"/)
    await ask('q-personal', 'Only you', [members[0]])
    await finish()
    assert.equal(log()[2].input, 'Only you')
    await ask('q-next', 'Group follow-up')
    await finish()
    for (const row of log().slice(3)) {
      const peer = members.find((m) => m.name !== row.name)
      assert.match(row.input, /\[Team [0-9a-f]{8}\] Group follow-up$/)
      assert.ok(row.input.includes(peer.name + ' turn 1'))
      assert.ok(!row.input.includes(row.name + ' turn 1'))
      assert.doesNotMatch(
        row.input,
        /Only you|turn 2|private-input|private-output|Stream the preview/,
      )
    }
    await ask('q-again', 'Final group question')
    await finish()
    assert.equal(log().length, 7)
    for (const row of log().slice(5)) {
      assert.ok(row.input.includes(members.find((m) => m.name !== row.name).name + ' returned'))
      assert.doesNotMatch(row.input, /turn 1|turn 2|private-|the project/)
    }
  },
)
test(
  'all four members receive input immediately and a busy member accepts a direct follow-up',
  { timeout: 55000 },
  async (t) => {
    const { w, id, ask, read, finish, log, members } = await chat(t, 4)
    await ask('q-start', 'Group kickoff')
    await until(() => log().length === 4, 'all terminals before any reply', 15000)
    const started = log()
    assert.equal(new Set(started.map((e) => e.sessionId)).size, 4)
    const selected = started.find((e) => e.name === members[3].name)
    await ask('q-focus', 'Steer this turn', [members[3]])
    await until(() => log().length === 5, 'follow-up before any reply', 12000)
    const next = log()[4]
    assert.equal(next.pid, selected.pid)
    assert.equal(next.sessionId, selected.sessionId)
    assert.equal(next.input, 'Steer this turn')
    await until(
      async () => (await read()).questions[0].answers[0].state === 'done',
      'direct answer',
      12000,
    )
    // Leaving after the direct answer still has to account for older recipients.
    await w.ask({ op: 'teamLeave', id, key: 'q-start', turn: 'q-focus' })
    assert.equal((await w.ask({ op: 'terminalList' })).length, 4)
    for (const { name } of started) fs.writeFileSync(w.env.OPENCODE_DB + '.go-' + name, 'go')
    const [update, first] = await finish()
    assert.equal(update.answers[0].text, 'Member 3 turn 2')
    assert.deepEqual(
      first.answers.map((a) => a.state),
      ['done', 'done', 'done', 'continued'],
    )
    assert.equal(log().length, 5)
    await until(async () => !(await w.ask({ op: 'terminalList' })).length, 'all four close', 8000)
  },
)

test(
  'a stopped session has one card after resume and Team reuses a manual reopen',
  { timeout: 50000 },
  async (t) => {
    const { w, id, ask, finish, log } = await chat(t)
    await ask('q-start', 'Start here')
    const [first] = await finish()
    const old = first.answers[0].session
    const native = log()[0].sessionId
    const sessions = () => w.ask({ op: 'terminalList' })
    await w.ask({ op: 'terminalStop', id: old })
    await until(
      async () => (await sessions()).some((x) => x.id === old && x.ended),
      'stopped',
      7000,
    )
    await ask('q-next', 'Second message')
    const [second] = await finish()
    const live = second.answers[0].session
    assert.notEqual(live, old)
    assert.deepEqual(
      (await sessions()).map((x) => x.id),
      [live],
    )
    await w.ask({ op: 'terminalClose', id: live })
    const reopened = await w.ask({
      op: 'terminalStart',
      agent: id,
      client: 'claude',
      resume: native,
    })
    await ask('q-third', 'After a manual reopen')
    const [third] = await finish()
    assert.equal(third.answers[0].session, reopened)
    assert.equal((await sessions()).length, 1)
    assert.deepEqual(
      log().map((x) => x.sessionId),
      [native, native, native],
    )
    assert.deepEqual(
      log().map((x) => x.input),
      ['Start here', 'Second message', 'After a manual reopen'],
    )
  },
)

test(
  'a resumed teammate keeps the chat link without getting directed messages or other replies in the prompt',
  { timeout: 55000 },
  async (t) => {
    const { w, ask, finish, log, members } = await chat(t, 2)
    await ask('q-start', 'A shared first turn')
    const [root] = await finish()
    const [first, other] = root.answers
    await w.ask({ op: 'terminalClose', id: first.session })
    await ask('q-peer', 'For the second member', [members[1]])
    const [directed] = await finish()
    assert.equal(directed.answers[0].session, other.session)
    await ask('q-resumed', 'What changed?', [members[0]])
    const [resumed] = await finish()
    const own = () => log().filter((entry) => entry.name === first.name)
    assert.equal(resumed.answers[0].text, 'Member 0 turn 2')
    assert.equal(own()[1].sessionId, own()[0].sessionId)
    assert.equal(own()[1].input, 'What changed?')
    assert.doesNotMatch(own()[1].input, /A shared first turn|Member 0 turn 1/)
    await ask('q-more', 'Anything else?', [members[0]])
    await finish()
    assert.equal(own()[2].input, 'Anything else?')
  },
)
function member(client, i) {
  return {
    id: 'm-' + i,
    name: 'Member ' + i,
    client,
    title: 'Reviewer',
    role: 'reviewer',
    defaults: 'reviewer@1',
    look: { hat: 'hat' },
    memory: { mode: 'private' },
    prompt: 'Private role ' + i,
    always: [],
    skills: { project: false, own: [], off: [], texts: {} },
    servers: { project: false, own: [], off: [], right: 'ask', rights: {}, tools: {} },
  }
}

async function chat(t, count = 1) {
  const w = await home(t, {
    claude: 'const testApp = ' + JSON.stringify(program) + '\n' + chatClient,
  })
  const id = w.init('alpha')
  w.put('alpha/README.md', 'Do not inject this file into every message')
  let window = w.start()
  const restart = async () => {
    await new Promise((done) => {
      window.child.once('close', done)
      window.child.stdin.end()
    })
    window = w.start()
  }
  const members = Array.from({ length: count }, (_, i) => member('claude', i))
  await w.ask({ op: 'teamSave', id, revision: 0, members })
  const ask = (key, text, people = members, files = []) =>
    w.ask({
      op: 'teamAsk',
      id,
      key,
      text,
      mode: 'ask',
      locale: 'en',
      members: people.map((m) => m.id),
      ...(files.length && { files }),
      ...(key !== 'q-start' && { parent: 'q-start' }),
    })
  const read = () => w.ask({ op: 'teamRead', id, history: true })
  const log = () =>
    fs.existsSync(w.env.OPENCODE_DB + '.turns')
      ? fs
          .readFileSync(w.env.OPENCODE_DB + '.turns', 'utf8')
          .split('\n')
          // The last one is empty, or somebody is still writing it.
          .slice(0, -1)
          .map((s) => JSON.parse(s))
      : []
  const finish = async () =>
    until(
      async () => {
        const book = await read()
        return !book.active && book.questions
      },
      'chat completion',
      20000,
    )
  return { w, id, ask, read, log, members, finish, restart }
}

test(
  'Team uses the same interactive project terminal across messages and app windows',
  { timeout: 60000 },
  async (t) => {
    const { w, id, ask, finish, log, members } = await chat(t)
    const file = 'src/price.js'
    w.put('alpha/' + file, 'export const chosenEvidence = 7')
    await ask('q-start', 'Read this file', members, [file])
    await ask('q-next', 'What did it say?')
    const [second, first] = await finish()
    const session = first.answers[0].session
    assert.ok(session, JSON.stringify(first))
    assert.equal(first.answers[0].run, undefined)
    assert.equal(first.answers[0].text, 'Other role responded')
    assert.equal(second.answers[0].session, session)
    assert.equal(second.answers[0].text, 'Member 0 turn 2')
    const [a, b] = log()
    assert.equal(a.pid, b.pid)
    assert.equal(a.cwd, path.join(w.base, 'alpha'))
    assert.match(a.profile, /Private role 0/)
    assert.match(a.profile, /\[\[PASS\]\]/)
    for (const flag of ['--safe-mode', '--tools', '-p', '--no-session-persistence', '--resume'])
      assert.ok(!a.args.includes(flag))
    assert.doesNotMatch(
      a.input,
      /Do not inject|chosenEvidence|No tools|User request:|Write in English/,
    )
    assert.equal(b.input, 'What did it say?')
    w.start()
    await ask('q-later', 'After reopening')
    const [third] = await finish()
    assert.equal(third.answers[0].session, session)
    assert.equal(third.answers[0].text, 'Member 0 turn 3')
    assert.equal(log()[2].pid, a.pid)
    const sessions = await w.ask({ op: 'terminalList' })
    assert.equal(sessions.length, 1)
    assert.equal(sessions[0].id, session)
    assert.equal(sessions[0].member, members[0].id)
    assert.equal(sessions[0].run, undefined)
    assert.equal(sessions[0].ended, undefined)
    assert.equal(sessions[0].look.state, 'idle')
    const transcript = await w.ask({
      op: 'terminalView',
      client: 'claude',
      key: sessions[0].resume,
      from: 0,
    })
    assert.ok(transcript.rows.some((r) => r.kind === 'step' && r.tool === 'Read'))
    assert.equal(transcript.rows.filter((r) => r.kind === 'ask').length, 3)
    const { revision } = await w.ask({ op: 'teamRead', id })
    members[0].client = 'codex'
    await w.ask({ op: 'teamSave', id, revision, members })
    await ask('q-switch', 'Client changed')
    const [changed] = await finish()
    assert.equal(changed.answers[0].state, 'skipped')
    assert.equal(log().length, 3)
    await w.ask({ op: 'teamForget', id, key: 'q-start' })
    assert.equal((await w.ask({ op: 'terminalList' })).length, 0)
  },
)

test(
  'ending the process resumes the same native chat without replaying input or prior answers',
  { timeout: 60000 },
  async (t) => {
    const { w, id, members, ask, finish, log } = await chat(t)
    const folder = path.join(w.env.FLEDGENT_HOME, 'teams', id)
    const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
    const file = path.join(folder, 'chats', 'chat-q-start.json')
    await ask('q-start', 'A private first message')
    const [first] = await finish()
    const before = readJson(file)
    const [link] = before.participants
    assert.equal(link.agentId, members[0].id)
    // An earlier version, which can be open beside this one, only knows the switch for the project.
    const earlier = { ...members[0].memory, project: false }
    assert.deepEqual(readJson(path.resolve(path.dirname(file), link.agentFile)), {
      ...members[0],
      memory: earlier,
    })
    assert.equal(link.sessionId, log()[0].sessionId)
    assert.equal(before.messages[0].id, first.id)
    assert.doesNotMatch(JSON.stringify(before), /Private role/)
    await w.ask({ op: 'terminalClose', id: first.answers[0].session })
    assert.equal((await w.ask({ op: 'terminalList' })).length, 0)
    w.start()
    const { revision } = await w.ask({ op: 'teamRead', id })
    members[0].name = 'Renamed'
    await w.ask({ op: 'teamSave', id, revision, members })
    await ask('q-two', 'ít dị')
    const [second] = await finish()
    const [a, b] = log()
    assert.ok(b, JSON.stringify(second))
    assert.notEqual(a.pid, b.pid)
    assert.equal(a.sessionId, b.sessionId)
    assert.equal(b.args[b.args.indexOf('--resume') + 1], a.sessionId)
    assert.equal(b.input, 'ít dị')
    assert.equal(second.answers[0].text, 'Renamed turn 2')
    await ask('q-three', 'Just the new text')
    const [third] = await finish()
    assert.equal(third.answers[0].session, second.answers[0].session)
    assert.equal(log()[2].pid, b.pid)
    assert.equal(log()[2].input, 'Just the new text')
    const saved = readJson(file)
    assert.equal(saved.messages.length, 3)
    assert.deepEqual(saved.participants, before.participants)
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['chat-q-start.json'])
    assert.equal(fs.readdirSync(path.join(folder, 'agents')).length, 1)
    assert.equal(readJson(path.resolve(path.dirname(file), link.agentFile)).name, 'Renamed')
    const db = new DatabaseSync(path.join(w.env.FLEDGENT_HOME, 'agents.db'))
    assert.equal(
      db.prepare('SELECT count(*) n FROM team_files WHERE pending IS NOT NULL').get().n,
      0,
    )
    assert.doesNotMatch(
      JSON.stringify(db.prepare('SELECT body FROM team_questions').all()),
      /private first message/,
    )
    db.close()
    await w.ask({ op: 'teamForget', id, key: 'q-start' })
    assert.equal(fs.existsSync(file), false)
    assert.equal(fs.readdirSync(path.join(folder, 'agents')).length, 1)
  },
)

test(
  'a follow-up to an old recorded question starts one real terminal and preserves history',
  { timeout: 45000 },
  async (t) => {
    const { w, id, ask, finish, log, members } = await chat(t)
    const db = new DatabaseSync(path.join(w.env.FLEDGENT_HOME, 'agents.db'))
    const root = {
      id: 'q-start',
      at: 1,
      mode: 'ask',
      text: 'Old question',
      answers: [
        {
          member: members[0].id,
          name: members[0].name,
          client: 'claude',
          state: 'done',
          run: 'old-run',
          text: 'Old recorded answer',
        },
      ],
    }
    db.exec(
      'CREATE TABLE IF NOT EXISTS team_chats(agent TEXT,question TEXT,member TEXT,client TEXT,native TEXT)',
    )
    db.prepare('INSERT INTO team_questions(agent,id,at,body) VALUES(?,?,?,?)').run(
      id,
      root.id,
      1,
      JSON.stringify(root),
    )
    db.close()
    await ask('q-one', 'Can you check this project?')
    const [next, old] = await finish()
    assert.deepEqual(old, root)
    assert.ok(next.answers[0].session)
    assert.equal(next.answers[0].run, undefined)
    assert.match(log()[0].input, /Old question.*Old recorded answer/)
    await ask('q-two', 'Continue')
    const [last] = await finish()
    assert.equal(last.answers[0].session, next.answers[0].session)
    assert.equal(log()[1].input, 'Continue')
    assert.equal(log()[1].pid, log()[0].pid)
    await w.ask({ op: 'usage' })
  },
)

test(
  'review stays in the interactive session and interrupting a turn leaves it alive',
  { timeout: 65000 },
  async (t) => {
    const { w, id, ask, read, log, finish } = await chat(t)
    await ask('q-start', 'Needs approval')
    const waiting = await until(
      async () => {
        const answer = (await read()).questions[0].answers[0]
        return answer.waiting && answer
      },
      'permission prompt in the session',
      15000,
    )
    await ask('q-next', 'Follow-up')
    assert.equal(log().length, 1)
    await w.ask({ op: 'terminalWrite', id: waiting.session, text: 'y' })
    const [next, one] = await finish()
    assert.equal(one.answers[0].text, 'Member 0 turn 1')
    assert.equal(next.answers[0].text, 'Member 0 turn 2')
    await ask('q-stop', 'Pause now')
    await until(() => log().length === 3, 'pending message', 8000)
    await w.ask({ op: 'teamStop', id, key: 'q-stop' })
    const [stopped] = await finish()
    assert.equal(stopped.answers[0].state, 'stopped')
    await ask('q-back', 'Continue')
    const [last] = await finish()
    assert.equal(last.answers[0].session, waiting.session)
    assert.equal(last.answers[0].text, 'Member 0 turn 4')
    assert.equal(new Set(log().map((x) => x.pid)).size, 1)
  },
)

test(
  'closing the window during a turn reconnects the observer without submitting again',
  { timeout: 50000 },
  async (t) => {
    const { w, ask, read, finish, log, restart } = await chat(t)
    await ask('q-start', 'Group kickoff')
    await until(() => log().length === 1, 'interactive client launch', 10000)
    const [turn] = log()
    const session = (await read()).questions[0].answers[0].session
    assert.ok(session)
    await ask('q-never', 'Queued in the old window')
    await restart()
    const reconnected = await read()
    assert.equal(reconnected.active, true)
    fs.writeFileSync(w.env.OPENCODE_DB + '.go-' + turn.name, 'go')
    const ready = (await finish()).find((q) => q.id === 'q-start')
    assert.equal(ready.answers[0].text, 'Member 0 opened')
    assert.equal(log().length, 1)
    await ask('q-again', 'Continue')
    const [last] = await finish()
    assert.equal(last.answers[0].session, session)
    assert.equal(last.answers[0].text, 'Member 0 turn 2')
    assert.equal(log()[1].pid, turn.pid)
    assert.deepEqual(
      log().map((t) => t.input),
      ['Group kickoff', 'Continue'],
    )
  },
)

test(
  'completed pasted replies survive an app restart after the terminals have closed',
  { timeout: 45000 },
  async (t) => {
    const { w, ask, read, finish, log, restart } = await chat(t, 2)
    await ask('q-start', 'Count to 100')
    await finish()
    await ask('q-pasted', 'Needs approval')
    const waiting = await until(
      async () => {
        const [turn] = (await read()).questions
        return turn.answers.every((a) => a.waiting) && turn
      },
      'both native sessions waiting',
      12000,
    )
    await restart()
    // Finish the native turns without anyone watching the chat. Do not call
    // teamRead until both clients have gone away.
    for (const a of waiting.answers) {
      await w.ask({ op: 'terminalWrite', id: a.session, text: 'y' })
      const key = log().find((m) => m.name === a.name).sessionId
      const file = path.join(w.env.CLAUDE_CONFIG_DIR, 'projects', 'demo', key + '.jsonl')
      await until(
        () => fs.readFileSync(file, 'utf8').includes(a.name + ' turn 2'),
        'saved reply',
        8000,
      )
      await w.ask({ op: 'terminalClose', id: a.session })
    }
    const [recovered] = await finish()
    for (const a of recovered.answers) {
      assert.equal(a.state, 'done')
      assert.equal(a.text, a.name + ' turn 2')
      assert.equal(a.waiting, undefined)
    }
    assert.equal(log().length, 4)
    assert.deepEqual(await w.ask({ op: 'terminalList' }), [])
  },
)

test(
  'two app windows serialize messages even while a member is busy',
  { timeout: 55000 },
  async (t) => {
    const { w, ask, finish, log } = await chat(t)
    await ask('q-start', 'Group kickoff')
    await until(() => log().length === 1, 'first active session', 15000)
    await ask('q-queued', 'From the first window')
    w.start()
    await ask('q-second', 'From the second window')
    fs.writeFileSync(w.env.OPENCODE_DB + '.go-' + log()[0].name, 'go')
    const all = await finish()
    assert.equal(all.length, 3)
    assert.deepEqual(
      log().map((t) => t.input),
      ['Group kickoff', 'From the first window', 'From the second window'],
    )
    assert.equal(new Set(log().map((t) => t.pid)).size, 1)
    assert.deepEqual(
      all.map((q) => q.answers[0].text),
      ['Member 0 turn 3', 'Member 0 turn 2', 'Member 0 opened'],
    )
  },
)

// Use the same script paths as each client's npm launcher for process discovery.
async function cli(t, client, pkg, file, source) {
  const w = await home(t, { [client]: source })
  const folder = 'bin/node_modules/' + pkg
  const script = w.put(folder + '/bin/' + file, source)
  w.put(folder + '/package.json', JSON.stringify({ name: pkg, bin: { [client]: 'bin/' + file } }))
  if (process.platform !== 'win32')
    w.put('bin/' + client, '#!/bin/sh\nexec node "' + script + '" "$@"\n', 0o755)
  return w
}

test('a Codex chat stays in one interactive rollout', { timeout: 45000 }, async (t) => {
  const w = await cli(t, 'codex', '@openai/codex', 'codex.js', rolloutClient)
  w.dir('codex/sessions')
  const db = new DatabaseSync(path.join(w.env.CODEX_HOME, 'state_5.sqlite'))
  db.exec(
    'CREATE TABLE threads(id TEXT,rollout_path TEXT,created_at INT,updated_at INT,source TEXT,cwd TEXT,title TEXT,archived INT)',
  )
  db.close()
  const id = w.init('alpha', 'codex')
  w.start()
  await w.ask({ op: 'teamSave', id, revision: 0, members: [member('codex', 0)] })
  const send = async (key, parent) => {
    await w.ask({
      op: 'teamAsk',
      id,
      key,
      parent,
      text: 'Ready?',
      mode: 'ask',
      locale: 'en',
      members: ['m-0'],
    })
    return until(
      async () => {
        const b = await w.ask({ op: 'teamRead', id, history: true })
        return !b.active && b.questions[0].answers[0]
      },
      'Codex answer',
      17000,
    )
  }
  const first = await send('q-start')
  assert.match(first.text, /^Ready in \d+$/)
  const second = await send('q-next', 'q-start')
  assert.equal(second.session, first.session)
  assert.equal(second.text, first.text.replace('Ready', 'Continued'))
  const [before] = await w.ask({ op: 'terminalList' })
  await w.ask({ op: 'terminalClose', id: second.session })
  // The new process may write to the rollout before the thread index is refreshed.
  const index = new DatabaseSync(path.join(w.env.CODEX_HOME, 'state_5.sqlite'))
  index.prepare('UPDATE threads SET updated_at = 0 WHERE id = ?').run(before.resume)
  index.close()
  const resumed = await send('q-back', 'q-start')
  assert.match(resumed.text, /^Continued in \d+$/)
  assert.notEqual(resumed.text, second.text)
  const [after] = await w.ask({ op: 'terminalList' })
  assert.equal(after.resume, before.resume)
})

test(
  'two OpenCode teammates in one folder keep distinct live transcripts',
  { timeout: 55000 },
  async (t) => {
    const w = await cli(t, 'opencode', 'opencode-ai', 'client.js', databaseClient)
    const db = new DatabaseSync(w.env.OPENCODE_DB)
    db.exec(`
    CREATE TABLE session_v2(id TEXT,directory TEXT,parent_id TEXT,title TEXT,model TEXT,time_created INT,time_updated INT,time_archived INT,time_busy INT,time_idle INT,time_suspended INT);
    CREATE TABLE session_message(id TEXT,session_id TEXT,type TEXT,seq INT,time_created INT,time_updated INT,data TEXT);
    CREATE TABLE session_part(message_id TEXT,session_id TEXT,ordinal INT,time_created INT,time_updated INT,data TEXT);
  `)
    db.close()
    const id = w.init('alpha', 'opencode')
    w.start()
    const members = [member('opencode', 0), member('opencode', 1)]
    await w.ask({ op: 'teamSave', id, revision: 0, members })
    const send = async (key, parent) => {
      await w.ask({
        op: 'teamAsk',
        id,
        key,
        parent,
        text: 'Ready?',
        mode: 'ask',
        locale: 'en',
        members: members.map((m) => m.id),
      })
      return until(
        async () => {
          const b = await w.ask({ op: 'teamRead', id, history: true })
          return !b.active && b.questions[0].answers
        },
        'distinct member replies',
        20000,
      )
    }
    const a = await send('q-start')
    assert.deepEqual(
      a.map((x) => x.text),
      ['m-0 reply 1', 'm-1 reply 1'],
    )
    assert.notEqual(a[0].session, a[1].session)
    const b = await send('q-next', 'q-start')
    assert.deepEqual(
      b.map((x) => x.text),
      ['m-0 reply 2', 'm-1 reply 2'],
    )
    assert.deepEqual(
      b.map((x) => x.session),
      a.map((x) => x.session),
    )
    await w.ask({ op: 'terminalClose', id: b[1].session })
    const resumed = await send('q-again', 'q-start')
    assert.deepEqual(
      resumed.map((x) => x.text),
      ['m-0 reply 3', 'm-1 reply 3'],
    )
    assert.equal(resumed[0].session, b[0].session)
    assert.notEqual(resumed[1].session, b[1].session)
    const pathToChat = path.join(w.env.FLEDGENT_HOME, 'teams', id, 'chats', 'chat-q-start.json')
    const room = JSON.parse(fs.readFileSync(pathToChat, 'utf8'))
    assert.equal(new Set(room.participants.map((p) => p.sessionId)).size, 2)
    assert.equal(room.messages.length, 3)
  },
)
