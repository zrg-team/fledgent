import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

/** The licenses of all libraries that are part of our Rust programs, and of what their own code goes back to. */
export function notices(engines) {
  const own = new Map()
  // Libraries for other systems are neither in the program nor on this computer.
  const host = /^host: (.+)$/m.exec(execFileSync('rustc', ['-vV'], { encoding: 'utf8' }))[1]
  for (const name of engines) {
    const place = ['--manifest-path', `engines/${name}/Cargo.toml`]
    const args = ['metadata', '--format-version', '1', '--locked', '--filter-platform', host, ...place]
    const { packages, resolve } = JSON.parse(
      execFileSync('cargo', args, { encoding: 'utf8', maxBuffer: 1 << 28 }),
    )
    const used = new Set(resolve.nodes.map((n) => n.id))
    for (const p of packages) if (p.source && used.has(p.id)) own.set(`${p.name} ${p.version}`, p)
  }
  // Many of them have the same text, so it is only there once.
  const texts = new Map()
  for (const [name, p] of [...own].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const text = license(path.dirname(p.manifest_path), p)
    texts.set(text, [...(texts.get(text) ?? []), name])
  }
  const origins = engines.map((name) => `engines/${name}/NOTICE.md`).filter((file) => existsSync(file))
  return [
    ...origins.map((file) => `${file}\n${readFileSync(file, 'utf8').trim()}`),
    ...[...texts].map(([text, names]) => names.join(', ') + '\n' + text),
  ]
}
function license(dir, { license, authors }) {
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|unlicense)/i.test(f))
  // When there is a choice, the shortest of them.
  const file = files.find((f) => /mit/i.test(f)) ?? files.sort((a, b) => a.length - b.length)[0]
  try {
    return readFileSync(path.join(dir, file), 'utf8').replaceAll('\r', '').trim()
  } catch {
    return `${license} license. ${authors.join(', ')}`.trim()
  }
}
