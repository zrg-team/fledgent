// A made-up home, and the programs of the app that work in it. An eval never reads or changes the
// memories of the person who runs it.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { eachLine, remove } from '../tests/program.mjs'

/** A program of the app, as `npm run build` leaves it. */
export const built = (name) =>
  path.resolve('dist', `fledgent-${name}${process.platform === 'win32' ? '.exe' : ''}`)

/** An empty folder outside of the project. `end` deletes it. */
export function home() {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(tmpdir(), 'fledgent-eval-')))
  const dir = (...parts) => {
    const at = path.join(base, ...parts)
    fs.mkdirSync(at, { recursive: true })
    return at
  }
  const put = (file, text) => {
    const at = path.join(dir(path.dirname(file)), path.basename(file))
    fs.writeFileSync(at, text)
    return at
  }
  return { base, dir, put, end: () => remove(base) }
}

/** The app in a made-up home. `app` runs one of its commands in a folder, as an agent does it. */
export function appIn(h, program = built('app')) {
  const user = h.dir('home')
  const env = {
    ...{ PATH: h.dir('bin'), HOME: user, USERPROFILE: user, FLEDGENT_HOME: h.dir('state') },
    ...{ LOCALAPPDATA: h.dir('local'), APPDATA: h.dir('roam'), TEMP: h.dir('temp'), TMP: h.dir('temp') },
  }
  // A program of Windows needs these.
  for (const key of ['SystemRoot', 'ComSpec', 'PATHEXT'])
    if (process.env[key]) env[key] = process.env[key]
  const app = (args, cwd) =>
    new Promise((done, fail) => {
      const child = spawn(program, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
      let [out, errors] = ['', '']
      child.stdout.on('data', (data) => (out += data))
      child.stderr.on('data', (data) => (errors += data))
      child.on('close', (code) => (code ? fail(new Error(args.join(' ') + ': ' + errors)) : done(out)))
    })
  return { app, env }
}

/** A note as a file. `search` has other words for the same thing. */
export function noteFile({ name, kind, title, text, search }) {
  const head = [`name: ${name}`, `description: ${JSON.stringify(title)}`]
  if (search) head.push(`search: ${search}`)
  return `---\n${head.join('\n')}\nmetadata:\n  type: ${kind}\n---\n\n${text}\n`
}

/**
 * The memory program. It answers one line for each question. `at` says where everything is, as
 * `engines/app` does it, see `Where` in `engines/memory/src/model.rs`.
 */
export function memory(program, at) {
  const child = spawn(program, ['serve'], { stdio: ['pipe', 'pipe', 'inherit'] })
  const waiting = []
  eachLine(child.stdout, (line) => waiting.shift()?.done(JSON.parse(line)))
  const over = new Promise((done) => child.on('exit', done))
  over.then(() => waiting.forEach((w) => w.fail(new Error('The memory program has ended'))))
  const ask = async (op, more = {}) => {
    const reply = await new Promise((done, fail) => {
      waiting.push({ done, fail })
      child.stdin.write(JSON.stringify({ op, ...more, at }) + '\n')
    })
    if (reply.error) throw new Error(`${op}: ${reply.error}`)
    return reply.data
  }
  const end = () => {
    child.stdin.end()
    return over
  }
  return { pid: child.pid, ask, end }
}
