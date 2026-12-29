#!/usr/bin/env node
// The command `fledgent` of npm, and sessions that began before an update, start here. All the work
// is done by the program beside this file.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const name = 'fledgent-app' + (process.platform === 'win32' ? '.exe' : '')
const program = fileURLToPath(new URL(name, import.meta.url))
const child = spawn(program, process.argv.slice(2), { stdio: 'inherit' })
// Ctrl+C is for that program, which decides what to do.
process.on('SIGINT', () => {})
child.on('error', (e) => {
  console.error(e.message)
  process.exit(1)
})
child.on('exit', (code) => process.exit(code ?? 1))
