import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

// These programs share one target folder, so the libraries they have in common are built once.
const target = 'engines/scan/target'
const record = `${target}/release/built.json`

function files(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((e) => {
      const file = `${dir}/${e.name}`
      return e.name === 'target' ? [] : e.isDirectory() ? files(file) : [file]
    })
}
/** The folder of a program and those of the local programs it uses. */
export function folders(dir, found = new Set()) {
  if (found.has(dir)) return found
  found.add(dir)
  for (const [, at] of readFileSync(`${dir}/Cargo.toml`, 'utf8').matchAll(/\bpath\s*=\s*"([^"]+)"/g)) {
    const other = path.posix.join(dir, at)
    if (existsSync(`${other}/Cargo.toml`)) folders(other, found)
  }
  return found
}
/** The compiler and how it is told to work. The checks on GitHub set some of these variables. */
export function compiler() {
  version ??= run('rustc', ['-vV'], 'pipe')
  const flags = Object.entries(process.env).filter(([name]) => name.startsWith('CARGO_PROFILE_'))
  return JSON.stringify([version, process.env.RUSTFLAGS, ...flags.sort()])
}
/** Changes with the content of the sources, the compiler and its flags, but not with file dates. */
export function fingerprint(name) {
  const sum = createHash('sha256').update(compiler())
  for (const file of [...folders(`engines/${name}`)].flatMap(files)) {
    const body = readFileSync(file)
    sum.update(`\n${file} ${body.length}\n`).update(body)
  }
  return sum.digest('hex')
}
/** Tells whether the finished program is still the one that was recorded. */
function output(file) {
  const { size, mtimeMs } = statSync(file, { throwIfNoEntry: false }) ?? {}
  return size && `${size} ${mtimeMs}`
}
function known() {
  try {
    return JSON.parse(readFileSync(record, 'utf8'))
  } catch {
    return {}
  }
}
function run(program, args, stdio) {
  try {
    return execFileSync(program, args, { stdio, encoding: 'utf8' })
  } catch (e) {
    if (e.code === 'ENOENT') throw Error('Rust is needed to read session logs. See the README.')
    throw e
  }
}
let version

/**
 * Builds a program from `engines` and returns its path. Cargo compares file dates, so it builds
 * again after a file was only written back. This compares the content and then skips Cargo.
 */
export function buildRust(name) {
  const file = `${target}/release/fledgent-${name}` + (process.platform === 'win32' ? '.exe' : '')
  const source = fingerprint(name)
  const last = known()[name]
  if (last?.source === source && last.output === output(file)) {
    console.log(`fledgent-${name}: no changes`)
    return file
  }
  const place = ['--manifest-path', `engines/${name}/Cargo.toml`, '--target-dir', target]
  run('cargo', ['build', '--release', '--locked', ...place], 'inherit')
  // Sources that changed during the build may not be in the program, so it is not recorded.
  if (fingerprint(name) === source)
    writeFileSync(record, JSON.stringify({ ...known(), [name]: { source, output: output(file) } }))
  return file
}
