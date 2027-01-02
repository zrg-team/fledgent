// npm run eval                          what can be measured
// npm run eval memory-search            one of them
// npm run eval memory-search -- --save  with an option of its own
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const here = import.meta.dirname
const evals = {
  browser: 'Does a session still reach the browser of its client? Needs the clients and your browser',
  'memory-search': 'Does a search find the right note?',
  'memory-speed': 'Is the memory fast with 100 projects and 16,000 notes?',
  'memory-same': 'Do two versions of the memory program do the same? Needs --old <file>',
  pages: 'What does a page cost while nobody touches it? Needs Chrome',
  instructions:
    'Where does an instruction end up in what a client sends to its model? Needs the clients',
  optimization: 'How much smaller do the two optimizations make a request? Needs the clients',
  storage: 'Where is a team kept best, and what would vectors cost? Needs Rust',
  team: 'Do roles and rules change an answer? Asks a client only with --ask',
}
// Without npm, the line that divides the two kinds of options comes along.
const [name, ...options] = process.argv.slice(2).filter((option) => option !== '--')
if (!(name in evals)) {
  const wide = Math.max(...Object.keys(evals).map((key) => key.length))
  console.log('npm run eval NAME\n')
  for (const [key, question] of Object.entries(evals)) console.log(`  ${key.padEnd(wide)}   ${question}`)
  process.exit(name ? 2 : 0)
}
const script = path.join(here, name, 'run.mjs')
const [file, args] = fs.existsSync(script)
  ? [process.execPath, [script]]
  : [
      'cargo',
      ['run', '--release', '--quiet', '--manifest-path', path.join(here, name, 'Cargo.toml'), '--'],
    ]
// They look for the app in `dist`, wherever this was started.
const { status } = spawnSync(file, [...args, ...options], { stdio: 'inherit', cwd: path.dirname(here) })
process.exit(status ?? 1)
