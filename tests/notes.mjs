// A project with notes, and a stand-in for Claude Code that compares them.
import fs from 'node:fs'
import path from 'node:path'
import { age, home } from './home.mjs'

/**
 * Answers a question like Claude Code, with the file for this kind of question. It waits as long as
 * there is a file with the name `hold`. It has no answer to a question with a word from
 * `refuse.json`, as often as the number there says.
 */
const claude = String.raw`
const fs = require('fs'), path = require('path')
const args = process.argv.slice(2), base = process.env.HOME
if (args[0] === 'mcp') { console.log('[]'); process.exit() }
if (!args.includes('-p')) process.exit(2)
const file = (name) => path.join(base, name)
const prompt = fs.readFileSync(0, 'utf8')
fs.appendFileSync(file('asked.jsonl'), JSON.stringify(prompt) + '\n')
const kind = prompt.startsWith('You check changes') ? 'check' : prompt.includes('{"notes":') ? 'words' : 'answer'
const refused = fs.existsSync(file('refuse.json')) ? JSON.parse(fs.readFileSync(file('refuse.json'), 'utf8')) : {}
const word = Object.keys(refused).find((word) => prompt.includes(word) && refused[word] > 0)
if (word) {
  refused[word]--
  fs.writeFileSync(file('refuse.json'), JSON.stringify(refused))
  console.log(JSON.stringify({ type: 'result', is_error: true, result: 'Overloaded' }))
  process.exit(1)
}
const answer = () => {
  if (fs.existsSync(file('hold'))) return void setTimeout(answer, 40)
  const result = fs.readFileSync(file(kind + '.txt'), 'utf8')
  const u = { inputTokens: 900, outputTokens: 40, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.01 }
  console.log(JSON.stringify({ type: 'result', is_error: false, result, modelUsage: { 'claude-opus-5-6': u } }))
}
answer()
`
/** A note without any words for the search would be asked about, too. */
export const note = (name, text, about = 'About ' + name, search = 'sample') =>
  `---\nname: ${name}\ndescription: ${JSON.stringify(about)}\n${search && `search: ${search}\n`}metadata:\n  node_type: memory\n  type: feedback\n---\n\n${text}\n`
const run = 'Run `pnpm test` before you say that a change is done.'
/** What it answers when the first two are the same. */
export const merge = {
  ...{ type: 'merge', targets: ['run.md', 'again.md'], edits: [], evidence: [], confidence: 0.9 },
  ...{ summary: 'Both say to run the tests', reason: 'One is enough' },
}

/**
 * A project with three notes. The first two say the same, and the last one leads to the second.
 * `search` has the words that a search also finds them by.
 */
export async function shop(t, search) {
  const w = await home(t, { claude })
  const id = w.init('shop'),
    root = path.join(w.base, 'shop')
  const folder = 'claude/projects/' + root.replace(/[^a-zA-Z0-9]/g, '-') + '/memory/'
  const notes = {
    'run.md': note('run', run, undefined, search),
    'again.md': note('again', 'Run pnpm test before you say a change is done.', 'About run', search),
    'port.md': note(
      'port',
      'The dev server is on port 5173. The password is Sommer-2026!. See [[again]].',
      undefined,
      search,
    ),
    'MEMORY.md':
      '- [Run the tests](run.md)\n- [Test again](again.md)\n- [Dev server](port.md) — port 5173\n',
  }
  for (const [name, text] of Object.entries(notes)) age(w.put(folder + name, text), 1)
  // Nobody needs more for this than the client.
  w.env.FLEDGENT_PYTHON = path.join(w.base, 'no-python')
  const first = w.start()
  const files = () => {
    const dir = path.join(w.base, folder)
    return Object.fromEntries(
      fs.readdirSync(dir).map((name) => [name, fs.readFileSync(path.join(dir, name), 'utf8')]),
    )
  }
  const says = (...changes) => w.put('answer.txt', JSON.stringify({ changes }))
  w.put('check.txt', JSON.stringify({ changes: [{ change: 1, lost: [], unproven: [] }] }))
  const asked = () => {
    const file = path.join(w.base, 'asked.jsonl')
    if (!fs.existsSync(file)) return []
    return fs
      .readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
  }
  const tidy = async (more = {}) => w.ask({ op: 'memoryTidy', place: id, ...more })
  const look = async () => (await w.ask({ op: 'memoryLook', place: id, language: 'English' })).memory
  return { ...w, first, id, folder, notes, files, says, asked, tidy, look }
}
