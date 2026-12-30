import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fetched, host, made } from './parts.mjs'

/** The libraries that a program of Windows asks for by name. */
function libraries(file) {
  const all = readFileSync(file)
  if (all.toString('latin1', 0, 2) !== 'MZ') return []
  const header = all.readUInt32LE(60),
    sections = all.readUInt16LE(header + 6),
    optional = header + 24,
    table = optional + all.readUInt16LE(header + 20)
  /** Where something is in the file. The header only says where it will be in memory. */
  const at = (address) => {
    for (let s = table; s < table + 40 * sections; s += 40) {
      const start = all.readUInt32LE(s + 12)
      if (address >= start && address < start + all.readUInt32LE(s + 16))
        return address - start + all.readUInt32LE(s + 20)
    }
  }
  const names = []
  // The list of imports is the second of the tables. Its last line is empty.
  let line = at(all.readUInt32LE(optional + (all.readUInt16LE(optional) === 0x20b ? 112 : 96) + 8))
  for (; line && all.readUInt32LE(line + 12); line += 20) {
    const name = at(all.readUInt32LE(line + 12))
    names.push(all.toString('latin1', name, all.indexOf(0, name)))
  }
  return names
}
/**
 * A Bash with the usual tools for a computer with Windows that has none. It is a small part of Git
 * for Windows. Mac and Linux have Bash themselves.
 */
export async function buildBash(target = host()) {
  const parts = JSON.parse(readFileSync('engines/bash/parts.json', 'utf8'))
  if (!parts.sha256[target]) return
  const sources = [
    'engines/bash/parts.json',
    'engines/bash/profile',
    'engines/bash/NOTICE.md',
    'scripts/bash.mjs',
  ]
  return made('bash', target, sources, async (dir) => {
    const from = parts.from.replace('{cpu}', parts.cpu[target])
    const file = await fetched('bash', from, parts.sha256[target]),
      all = `${path.dirname(file)}/git`
    // The archive unpacks itself. The tar of Windows can not read all of it.
    rmSync(all, { recursive: true, force: true })
    execFileSync(file, ['-y', `-o${all}`], { stdio: 'ignore' })
    const copy = (name, to) => {
      mkdirSync(path.dirname(`${dir}/${to}`), { recursive: true })
      copyFileSync(`${all}/${name}`, `${dir}/${to}`)
    }
    const bin = 'usr/bin/'
    const wanted = parts.programs.join(' ').split(' ')
    const todo = wanted.map((name) => (existsSync(`${all}/${bin}${name}.exe`) ? `${name}.exe` : name))
    // The libraries of Windows itself are not in this folder.
    for (const done = new Set(); todo.length; ) {
      const name = todo.pop()
      if (done.has(name)) continue
      done.add(name)
      copy(bin + name, bin + name)
      todo.push(
        ...libraries(`${all}/${bin}${name}`).filter((other) => existsSync(`${all}/${bin}${other}`)),
      )
    }
    for (const name of parts.settings) copy(name, name)
    for (const [to, name] of Object.entries(parts.licenses)) copy(name, `licenses/${to}`)
    // Git can have changed the line endings, and Bash would take them as part of each command.
    const profile = readFileSync('engines/bash/profile', 'utf8').replaceAll('\r', '')
    writeFileSync(`${dir}/etc/profile`, profile)
    copyFileSync('engines/bash/NOTICE.md', `${dir}/NOTICE.md`)
    rmSync(all, { recursive: true, force: true })
  })
}
