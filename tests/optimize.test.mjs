// What a session starts with, and the session that may change it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { home, until } from './home.mjs'
import { clients, program } from './program.mjs'
import { python } from './python.mjs'

/** Says how it was started, and stays open. */
const claude = `console.log('ARGS' + Buffer.from(JSON.stringify(process.argv.slice(2))).toString('base64') + 'END')
setInterval(() => {}, 1000)`
function claudeAbove(dir) {
  const up = path.dirname(dir)
  const names = ['CLAUDE.md', '.claude/CLAUDE.md', 'CLAUDE.local.md']
  return names.some((name) => fs.existsSync(path.join(up, name))) || (up !== dir && claudeAbove(up))
}

test('the Overview shows the files that each client reads by itself', async (t) => {
  const h = await home(t)
  const id = h.init('proj')
  h.start()
  /** The labels of the files that a client reads. */
  const reads = async (client) =>
    (await h.ask({ op: 'guides', id })).files
      .filter((f) => f.clients.includes(client))
      .map((f) => f.label)
      .sort()
  assert.deepEqual(await h.ask({ op: 'guides', id }), {
    files: [],
    without: clients,
  })

  h.dir('proj/.git')
  h.put('AGENTS.md', 'Home')
  h.put('proj/AGENTS.md', 'Project')
  h.put('codex/AGENTS.md', 'All projects')
  // Without a CLAUDE.md, Claude Code reads the AGENTS.md. One above the folder for temporary files
  // belongs to the person who runs this test, and it counts too.
  if (!claudeAbove(h.base)) assert.deepEqual(await reads('claude'), ['AGENTS.md', '~/AGENTS.md'])
  // Codex does not look above the project.
  assert.deepEqual(await reads('codex'), ['AGENTS.md', '~/codex/AGENTS.md'])
  assert.deepEqual(await reads('opencode'), ['AGENTS.md', '~/AGENTS.md'])

  h.put('proj/CLAUDE.md', 'See @docs/style.md and `@docs/quoted.md`, not @docs/missing.md\n')
  h.put('proj/docs/style.md', 'Style, with @more.md')
  h.put('proj/docs/more.md', 'More')
  h.put('proj/docs/quoted.md', 'Quoted')
  h.put('proj/.claude/rules/a/always.md', 'Always')
  h.put('proj/.claude/rules/some.md', '---\npaths:\n  - "src/**"\n---\nFor some files')
  h.put('claude/CLAUDE.md', 'All projects')
  h.put(
    'claude/projects/' + path.join(h.base, 'proj').replace(/[^a-zA-Z0-9]/g, '-') + '/memory/MEMORY.md',
    '- Note',
  )
  const own = ['.claude/rules', 'CLAUDE.md', 'docs/more.md', 'docs/style.md']
  const found = await reads('claude')
  assert.deepEqual(
    found.filter((f) => !f.includes('memory')),
    [...own, '~/claude/CLAUDE.md'].sort(),
  )
  assert.equal(found.filter((f) => f.endsWith('/memory/MEMORY.md')).length, 1)
  assert.deepEqual(await reads('opencode'), ['AGENTS.md', '~/AGENTS.md'])
  const { files, without } = await h.ask({ op: 'guides', id })
  const get = (label) => files.find((f) => f.label === label)
  assert.ok(!without.some((client) => ['claude', 'codex', 'opencode'].includes(client)))
  assert.equal(get('.claude/rules').files, 1)
  assert.match(get('.claude/rules').text, /Always/)
  assert.deepEqual([get('docs/more.md').kind, get('docs/more.md').by], ['import', 'docs/style.md'])
  assert.deepEqual(get('AGENTS.md').clients, ['codex', 'opencode'])

  // Both together when the user says so. An empty file hides the one beside it from Codex.
  h.put(
    'claude/settings.json',
    JSON.stringify({
      pluginConfigs: {
        'cc-plugin-agents-md@builtin': {
          options: { instructionFiles: 'claude-md-and-agents-md' },
        },
      },
    }),
  )
  h.put('proj/AGENTS.override.md', '')
  h.put('cfg/opencode/opencode.jsonc', '{ "instructions": ["docs/q*.md", "https://example.com/a.md"] }')
  assert.ok((await reads('claude')).includes('AGENTS.md'))
  assert.deepEqual(await reads('codex'), ['~/codex/AGENTS.md'])
  assert.deepEqual(await reads('opencode'), [
    'AGENTS.md',
    'docs/quoted.md',
    'https://example.com/a.md',
    '~/AGENTS.md',
  ])
})

test('project instructions reach every session and can be taken back', async (t) => {
  const h = await home(t)
  const id = h.init('proj')
  h.start()
  const agent = async () => (await h.ask({ op: 'list' })).agents[0]
  const set = async (text) => h.ask({ op: 'instructions', id, version: (await agent()).version, text })
  await h.ask({
    op: 'install',
    id,
    version: (await agent()).version,
    client: 'claude',
  })
  await set('  Use pnpm.\nNever push.  ')
  const { policy, guidance, profiles, canUndo, events } = await agent()
  assert.equal(policy.instructions, 'Use pnpm.\nNever push.')
  assert.match(
    guidance,
    /\[Project instructions\]\nUse pnpm\.\nNever push\.\n\[\/Project instructions\]/,
  )
  assert.equal(profiles.claude.state, 'ready')
  assert.equal(canUndo, true)
  assert.equal(events[0].kind, 'instructions')
  const { version } = await agent()
  for (const text of ['x'.repeat(6001), 'bell \u0007'])
    assert.equal((await h.reply({ op: 'instructions', id, version, text })).ok, false)
  await set('')
  assert.doesNotMatch((await agent()).guidance, /Project instructions/)
  await h.ask({ op: 'rollback', id, version: (await agent()).version })
  assert.match((await agent()).guidance, /Never push/)
})

test('only a session that the user started for it changes what its agent has', async (t) => {
  const h = await home(t)
  const id = h.init('proj')
  h.start()
  const agent = async () => (await h.ask({ op: 'list' })).agents[0]
  const gateway = (allowed, ...words) =>
    spawnSync(
      program,
      ['_gateway', '--root', path.join(h.base, 'proj'), '--agent', id, '--client', 'claude'].concat(
        allowed ? ['--optimize'] : [],
      ),
      {
        input: words.map((w) => w + '\0').join(''),
        env: {
          ...h.env,
          FLEDGENT_SESSION_AGENT: id,
          FLEDGENT_SESSION_CLIENT: 'claude',
        },
        encoding: 'utf8',
      },
    )
  const does = (...words) => {
    const { status, stdout, stderr } = gateway(true, ...words)
    assert.equal(status, 0, stderr)
    return JSON.parse(stdout)
  }
  for (const words of [
    ['instructions', 'set', 'Anything'],
    ['mcp', 'add', 'context7'],
    ['mcp', 'remove', 'context7'],
    ['skills', 'remove', 'x'],
  ]) {
    const refused = gateway(false, ...words)
    assert.equal(refused.status, 1, words.join(' '))
    assert.match(refused.stderr, /Optimize project/)
  }
  assert.equal((await agent()).policy.instructions, undefined)
  assert.equal(gateway(false, 'instructions').status, 0)

  assert.equal(does('instructions', 'set', 'Use pnpm.').instructions, 'Use pnpm.')
  assert.equal(does('instructions').instructions, 'Use pnpm.')
  assert.ok(does('mcp', 'search').servers.length > 20)
  const [first] = does('mcp', 'search', 'library', 'documentation').servers
  assert.equal(first.name, 'context7')
  assert.equal(does('mcp', 'add', 'context7').state, 'on')
  const custom = {
    name: 'mine',
    transport: 'http',
    url: 'https://example.com/mcp',
  }
  does('mcp', 'add', JSON.stringify(custom))
  const on = async () =>
    (await agent()).freehand.routes
      .filter((r) => r.enabled)
      .map((r) => r.name)
      .sort()
  assert.deepEqual(await on(), ['context7', 'mine'])
  assert.equal(does('mcp', 'remove', 'mine').state, 'off')
  assert.deepEqual(await on(), ['context7'])
  // It stays in the list of the user, so other agents keep it.
  assert.ok((await agent()).freehand.routes.some((r) => r.name === 'mine'))
  assert.equal(gateway(true, 'mcp', 'add', '{"name":"x"}').status, 1)
  assert.equal(does('instructions', 'clear').instructions, '')

  // The shell of a session passes the permission on, and only when it was started with it.
  const shell = (...flags) => {
    const args = ['-ISB', '-X', 'utf8', path.resolve('dist/freehand.pyz'), path.join(h.base, 'proj')]
    // A profile from before the app was one program names Node here.
    const child = spawn(python, [...args, 'claude', id, process.execPath, ...flags], {
      env: h.env,
      stdio: ['pipe', 'pipe', 'ignore'],
    })
    const call = (n, method, params) =>
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n')
    call(1, 'initialize', { protocolVersion: '2025-11-25' })
    const command = 'freehand instructions set "From the shell"'
    call(2, 'tools/call', { name: 'Bash', arguments: { command } })
    return new Promise((done) => {
      createInterface({ input: child.stdout }).on('line', (line) => {
        const reply = JSON.parse(line)
        if (reply.id !== 2) return
        child.once('close', () => done(reply.result))
        child.stdin.end()
      })
    })
  }
  assert.equal((await shell()).isError, true)
  assert.equal((await agent()).policy.instructions, undefined)
  const { isError, content } = await shell('--optimize')
  assert.equal(isError, false, content[0].text)
  assert.equal((await agent()).policy.instructions, 'From the shell')
})

test(
  'Optimize project starts a session with both features, also when they are off',
  { timeout: 90000 },
  async (t) => {
    const h = await home(t, { claude })
    const id = h.init('proj')
    h.start()
    const version = async () => (await h.ask({ op: 'list' })).agents[0].version
    await h.ask({
      op: 'freehand',
      id,
      version: await version(),
      enabled: false,
    })
    await h.ask({ op: 'onDemand', id, version: await version(), enabled: false })
    await h.ask({
      op: 'install',
      id,
      version: await version(),
      client: 'claude',
    })
    const size = { cols: 200, rows: 40 }
    const started = async (more) => {
      const terminal = await h.ask({
        op: 'terminalStart',
        agent: id,
        client: 'claude',
        size,
        ...more,
      })
      const args = await until(async () => {
        const { text } = await h.ask({
          op: 'terminalRead',
          id: terminal,
          from: 0,
          now: true,
        })
        const found = /ARGS([\s\S]*?)END/.exec(text.replace(/\x1b\[[0-9;?]*[a-zA-Z]|\s/g, ''))
        return found && JSON.parse(Buffer.from(found[1], 'base64').toString())
      }, 'the arguments')
      const card = (await h.ask({ op: 'terminalList' })).find((x) => x.id === terminal)
      return {
        card,
        guide: args[args.indexOf('--append-system-prompt') + 1],
        args,
      }
    }
    const plain = await started({ task: 'Hello' })
    assert.equal(plain.card.optimize, undefined)
    assert.doesNotMatch(plain.guide, /Optimize project/)
    assert.ok(!plain.args.includes('--mcp-config'))
    const { card, guide, args } = await started({
      task: 'Improve',
      optimize: true,
    })
    assert.equal(card.optimize, true)
    assert.match(guide, /\[Optimize project\][\s\S]*MCP & Skills Optimization is off for this agent/)
    assert.doesNotMatch(guide, /Do not reconfigure servers/)
    assert.match(args[args.indexOf('--mcp-config') + 1], /"--optimize"/)
  },
)
