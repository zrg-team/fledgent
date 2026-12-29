// A stand-in for Codex that tests skills. No test may ask a real client.
import fs from 'node:fs'
import path from 'node:path'

/**
 * It solves every check with a skill and none without it. A skill whose text has the word
 * "useless" helps with nothing, and at "broken" the client fails.
 */
const answers = `
const prompt = require('fs').readFileSync(0, 'utf8')
const three = (value) => [value, value, value]
if (log) require('fs').appendFileSync(log, process.cwd() + '\\n')
if (/broken/.test(prompt)) {
  console.error('This client is broken')
  process.exit(3)
}
function answer() {
  if (prompt.startsWith('You are writing a small test'))
    return { tasks: three({ task: 'A task', checks: three('A check') }), yes: three('yes'), no: three('no') }
  if (prompt.startsWith('Follow this skill'))
    return { answers: three(/useless/.test(prompt) ? 'plain' : 'helped') }
  if (prompt.startsWith('Answer each task')) return { answers: three('plain') }
  if (prompt.startsWith('An agent can load')) {
    const name = prompt.match(/^- ([^:]+):/m)[1]
    return { skills: [...prompt.matchAll(/^\\d\\. (yes|no)$/gm)].map((m) => (m[1] === 'yes' ? name : 'none')) }
  }
  const met = (side) => [...prompt.matchAll(RegExp('<' + side + '>\\\\n(.*)', 'g'))].map((m) => m[1] === 'helped')
  const y = met('y')
  return { results: met('x').map((x, i) => ({ x: three(x), y: three(y[i]) })) }
}
setTimeout(() => {
  console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify(answer()) } }))
  console.log(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 10, cached_input_tokens: 0, output_tokens: 1 } }))
}, wait)
`

/** Puts it in a folder that has to be on the PATH. Each call adds a line to `log`. */
export function standIn(bin, { log = '', wait = 0 } = {}) {
  const script = `const log = ${JSON.stringify(log)}, wait = ${wait}\n${answers}`
  const write = (name, text, mode) => {
    const file = path.join(bin, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text, { mode })
  }
  if (process.platform !== 'win32') return write('codex', '#!/usr/bin/env node\n' + script, 0o755)
  write('codex.cmd', '@exit 1')
  const about = { name: '@openai/codex', bin: { codex: 'codex.js' } }
  write('node_modules/@openai/codex/package.json', JSON.stringify(about))
  write('node_modules/@openai/codex/codex.js', script)
}
