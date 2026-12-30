import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { place } from './place.mjs'

const sum = (body) => createHash('sha256').update(body).digest('hex')
/** What this computer runs, in the words of Rust. */
export function host() {
  const cpu = { x64: 'x86_64', arm64: 'aarch64' }[process.arch] ?? process.arch
  if (process.platform === 'win32') return `${cpu}-pc-windows-msvc`
  if (process.platform === 'darwin') return `${cpu}-apple-darwin`
  const gnu = process.report.getReport().header.glibcVersionRuntime
  return `${cpu}-unknown-linux-${gnu ? 'gnu' : 'musl'}`
}
/** A file from the internet. It stays, and it is only used when it is the one that we know. */
export async function fetched(engine, from, sha256) {
  const dir = `engines/${engine}/target/downloads`,
    file = `${dir}/${sha256.slice(0, 8)}-${path.posix.basename(new URL(from).pathname)}`
  if (existsSync(file) && sum(readFileSync(file)) === sha256) return path.resolve(file)
  console.log(`Downloading ${path.posix.basename(new URL(from).pathname)}`)
  const answer = await fetch(from)
  if (!answer.ok) throw Error(`${from}: ${answer.status}`)
  const body = Buffer.from(await answer.arrayBuffer())
  if (sum(body) !== sha256) throw Error(`${from} is not the file that we know.`)
  mkdirSync(dir, { recursive: true })
  writeFileSync(`${file}.new`, body)
  renameSync(`${file}.new`, file)
  return path.resolve(file)
}
/** The tar of the system. In Git Bash another one comes first, which takes `C:` for a computer. */
export function untar(file, dir, ...more) {
  const tar = process.platform === 'win32' ? `${process.env.SystemRoot}\\System32\\tar.exe` : 'tar'
  execFileSync(tar, ['-xf', file, '-C', dir, ...more], { stdio: ['ignore', 'inherit', 'inherit'] })
}
export function files(dir, under = '') {
  return readdirSync(path.join(dir, under), { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((e) => {
      const file = under + e.name
      return e.isDirectory() ? files(dir, file + '/') : e.isFile() ? [file] : []
    })
}
const known = (dir) => {
  try {
    return readFileSync(`${dir}/parts.txt`, 'utf8')
  } catch {}
}
/**
 * Makes `to` the same as `from`. A program that is running steps aside, and what is not part of it
 * any longer goes away when nobody uses it. `parts.txt` says what is there, so this is done once.
 */
export function placeAll(from, to) {
  if (known(to) === known(from)) return false
  const all = files(from).filter((file) => file !== 'parts.txt')
  for (const file of [...all, 'parts.txt']) {
    mkdirSync(path.dirname(`${to}/${file}`), { recursive: true })
    place(`${from}/${file}`, `${to}/${file}`)
  }
  const now = new Set([...all, 'parts.txt'])
  for (const file of files(to).filter((file) => !now.has(file)))
    try {
      rmSync(`${to}/${file}`)
      // A folder that is not empty refuses it, and that is the end.
      for (let dir = path.dirname(file); dir !== '.'; dir = path.dirname(dir)) rmdirSync(`${to}/${dir}`)
    } catch {}
  return true
}
/** Makes a folder with `make` when its sources are new, and returns it. */
export async function made(engine, target, sources, make) {
  const key = sum(
    sources.map((file) => readFileSync(file, 'utf8').replaceAll('\r', '')).join('\0') + target,
  )
  const dir = path.resolve(`engines/${engine}/target/${target}`)
  if (known(dir) === key) return dir
  const temp = `${dir}.new`
  rmSync(temp, { recursive: true, force: true })
  mkdirSync(temp, { recursive: true })
  await make(temp)
  writeFileSync(`${temp}/parts.txt`, key)
  rmSync(dir, { recursive: true, force: true })
  renameSync(temp, dir)
  return dir
}
