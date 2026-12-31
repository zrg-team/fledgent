// Where does an instruction end up in what a client sends to its model? Each client of this computer
// works in a made-up home, with a stand-in for the model. Nobody is asked and nothing is paid.
//
//   npm run eval instructions
//   npm run eval instructions -- --client codex
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { find, model, plain, run } from '../client.mjs'
import { home } from '../home.mjs'

/** The text of a member at the start, another one when the session goes on, and the file of the project. */
const FIRST = 'MARK-FIRST: You are Fizz.',
  NEXT = 'MARK-NEXT: You are Lens.',
  FILE = 'MARK-FILE: Use npm.'

/**
 * The ways in which each client gets the text of a member. `first` begins a session, and `next` goes on
 * with it while the member has another text. Both say what is run, and what else is in its environment.
 */
const clients = {
  claude: (h, url) => {
    const say = (text, ...more) => [['-p', 'say ok', ...more, '--append-system-prompt', text]]
    return {
      file: 'CLAUDE.md',
      env: {
        ...{
          CLAUDE_CONFIG_DIR: h.dir('claude'),
          ANTHROPIC_BASE_URL: url,
          ANTHROPIC_API_KEY: 'stand-in',
        },
        ...{ CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1' },
      },
      ways: {
        '--append-system-prompt': {
          first: () => say(FIRST),
          next: () => say(NEXT, '--continue'),
        },
        'the same, continued with --system-prompt-snapshot off': {
          first: () => say(FIRST),
          next: () => say(NEXT, '--continue', '--system-prompt-snapshot', 'off'),
        },
      },
    }
  },
  codex: (h, url) => {
    const provider = `[model_providers.local]\nname = "Local"\nbase_url = "${url}/v1"\nwire_api = "responses"\n`
    h.put('codex/config.toml', `model = "m"\nmodel_provider = "local"\n${provider}`)
    const exec = (text, ...more) => {
      const own = ['-c', `developer_instructions="${text}"`]
      return [['exec', '--skip-git-repo-check', '-s', 'read-only', ...own, ...more, 'say ok']]
    }
    return {
      file: 'AGENTS.md',
      env: { CODEX_HOME: h.dir('codex') },
      ways: {
        developer_instructions: {
          first: () => exec(FIRST),
          next: () => exec(NEXT, 'resume', '--last'),
        },
      },
    }
  },
  opencode: (h, url) => {
    const local = {
      ...{ npm: '@ai-sdk/openai-compatible', name: 'Local', models: { m: { name: 'm' } } },
      options: { baseURL: `${url}/v1`, apiKey: 'none' },
    }
    const run = (config, ...more) => [
      ['run', '--standalone', ...more, 'say ok'],
      {
        OPENCODE_CONFIG_CONTENT: JSON.stringify({
          ...{ provider: { local }, model: 'local/m', small_model: 'local/m' },
          ...config,
        }),
      },
    ]
    const file = (text) => ({ instructions: [h.put('member.md', text)] })
    const agent = (text) => ({ agent: { fizz: { mode: 'primary', prompt: text } } })
    return {
      file: 'AGENTS.md',
      env: {
        ...{ XDG_CONFIG_HOME: h.dir('cfg'), XDG_DATA_HOME: h.dir('data') },
        ...{ XDG_STATE_HOME: h.dir('state'), XDG_CACHE_HOME: h.dir('cache') },
        OPENCODE_DISABLE_AUTOUPDATE: '1',
      },
      ways: {
        'a file in instructions': {
          first: () => run(file(FIRST)),
          next: () => run(file(NEXT), '--continue'),
        },
        'the prompt of an agent': {
          first: () => run(agent(FIRST), '--agent', 'fizz'),
          next: () => run(agent(NEXT), '--agent', 'fizz', '--continue'),
        },
      },
    }
  },
}

/** Everything that the model reads, in its order, each part with the role that it has. */
function parts(asked) {
  const text = (content) =>
    typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join('\n')
  const system = asked.system ?? asked.instructions
  const own = system ? [{ role: 'system', text: text(system) }] : []
  const rest = asked.messages ?? asked.input.filter((item) => item.type === 'message')
  return [...own, ...rest.map((m) => ({ role: m.role, text: text(m.content) }))]
}
/** Where a text is: the role of its part, and whether it stands at the start, in the middle or at the end. */
function place(asked, mark) {
  const found = parts(asked).flatMap(({ role, text }) => {
    const at = text.indexOf(mark)
    if (at < 0) return []
    const share = at / Math.max(1, text.length)
    return [
      `${role}${text.length > 2000 ? (share < 0.1 ? ', at the start' : share > 0.8 ? ', at the end' : '') : ''}`,
    ]
  })
  return found.join(' and ') || 'nowhere'
}

/** One way of one client, in a home of its own. */
async function look(name, file, way) {
  const h = home(),
    seen = []
  const { url, close } = await model(seen)
  try {
    const how = clients[name](h, url)
    const root = h.dir('shop')
    h.put(`shop/${how.file}`, FILE + '\n')
    const env = { ...plain(h), ...how.env }
    /** The request with the tools is the one of the work. Others only make a title. */
    const ask = async (step) => {
      seen.length = 0
      const [args, more] = how.ways[way][step]()
      const said = await run(file, args, root, { ...env, ...more })
      const asked = seen.findLast((r) => r.tools?.length) ?? seen.at(-1)
      if (!asked) throw new Error(`it has asked nothing: ${said.slice(-300)}`)
      return asked
    }
    const first = await ask('first'),
      next = await ask('next')
    return [
      `  ${way}`,
      `    text of the member   ${place(first, 'MARK-FIRST')}`,
      `    ${how.file.padEnd(20)} ${place(first, 'MARK-FILE')}`,
      `    changed later        the new text: ${place(next, 'MARK-NEXT')}; the old one: ${place(next, 'MARK-FIRST')}`,
    ].join('\n')
  } catch (e) {
    return `  ${way}: ${e.message}`
  } finally {
    close()
    h.end()
  }
}
/** Only for the names of the ways. */
const nowhere = { dir: () => '', put: () => '' }
async function all(name) {
  const file = find(name)
  if (!file) return `${name}: not on this computer`
  const version = spawnSync(file, ['--version'], { encoding: 'utf8' }).stdout.trim()
  const ways = Object.keys(clients[name](nowhere, '').ways)
  return [`${name}, ${version}`, ...(await Promise.all(ways.map((way) => look(name, file, way))))].join(
    '\n',
  )
}
const { values } = parseArgs({ options: { client: { type: 'string' } } })
const names = values.client ? [values.client] : Object.keys(clients)
console.log((await Promise.all(names.map(all))).join('\n\n'))
