// Synchronize the version in package.json with the packages, desktop app and Rust programs.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { notesOf } from './release.mjs'

export const currentVersion = () => JSON.parse(readFileSync('package.json', 'utf8')).version
export const isReleaseVersion = (version) =>
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)

export function versionChanges(version) {
  const files = execFileSync('git', ['ls-files', '-z'], {
    encoding: 'utf8',
  }).split('\0')
  const changes = new Map()
  const edit = (file, update) => {
    const text = readFileSync(file, 'utf8')
    const next = update(text)
    if (next !== text) changes.set(file, next)
  }
  for (const file of files) {
    if (file === 'package.json' || /^(apps|packages)\/[^/]+\/package\.json$/.test(file))
      edit(file, (text) =>
        text.replace(
          /("(?:version|@fledgent\/[\w-]+)"\s*:\s*)"\d+\.\d+\.\d+"/g,
          '$1"' + version + '"',
        ),
      )
    else if (/^apps\/.+\/tauri\.conf\.json$/.test(file))
      edit(file, (text) => text.replace(/("version"\s*:\s*)"[^"]+"/, '$1"' + version + '"'))
    else if (/^(engines|apps)\/.+\/Cargo\.toml$/.test(file))
      edit(file, (text) => text.replace(/^version = "[^"]+"/m, 'version = "' + version + '"'))
    else if (file.endsWith('/Cargo.lock'))
      edit(file, (text) =>
        text.replace(/(name = "fledgent[\w-]*"\r?\nversion = )"[^"]+"/g, '$1"' + version + '"'),
      )
  }
  edit('package-lock.json', (text) => {
    const lock = JSON.parse(text)
    lock.version = version
    for (const [where, entry] of Object.entries(lock.packages)) {
      if (where.startsWith('node_modules/')) continue
      if (!where || entry.name?.startsWith('@fledgent/')) entry.version = version
      for (const list of [entry.dependencies, entry.devDependencies])
        for (const name in list) if (name.startsWith('@fledgent/')) list[name] = version
    }
    return JSON.stringify(lock, null, 2) + '\n'
  })
  return changes
}

export function writeVersions(changes) {
  for (const [file, text] of changes) writeFileSync(file, text)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [version = currentVersion()] = process.argv.slice(2)
  if (!isReleaseVersion(version)) throw Error('Give the new version, such as 0.20.0.')
  if (!notesOf(version)) throw Error('CHANGELOG.md has no part "## ' + version + '" yet.')
  const changes = versionChanges(version)
  writeVersions(changes)
  console.log('Version ' + version + ' synchronized in ' + changes.size + ' files.')
}
