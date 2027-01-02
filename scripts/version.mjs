// The version is in the root package.json, and nowhere else by hand. Every build and every release
// writes it into the packages, the desktop app and the Rust programs.
//   node scripts/version.mjs            takes over the one of package.json
//   node scripts/version.mjs 0.22.0     writes this one everywhere, package.json too
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const desktop = 'apps/desktop/src-tauri'

export const currentVersion = () => JSON.parse(readFileSync('package.json', 'utf8')).version
export const isReleaseVersion = (version) =>
  typeof version === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)

/** Compare release numbers by component, including 0.10.0 after 0.9.9. */
export function isNewer(version, previous) {
  if (!isReleaseVersion(version) || !isReleaseVersion(previous)) return false
  const before = previous.split('.').map(BigInt)
  for (const [index, n] of version.split('.').map(BigInt).entries())
    if (n !== before[index]) return n > before[index]
  return false
}

/** All files that have it. */
export function versionFiles() {
  const inside = (dir, ...names) =>
    existsSync(dir) ? readdirSync(dir).flatMap((x) => names.map((name) => `${dir}/${x}/${name}`)) : []
  return [
    ...['package.json', 'package-lock.json'],
    ...inside('apps', 'package.json'),
    ...inside('packages', 'package.json'),
    ...inside('engines', 'Cargo.toml', 'Cargo.lock'),
    ...['tauri.conf.json', 'Cargo.toml', 'Cargo.lock'].map((name) => `${desktop}/${name}`),
  ].filter((file) => existsSync(file))
}

/** The text of such a file with this version. Nothing else in it changes. */
export function withVersion(file, text, version) {
  const name = file.split('/').at(-1)
  if (name === 'Cargo.toml') return text.replace(/^version = "[^"]+"/m, `version = "${version}"`)
  if (name === 'Cargo.lock')
    return text.replace(/(name = "fledgent[\w-]*"\r?\nversion = )"[^"]+"/g, `$1"${version}"`)
  if (name === 'tauri.conf.json') return text.replace(/("version"\s*:\s*)"[^"]+"/, `$1"${version}"`)
  if (name === 'package.json')
    return text.replace(
      /("(?:version|@fledgent\/[\w-]+)"\s*:\s*)"\d+\.\d+\.\d+[^"]*"/g,
      `$1"${version}"`,
    )
  const lock = JSON.parse(text)
  lock.version = version
  for (const [where, entry] of Object.entries(lock.packages)) {
    if (where.startsWith('node_modules/')) continue
    if (!where || entry.name?.startsWith('@fledgent/')) entry.version = version
    for (const list of [entry.dependencies, entry.devDependencies])
      for (const name in list) if (name.startsWith('@fledgent/')) list[name] = version
  }
  return JSON.stringify(lock, null, 2) + '\n'
}

/** The files that have another version, with their new text. */
export function versionChanges(version) {
  const changes = new Map()
  for (const file of versionFiles()) {
    const text = readFileSync(file, 'utf8'),
      next = withVersion(file, text, version)
    if (next !== text) changes.set(file, next)
  }
  return changes
}

/** Writes the version into all files that have another one. */
export function syncVersions(version = currentVersion()) {
  if (!isReleaseVersion(version))
    throw Error(`"${version}" is no version. Use three numbers such as 0.22.0 in package.json.`)
  const changes = versionChanges(version)
  for (const [file, text] of changes) writeFileSync(file, text)
  if (changes.size) console.log(`Wrote version ${version} into ${changes.size} files.`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) syncVersions(process.argv[2])
