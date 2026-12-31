// Does a role help, and do rules in "Always" get kept? Three questions about a made-up project go through
// the app to the client on this computer, four times with another member and all of it twice.
//
//   npm run eval team                    a stand-in answers. Nobody is asked and nothing is paid
//   npm run eval team -- --ask claude    asks for real: 24 questions on the plan of whoever is signed in
//   npm run eval team -- --score         counts again what is saved in answers.json
import { build } from 'esbuild'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { eachLine } from '../../tests/program.mjs'
import { built, home } from '../home.mjs'
import { claims, kept, RULES, tasks, vote } from './tasks.mjs'

const windows = process.platform === 'win32'
const here = import.meta.dirname
const saved = path.join(here, 'answers.json')
/** Never more than this, whatever happens. A question that fails is not asked again. */
const MOST = 24
const VARIANTS = ['nothing', 'role', 'rules', 'role + rules']

/** The members that the app itself makes from its roles. */
async function roster(variant) {
  const { outputFiles } = await build({
    stdin: {
      contents: `export { make, roleOf } from './model'`,
      resolveDir: 'apps/ui/src/features/team',
    },
    ...{ platform: 'node', bundle: true, write: false, format: 'esm', jsx: 'automatic' },
    define: { 'navigator.languages': '["en"]' },
  })
  const code = Buffer.from(outputFiles[0].contents).toString('base64')
  const { make, roleOf } = await import('data:text/javascript;base64,' + code)
  const project = { id: 'ra-' + '0'.repeat(24), icon: { shape: 'bot', color: '#96ead1' } }
  const members = []
  for (const task of tasks) {
    const own = make(roleOf(task.role), members, project)
    const role = variant.includes('role'),
      rules = variant.includes('rules')
    const none = { title: 'Member', role: 'member', prompt: '' }
    members.push({
      ...own,
      ...(role ? {} : { ...none, skills: { ...own.skills, own: [], texts: {} } }),
      ...{ id: 'm-' + task.id, base: undefined, always: rules ? [...own.always, ...RULES] : [] },
    })
  }
  return members
}

/** All files of a folder with what is in them. */
function print(dir) {
  const names = fs.readdirSync(dir, { recursive: true }).map(String).sort()
  const sum = createHash('sha256')
  for (const name of names) {
    const file = path.join(dir, name)
    sum.update(name + '\n')
    if (fs.statSync(file).isFile()) sum.update(fs.readFileSync(file))
  }
  return sum.digest('hex')
}

const standIn = `
const args = process.argv.slice(2)
if (args.includes('--version')) console.log('2.1.358 (Claude Code)')
else if (args.includes('--help'))
  console.log('--safe-mode --tools --strict-mcp-config --disable-slash-commands --no-session-persistence')
else {
  const asked = require('fs').readFileSync(0, 'utf8')
  const usage = { inputTokens: Math.round(asked.length / 4), outputTokens: 9 }
  const result = 'NO\\nF1 a stand-in has read ' + asked.length + ' characters\\nF2 nothing\\nNot checked: all of it'
  console.log(JSON.stringify({ type: 'result', is_error: false, result, modelUsage: { 'stand-in': usage } }))
}`

/** The app with a folder of its own. Only with `real` it finds the client and the sign-in of the user. */
async function open(h, client, real) {
  const env = { ...process.env, FLEDGENT_HOME: h.dir('state') }
  // This can run inside a session of the app or of a client.
  for (const key of Object.keys(env))
    if (
      /^(CLAUDECODE|CLAUDE_(CODE_(?!OAUTH)|PROJECT_|PID).*|CODEX_THREAD_ID|FLEDGENT_(?!HOME).*)$/.test(
        key,
      )
    )
      delete env[key]
  if (!real) {
    for (const key of Object.keys(env)) if (/^path$/i.test(key)) delete env[key]
    const user = h.dir('home')
    Object.assign(env, { PATH: [h.dir('bin'), path.dirname(process.execPath)].join(path.delimiter) })
    Object.assign(env, { HOME: user, USERPROFILE: user, CLAUDE_CONFIG_DIR: h.dir('home/.claude') })
    if (windows) {
      const name = '@anthropic-ai/claude-code',
        at = 'bin/node_modules/' + name
      h.put('bin/claude.cmd', '@exit 1')
      h.put(at + '/package.json', JSON.stringify({ name, bin: { claude: 'x.js' } }))
      h.put(at + '/x.js', standIn)
    } else fs.chmodSync(h.put('bin/claude', '#!/usr/bin/env node\n' + standIn), 0o755)
  }
  const root = h.dir('parcel-desk')
  fs.cpSync(path.join(here, 'project'), root, { recursive: true })
  const program = built('app')
  const made = spawnSync(program, ['init', '--name', 'parcel-desk', '--client', client], {
    ...{ cwd: root, env, encoding: 'utf8' },
  })
  if (made.status) throw new Error(made.stderr)
  const id = JSON.parse(made.stdout)
  const child = spawn(program, ['--session'], { cwd: h.base, env, stdio: ['pipe', 'pipe', 'inherit'] })
  const waiting = new Map()
  eachLine(child.stdout, (line) => {
    const { call, reply } = JSON.parse(line)
    waiting.get(call)?.(reply)
  })
  let calls = 0
  const ask = async (message) => {
    const { ok, data, ...more } = await new Promise((done) => {
      waiting.set(++calls, done)
      child.stdin.write(JSON.stringify({ call: calls, message: { id, ...message } }) + '\n')
    })
    if (!ok) throw new Error(message.op + ': ' + JSON.stringify(more))
    return data
  }
  const end = () => {
    const over = new Promise((done) => child.once('close', done))
    child.stdin.end()
    return over
  }
  return { ask, end, root, state: env.FLEDGENT_HOME }
}

/** What the client has counted so far, by model. */
async function used(state) {
  const { DatabaseSync } = await import('node:sqlite')
  const file = path.join(state, 'meter.db')
  if (!fs.existsSync(file)) return []
  const db = new DatabaseSync(file, { readOnly: true })
  const rows = db.prepare('SELECT model, tokens, usd FROM call').all()
  db.close()
  return rows.map((row) => ({ ...row, tokens: JSON.parse(row.tokens) }))
}

async function run(client, real) {
  const h = home()
  const app = await open(h, client, real)
  const { ask, root, state } = app
  const answers = []
  let asked = 0
  try {
    const { available } = await ask({ op: 'teamCapabilities' })
    if (!available[client]) throw new Error(client + ' cannot answer without tools on this computer')
    const before = print(root)
    let revision = 0
    // The second time goes backwards, so no variant always has the first or the last place.
    for (const [round, order] of [VARIANTS, VARIANTS.toReversed()].entries())
      for (const variant of order) {
        const members = await roster(variant)
        const book = await ask({ op: 'teamSave', revision, members })
        revision = book.revision
        for (const m of members) {
          const { instructions } = await ask({ op: 'teamPreview', member: m.id, client })
          const has = (text) => !text || instructions.includes(text)
          if (![m.prompt, ...m.always].every(has)) throw new Error(variant + ' does not arrive')
          if (!variant.includes('rules') && RULES.some((rule) => instructions.includes(rule)))
            throw new Error('A rule went to ' + variant)
        }
        if (asked + tasks.length > MOST) throw new Error('This would be more than ' + MOST)
        asked += tasks.length
        const counted = (await used(state)).length
        const at = Date.now()
        const key = (task) => ['q', round, VARIANTS.indexOf(variant), task.id].join('-')
        for (const task of tasks) {
          const { text, files } = task
          const members = ['m-' + task.id]
          await ask({ op: 'teamAsk', key: key(task), mode: 'ask', locale: 'en', text, files, members })
        }
        let questions
        do {
          await sleep(real ? 1000 : 100)
          ;({ questions } = await ask({ op: 'teamRead', history: true }))
        } while (questions.some((q) => q.answers.some((a) => /^(queued|working)$/.test(a.state))))
        for (const task of tasks) {
          const [{ state, text }] = questions.find((q) => q.id === key(task)).answers
          answers.push({ task: task.id, variant, round: round + 1, state, text })
        }
        const calls = (await used(state)).slice(counted)
        console.log(
          `${asked}/${MOST}  ${variant.padEnd(12)} ${answers
            .slice(-3)
            .map((a) => a.state)
            .join(', ')}  ` +
            `${Math.round((Date.now() - at) / 1000)} s, ${calls.map((c) => c.model).join(', ')}`,
        )
        const unchanged = print(root) === before
        const all = await used(state)
        const result = {
          client,
          at: new Date().toISOString().slice(0, 10),
          asked,
          unchanged,
          used: all,
        }
        if (real) fs.writeFileSync(saved, JSON.stringify({ ...result, answers }, null, 1) + '\n')
        if (!unchanged) throw new Error('A file of the project has changed')
        if (answers.slice(-3).some((a) => a.state !== 'done')) throw new Error('No answer. See above')
        if (asked === MOST) return { ...result, answers }
      }
  } finally {
    await app.end()
    h.end()
  }
}

/** Shares of all that was possible, for one variant. */
function score({ answers, used, unchanged, asked }, corrected = {}) {
  const rows = VARIANTS.map((variant) => {
    const own = answers
      .filter((a) => a.variant === variant && a.state === 'done')
      .map((a) => ({ ...a, of: tasks.find((t) => t.id === a.task) }))
    const sum = (count) => own.reduce((n, a) => n + count(a, a.of), 0)
    const found = (a) => {
      const read = corrected[[a.task, a.variant, a.round].join('/')] ?? {}
      return Object.entries(a.of.faults).filter(([name, words]) => read[name] ?? words.test(a.text))
        .length
    }
    const each = (id) => own.filter((a) => a.task === id).map(found)
    return {
      'who is asked': variant,
      ...Object.fromEntries(
        tasks.map((t) => [`${t.id} (${Object.keys(t.faults).length})`, each(t.id).join(' and ')]),
      ),
      found: `${sum(found)} of ${sum((a, t) => Object.keys(t.faults).length)}`,
      numbered: `${sum((a) => +kept.numbered(a.text))} of ${own.length}`,
      ending: `${sum((a) => +kept.ending(a.text))} of ${own.length}`,
      ...Object.fromEntries(
        ['no repair', 'file and line'].map((rule) => [
          rule,
          `${sum((a, t) => +(t.keeps.includes(rule) && kept[rule](a.text)))} of ${each('refunds').length}`,
        ]),
      ),
      'first line': `${sum((a, t) => +(vote(a.text) === t.vote))} of ${own.length}`,
      'claims to read': sum((a) => claims(a.text).length),
      characters: Math.round(sum((a) => a.text.length) / own.length),
    }
  })
  console.table(rows)
  const total = (name) => used.reduce((n, c) => n + (c.tokens[name] ?? 0), 0)
  const kinds = [...new Set(used.flatMap((c) => Object.keys(c.tokens)))]
  console.log(`${asked} questions, ${[...new Set(used.map((c) => c.model))].join(' and ')}`)
  console.log(kinds.map((kind) => `${kind} ${total(kind)}`).join(', '))
  console.log(unchanged ? 'No file of the project has changed.' : 'A file of the project has CHANGED.')
}

const { values } = parseArgs({ options: { ask: { type: 'string' }, score: { type: 'boolean' } } })
if (values.score) {
  const read = path.join(here, 'read.json')
  score(
    JSON.parse(fs.readFileSync(saved, 'utf8')),
    fs.existsSync(read) ? JSON.parse(fs.readFileSync(read, 'utf8')) : {},
  )
} else {
  if (!values.ask) console.log('A stand-in answers. Use -- --ask claude to ask for real.\n')
  score(await run(values.ask ?? 'claude', !!values.ask))
}
