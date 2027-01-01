// The interactive project client calls the actual setup MCP server via stdio.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { home, until } from './home.mjs'
import { chatClient } from './teamChatClient.mjs'

// Keep a real MCP connection across the save so a cached client must refresh
// and loses access without closing the project terminal.
async function connect(w, args) {
  const config = JSON.parse(args[args.indexOf('--mcp-config') + 1])
  const [, server] = Object.entries(config.mcpServers).find(([key]) =>
    key.startsWith('fledgent_member_'),
  )
  const child = spawn(server.command, server.args, { env: w.env, windowsHide: true })
  const events = []
  createInterface({ input: child.stdout }).on('line', (line) => events.push(JSON.parse(line)))
  let count = 0
  async function send(method, params = {}) {
    const id = ++count
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    return (await until(() => events.find((event) => event.id === id), method, 5000)).result
  }
  return {
    send,
    changed: () =>
      until(
        () => events.some((e) => e.method === 'notifications/tools/list_changed'),
        'tool refresh',
        5000,
      ),
    close: () => child.stdin.end(),
  }
}

test(
  'only a member setup session gets draft tools and saving revokes them',
  { timeout: 60000 },
  async (t) => {
    const probe = `
    if (process.stdin.isTTY) require('node:fs').appendFileSync(
      process.env.OPENCODE_DB+'.starts',JSON.stringify(process.argv.slice(2))+'\\n')
  `
    const w = await home(t, { claude: probe + chatClient })
    const id = w.init('alpha')
    w.put('opencode.db.answer', JSON.stringify({ name: 'Gray', reply: 'Review the preview.' }))
    w.start()
    const { version } = (await w.ask({ op: 'list' })).agents[0]
    await w.ask({ op: 'install', id, version, client: 'claude' })
    const start = (resume) => w.ask({ op: 'terminalStart', agent: id, client: 'claude', resume })
    const launches = () => {
      const file = w.env.OPENCODE_DB + '.starts'
      return fs.existsSync(file)
        ? fs
            .readFileSync(file, 'utf8')
            .trim()
            .split('\n')
            .map((s) => JSON.parse(s))
        : []
    }
    const ordinary = await start()
    const plain = await until(() => launches()[0], 'ordinary terminal', 12000)
    assert.doesNotMatch(
      JSON.stringify(plain),
      /fledgent_member_|update_member_draft|_chat-tools|not_related_to_me/,
    )
    await w.ask({ op: 'terminalClose', id: ordinary })
    const ask = {
      op: 'teamAsk',
      id,
      key: 'q-setup',
      mode: 'describe',
      text: 'Create Gray',
      members: [],
      locale: 'en',
      draft: {
        choices: {
          clients: ['claude'],
          roles: [],
          skills: [],
          lessons: [],
          servers: [],
          look: {},
        },
      },
    }
    await w.ask(ask)
    const read = () => w.ask({ op: 'teamRead', id, history: true })
    const answer = await until(
      async () => {
        const book = await read()
        return !book.active && book.questions[0].answers[0]
      },
      'draft reply',
      15000,
    )
    assert.equal(answer.suggestion.name, 'Gray')
    const { sessionId, args } = JSON.parse(fs.readFileSync(w.env.OPENCODE_DB + '.turns', 'utf8'))
    assert.doesNotMatch(JSON.stringify(args), /_chat-tools|not_related_to_me/)
    const mcp = await connect(w, args)
    try {
      const init = await mcp.send('initialize', { protocolVersion: '2025-06-18' })
      assert.equal(init.capabilities.tools.listChanged, true)
      assert.equal((await mcp.send('tools/list')).tools.length, 3)
      // Even in the setup session only the current turn can access the draft.
      assert.ok((await mcp.send('tools/call', { name: 'read_member_draft' })).isError)
      const gray = {
        id: 'm-setup',
        name: 'Gray',
        title: 'Reviewer',
        role: 'reviewer',
        defaults: 'reviewer@1',
        look: {},
        memory: { mode: 'reads' },
        prompt: 'Review changes.',
        always: [],
        skills: { project: true, own: [], off: [], texts: {} },
        servers: { project: true, own: [], off: [], right: 'ask', rights: {}, tools: {} },
      }
      await w.ask({ op: 'teamSave', id, members: [gray], revision: 0 })
      await mcp.changed()
      assert.deepEqual((await mcp.send('tools/list')).tools, [])
      for (const name of ['read_member_draft', 'member_options', 'update_member_draft']) {
        assert.ok((await mcp.send('tools/call', { name, arguments: {} })).isError)
      }
      assert.equal((await w.reply({ ...ask, key: 'q-edit', parent: ask.key })).ok, false)
      assert.equal((await read()).questions.length, 1)
      const count = launches().length
      const member = await w.ask({
        op: 'terminalStart',
        agent: id,
        client: 'claude',
        member: gray.id,
      })
      const memberArgs = await until(() => launches()[count], 'new member terminal', 12000)
      assert.doesNotMatch(
        JSON.stringify(memberArgs),
        /fledgent_member_|update_member_draft|_chat-tools|not_related_to_me/,
      )
      await w.ask({ op: 'terminalClose', id: member })
    } finally {
      mcp.close()
    }
    await w.ask({ op: 'terminalClose', id: answer.session })
    const manual = await start(sessionId)
    const reopened = await until(
      () => launches().find((args) => args.includes('--resume')),
      'reopened session',
      12000,
    )
    assert.doesNotMatch(JSON.stringify(reopened), /fledgent_member_|update_member_draft/)
    await w.ask({ op: 'terminalClose', id: manual })

    // An explicit reopen from the chat prepares the tools for clients that
    // cache their list at startup. Only a new turn can use them.
    const from = launches().length
    const chat = { id, key: ask.key, turn: ask.key }
    await w.ask({ op: 'teamOpenSetup', ...chat })
    const panel = await until(() => launches()[from], 'setup terminal from header', 12000)
    assert.ok(panel.includes(sessionId))
    const standby = await connect(w, panel)
    try {
      await standby.send('initialize', { protocolVersion: '2025-06-18' })
      assert.equal((await standby.send('tools/list')).tools.length, 3)
      assert.ok((await standby.send('tools/call', { name: 'read_member_draft' })).isError)
    } finally {
      standby.close()
    }
    await w.ask({ op: 'teamLeave', ...chat })
  },
)

test(
  'member setup stays in one visible project session through approvals, files and resume',
  { timeout: 60000 },
  async (t) => {
    const w = await home(t, { claude: chatClient })
    const id = w.init('alpha')
    const other = w.init('other')
    const file = 'src/price.js'
    w.put('alpha/' + file, 'export const chosenEvidence = 7')
    const set = (data) => w.put('opencode.db.answer', JSON.stringify(data))
    w.start()
    const request = (key, text) => ({
      op: 'teamAsk',
      id,
      key,
      text,
      mode: 'describe',
      members: [],
      locale: 'en',
      draft: {
        choices: {
          roles: ['reviewer'],
          clients: ['claude'],
          look: { hat: ['cap'] },
          skills: [],
          lessons: [],
          servers: [],
        },
      },
      ...(key !== 'q-first' && { parent: 'q-first' }),
    })
    const read = () => w.ask({ op: 'teamRead', id, history: true })
    const finish = () =>
      until(
        async () => {
          const book = await read()
          return !book.active && book.questions[0].answers[0]
        },
        'setup reply',
        18000,
      )
    const log = () =>
      fs
        .readFileSync(w.env.OPENCODE_DB + '.turns', 'utf8')
        .trim()
        .split('\n')
        .map((s) => JSON.parse(s))
    set({ reply: 'What do they review?' })
    await w.ask(request('q-first', 'Needs approval'))
    const terminal = await until(
      async () => {
        const a = (await read()).questions[0].answers[0]
        return a.waiting && a.session
      },
      'visible project approval',
      15000,
    )
    const [card] = await w.ask({ op: 'terminalList' })
    assert.equal(card.id, terminal)
    assert.equal(card.agent, id)
    assert.ok(!card.member && !card.run)
    assert.equal(log()[0].cwd, path.join(w.base, 'alpha'))
    assert.equal(log()[0].input, 'Needs approval')
    await w.ask({ op: 'terminalWrite', id: terminal, text: 'y' })
    assert.equal((await finish()).text, 'What do they review?')
    set({ reply: 'Here is the preview.', name: 'Gray', look: { hat: 'cap' } })
    await w.ask({ ...request('q-file', 'Use this evidence'), files: [file] })
    const answer = await finish()
    assert.equal(answer.session, terminal)
    assert.equal(answer.suggestion.name, 'Gray')
    assert.match(log()[1].input, /Project files: \["src\/price.js"\]/)
    assert.equal((await w.reply({ ...request('q-other', 'Wrong project'), id: other })).ok, false)
    assert.equal(
      (
        await w.reply({
          ...request('q-path', 'Invalid file'),
          files: ['../other/readme.md'],
        })
      ).ok,
      false,
    )
    await w.ask({ op: 'terminalClose', id: terminal })
    set({ reply: 'Resumed.', look: { hat: 'cap' } })
    await w.ask(request('q-reopen', 'After reopening'))
    const reopened = await finish()
    assert.notEqual(reopened.session, terminal)
    assert.equal(reopened.suggestion.look.hat, 'cap')
    assert.equal(log()[2].sessionId, log()[0].sessionId)
    assert.equal(log()[2].input, 'After reopening')
    await w.ask(request('q-stop', 'Pause now'))
    await until(
      async () => (await read()).questions[0].answers[0].state === 'working',
      'interactive send',
      9000,
    )
    await w.ask({ op: 'teamStop', id, key: 'q-stop' })
    assert.equal((await finish()).state, 'stopped')
    assert.equal((await read()).members.length, 0)
    assert.equal((await w.ask({ op: 'terminalList' }))[0].id, reopened.session)
    const leave = (turn) => w.ask({ op: 'teamLeave', id, key: 'q-first', turn })
    await w.ask(request('q-exit', 'Pause now'))
    await until(
      async () => (await read()).questions[0].answers[0].state === 'working',
      'next turn after stop',
      12000,
    )
    // A slow cleanup from an earlier visit cannot stop a newer request.
    await leave('q-stop')
    assert.equal((await read()).questions[0].answers[0].state, 'working')
    assert.equal((await w.ask({ op: 'terminalList' }))[0].id, reopened.session)
    await leave('q-exit')
    assert.equal((await finish()).state, 'stopped')
    await leave('q-exit')
    assert.equal((await read()).questions.at(-1).text, 'Needs approval')
    assert.deepEqual(await w.ask({ op: 'terminalList' }), [])
    const open = { op: 'teamOpenSetup', id, key: 'q-first', turn: 'q-exit' }
    assert.equal((await w.reply({ ...open, id: other })).ok, false)
    assert.equal((await w.reply({ ...open, turn: 'q-stop' })).ok, false)
    assert.deepEqual(await w.ask({ op: 'terminalList' }), [])
    const count = log().length
    const { terminal: resumed } = await w.ask(open)
    assert.equal((await w.ask(open)).terminal, resumed)
    assert.deepEqual(
      (await w.ask({ op: 'terminalList' })).map((t) => t.id),
      [resumed],
    )
    assert.equal(log().length, count)
    await leave('q-exit')
    assert.deepEqual(await w.ask({ op: 'terminalList' }), [])
    // No reply references this new terminal yet. Deleting the chat still owns it.
    await w.ask(open)
    assert.equal((await w.ask({ op: 'terminalList' })).length, 1)
    await w.ask({ op: 'teamForget', id, key: 'q-first' })
    assert.equal((await read()).questions.length, 0)
    assert.deepEqual(await w.ask({ op: 'terminalList' }), [])
  },
)
