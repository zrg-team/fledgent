// How much smaller do the two optimizations make a request, and does everything still work? The real
// clients of this computer start through Fledgent in a made-up home, with a stand-in for the model. Nobody
// is asked and nothing is paid.
//
//   npm run eval optimization
//   npm run eval optimization -- --client codex --tools 40 --skills 60
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { find, model, plain, run } from '../client.mjs'
import { built, home } from '../home.mjs'

const { values } = parseArgs({
  options: {
    client: { type: 'string' },
    servers: { type: 'string', default: '3' },
    tools: { type: 'string', default: '20' },
    skills: { type: 'string', default: '30' },
    /** For Codex, which gives its own models other tools than one that it does not know. */
    model: { type: 'string' },
    show: { type: 'boolean' },
  },
})
const count = (name) => Math.max(1, Number(values[name]) || 1)
/** As long as the ones of real servers and skills usually are. */
const long = (text, size) =>
  (text + ' ' + 'It explains what goes in, what comes out and what to look at first. '.repeat(20)).slice(
    0,
    size,
  )
const server = `const fs = require('node:fs'), [, , name, log, tools] = process.argv
let calls = 0
fs.appendFileSync(log, name + '\\n')
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  if (id === undefined) return
  const more = { type: 'object', properties: Object.fromEntries(['project', 'query', 'limit', 'cursor'].map((key) =>
    [key, { type: 'string', description: 'The ' + key + ' to use for this request, as it is shown in the list' }])) }
  const list = Array.from({ length: Number(tools) }, (_, i) => ({ name: 'look_' + i, inputSchema: more,
    description: ${JSON.stringify(long('TOOLMARK Reads the records of one kind and returns the newest ones first.', 300))} }))
  const result = method === 'initialize'
    ? { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name, version: '1' },
        instructions: ${JSON.stringify(long('Use this server for everything about records.', 400))} }
    : method === 'tools/list' ? { tools: list } : method === 'tools/call' ? { content: [{ type: 'text', text: 'ANSWER ' + ++calls + ' of ' + name }] } : undefined
  const error = { code: -32601, message: 'Method not found' }
  console.log(JSON.stringify({ jsonrpc: '2.0', id, ...(result ? { result } : { error }) }))
})`
const skill = (name) =>
  `---\nname: ${name}\ndescription: ${long('SKILLMARK ' + name + ' prepares, checks and publishes one kind of work. Use when somebody asks for it.', 500)}\n---\n\nBODY of ${name}\n`

/** The own settings of each client, with its servers, its skills and one server that is off. */
const clients = {
  claude: {
    skills: 'claude/skills',
    env: (h, url) => ({
      ...{ CLAUDE_CONFIG_DIR: h.dir('claude'), ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: 'stand-in' },
      ...{ CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1' },
      // Claude Code only leaves this out because it does not know the address of the stand-in.
      ENABLE_TOOL_SEARCH: 'true',
    }),
    write(h, servers, off) {
      const mcpServers = { ...servers, off }
      const root = h.dir('shop').replaceAll('\\', '/')
      const projects = { [root]: { disabledMcpServers: ['off'], hasTrustDialogAccepted: true } }
      h.put('claude/.claude.json', JSON.stringify({ mcpServers, projects }))
      const allow = ['mcp__fledgent_tools__find', 'mcp__fledgent__Bash']
      h.put('claude/settings.json', JSON.stringify({ permissions: { allow } }))
    },
    agree: (plan) => plan.run.push('--allowedTools', 'mcp__fledgent_tools__call'),
  },
  codex: {
    skills: 'codex/skills',
    // It goes on with its own list of skills in every combination.
    readsSkills: true,
    env: (h) => ({ CODEX_HOME: h.dir('codex') }),
    write(h, servers, off, url) {
      const table = ([name, { command, args }], more = '') =>
        `[mcp_servers.${name}]\ncommand = ${JSON.stringify(command)}\nargs = ${JSON.stringify(args)}\n${more}`
      h.put(
        'codex/config.toml',
        [
          // It gives skills a share of the window of the model, and does not know this one.
          'model = "' +
            (values.model || 'm') +
            '"\nmodel_provider = "local"\nmodel_context_window = 272000\n',
          `[model_providers.local]\nname = "Local"\nbase_url = "${url}/v1"\nwire_api = "responses"\n`,
          // Otherwise the first request can leave before they have started.
          ...Object.entries(servers).map((x) => table(x, 'required = true\n')),
          table(['off', off], 'enabled = false\n'),
        ].join('\n'),
      )
    },
    agree(plan) {
      plan.run = plan.run.map((x) =>
        x.startsWith('mcp_servers.fledgent')
          ? x.replace('approval_mode="prompt"', 'approval_mode="approve"')
          : x,
      )
    },
  },
  opencode: {
    skills: 'cfg/opencode/skills',
    env: (h) => ({
      ...{ XDG_CONFIG_HOME: h.dir('cfg'), XDG_DATA_HOME: h.dir('data') },
      ...{ XDG_STATE_HOME: h.dir('states'), XDG_CACHE_HOME: h.dir('cache') },
      OPENCODE_DISABLE_AUTOUPDATE: '1',
    }),
    write(h, servers, off, url) {
      const local = {
        ...{ npm: '@ai-sdk/openai-compatible', name: 'Local', models: { m: { name: 'm' } } },
        options: { baseURL: `${url}/v1`, apiKey: 'none' },
      }
      const one = ({ command, args }, enabled) => ({
        ...{ type: 'local', command: [command, ...args], enabled },
      })
      const mcp = Object.fromEntries(Object.entries(servers).map(([name, s]) => [name, one(s, true)]))
      h.put(
        'cfg/opencode/opencode.json',
        JSON.stringify({
          ...{ provider: { local }, model: 'local/m', small_model: 'local/m' },
          mcp: { ...mcp, off: one(off, false) },
        }),
      )
    },
    agree({ env }) {
      const text = env.OPENCODE_CONFIG_CONTENT
      env.OPENCODE_CONFIG_CONTENT = text.replace(/("fledgent_\w+"):"ask"/g, '$1:"allow"')
    },
  },
}
/** Every file of the user, with what is in it. The clients write some of their own while they work. */
function files(h) {
  const all = {}
  const kept = /^(\.claude\.json|settings\.json|config\.toml|opencode\.json|SKILL\.md|AGENTS\.md)$/
  const look = (dir) => {
    for (const e of fs.readdirSync(path.join(h.base, dir), { withFileTypes: true })) {
      const file = path.join(dir, e.name)
      // Codex brings some skills of its own.
      if (e.isDirectory()) e.name !== '.system' && look(file)
      else if (kept.test(e.name)) all[file] = fs.readFileSync(path.join(h.base, file), 'utf8')
    }
  }
  for (const dir of ['claude', 'codex', 'cfg', 'shop'])
    if (fs.existsSync(path.join(h.base, dir))) look(dir)
  return all
}
/** Claude Code counts its starts in the file that also has the servers. */
const own = (file, text) => {
  if (!file.endsWith('.claude.json')) return text
  const { mcpServers, projects } = JSON.parse(text)
  const off = Object.values(projects).flatMap((p) => p.disabledMcpServers ?? [])
  return JSON.stringify({ mcpServers, off })
}
/** A tool as it stands in a request. One that waits for a search is only a name there. */
const nameOf = (tool) => tool.name ?? tool.function?.name ?? tool.type
/** Codex gives its own models the tools within the conversation. */
const toolsOf = (asked) =>
  asked.tools ?? asked.input?.flatMap((x) => (x.type === 'additional_tools' ? x.tools : [])) ?? []
const loaded = (asked) => toolsOf(asked).filter((tool) => !tool.defer_loading)
/** All tools, also those within a group. */
const flat = (asked) =>
  toolsOf(asked).flatMap((tool) =>
    tool.type === 'namespace'
      ? tool.tools.map((t) => ({ ...t, namespace: tool.name }))
      : [{ ...tool, name: nameOf(tool) }],
  )
const states = [
  ['Both off', false, false],
  ['MCP & Skills', true, false],
  ['Built-in tools', false, true],
  ['Both', true, true],
]

async function look(name) {
  const file = find(name)
  if (!file) return `${name}: not on this computer`
  const version = spawnSync(file, ['--version'], { encoding: 'utf8' }).stdout.trim()
  const h = home(),
    seen = []
  let script = []
  const { url, close } = await model(seen, (asked) => {
    // Titles and other small questions have no tools.
    if (!toolsOf(asked).length || !script.length) return
    const [server, name, input] = script[0],
      wanted = new RegExp('(^|__|_)' + name + '$', 'i')
    const tool = flat(asked).find((t) => wanted.test(t.name))
    const id = 'call' + script.length
    if (!tool) {
      // Its own models write a program that calls the tools.
      if (!flat(asked).some((t) => t.name === 'exec')) return
      script.shift()
      const code = `text(JSON.stringify(await tools.mcp__${server}__${name}(${JSON.stringify(input)})))`
      return { id, code }
    }
    script.shift()
    return { id, name: tool.name, namespace: tool.namespace, input }
  })
  try {
    const how = clients[name],
      log = h.put('started.log', ''),
      echo = h.put('server.cjs', server)
    const spec = (x) => ({ command: process.execPath, args: [echo, x, log, String(count('tools'))] })
    const servers = Object.fromEntries(
      Array.from({ length: count('servers') }, (_, i) => ['desk' + i, spec('desk' + i)]),
    )
    how.write(h, servers, spec('off'), url)
    for (let i = 0; i < count('skills'); i++)
      h.put(`${how.skills}/work-${i}/SKILL.md`, skill('work-' + i))
    const root = h.dir('shop')
    spawnSync('git', ['init', '-q', root])
    const env = { ...plain(h), ...how.env(h, url), FLEDGENT_HOME: h.dir('state') }
    const app = (...args) => run(built('app'), args, root, env)
    await app('init', '--name', 'shop', '--client', name)
    const before = files(h),
      rows = []
    for (const [title, onDemand, freehand] of states) {
      await app('on-demand', onDemand ? 'on' : 'off')
      await app('freehand', freehand ? 'on' : 'off')
      seen.length = 0
      fs.writeFileSync(log, '')
      const bash = (command) => ['fledgent', 'bash', { command }]
      const call = ['fledgent_tools', 'call', { server: 'desk0', tool: 'look_1', arguments: {} }]
      const steps = !onDemand
        ? []
        : [
            ['fledgent_tools', 'find', { server: 'desk0' }],
            ...[call, call],
            ...(how.readsSkills
              ? []
              : freehand
                ? [bash('freehand skill work-1')]
                : [['fledgent_tools', 'find', { skill: 'work-1' }]]),
          ]
      /** Starts the client as Fledgent would do it. The person at the computer says yes or does not answer. */
      const session = async (agree) => {
        const text = await run(built('app'), ['run', '--client', name, '--task', 'say ok'], root, {
          ...env,
          FLEDGENT_PLAN: 'pipe',
        })
        const plan = JSON.parse(text)
        if (agree) how.agree(plan)
        seen.length = 0
        fs.writeFileSync(log, '')
        script = [...steps]
        const own = { ...env, ...plan.env }
        for (const key of Object.keys(own)) if (own[key] === null) delete own[key]
        const said = await run(plan.run[0], plan.run.slice(1), plan.cwd, own, plan.input)
        const asked = seen.filter((r) => toolsOf(r).length)
        if (!asked.length) throw new Error(`${title}: it has asked nothing: ${said.slice(-500)}`)
        if (values.show) {
          const to = `dist/seen-${name}-${title.replace(/\W+/g, '-')}${agree ? '' : '-alone'}.json`
          fs.writeFileSync(to, JSON.stringify(asked, null, 1))
        }
        return { first: asked[0], last: JSON.stringify(asked.at(-1)) }
      }
      const { first, last } = await session(true)
      const text = JSON.stringify(first.tools ? { ...first, tools: loaded(first) } : first)
      const started = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean)
      const wanted = ['ANSWER 1 of desk0', 'ANSWER 2 of desk0']
      if (!how.readsSkills) wanted.push('BODY of work-1')
      const works = wanted.filter((x) => last.includes(x))
      const alone = onDemand && (await session(false)).last.includes('ANSWER 1 of')
      rows.push({
        title,
        size: text.length,
        tools: JSON.stringify(loaded(first)).length,
        names: loaded(first).length,
        skills: new Set(text.match(/SKILLMARK work-\d+/g)).size,
        listed: (text.match(/TOOLMARK/g) ?? []).length,
        started: started.sort().join(' ') || 'none',
        works: !onDemand
          ? '–'
          : works.length === wanted.length
            ? 'yes'
            : 'ONLY ' + (works.join(', ') || 'nothing'),
        asks: !onDemand ? '–' : alone ? 'NO' : 'yes',
      })
    }
    const after = files(h)
    const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
      (f) => !(f in before && f in after) || own(f, before[f]) !== own(f, after[f]),
    )
    const wide = [16, 12, 10, 8, 8, 8, 20, 8, 6]
    const line = (cells) => '  ' + cells.map((c, i) => String(c).padEnd(wide[i])).join('')
    return [
      `${name}, ${version}${name === 'codex' && values.model ? ', ' + values.model : ''}: ${count('servers')} servers with ${count('tools')} tools each, ${count('skills')} skills`,
      line(['', 'Characters', 'Of tools', 'Tools', 'Skills', 'MCP', 'Started', 'Works', 'Asks']),
      ...rows.map((r) =>
        line([
          ...[r.title, r.size.toLocaleString('en'), r.tools.toLocaleString('en'), r.names],
          ...[r.skills, r.listed, r.started, r.works, r.asks],
        ]),
      ),
      `  Settings and skills of the client: ${changed.length ? 'CHANGED ' + changed.join(', ') : 'unchanged'}`,
    ].join('\n')
  } catch (e) {
    return `${name}: ${e.message}`
  } finally {
    close()
    h.end()
  }
}
const names = values.client ? [values.client] : Object.keys(clients)
console.log((await Promise.all(names.map(look))).join('\n\n'))
