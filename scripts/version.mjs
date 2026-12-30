// Writes a new version into every file that has it: `npm run release:version 0.15.0`.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { notesOf } from './release.mjs'

const [next] = process.argv.slice(2),
  last = JSON.parse(readFileSync('package.json', 'utf8')).version
if (!/^\d+\.\d+\.\d+$/.test(next ?? '')) throw Error('Give the new version, such as 0.15.0.')
// People see it in the app before they update.
if (!notesOf(next)) throw Error(`CHANGELOG.md has no part "## ${next}" yet.`)

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n')
const edit = (file, change) => {
  const text = readFileSync(file, 'utf8'),
    now = change(text)
  if (now !== text) writeFileSync(file, now)
  return now !== text
}
const old = last.replaceAll('.', '\\.')
let count = 0
for (const file of files) {
  // Their own version, and that of the packages here that they use.
  if (/(^|\/)package\.json$/.test(file) || file.endsWith('tauri.conf.json'))
    count += edit(file, (text) =>
      text.replace(RegExp(`("(?:version|@fledgent/[\\w-]+)"\\s*:\\s*)"${old}"`, 'g'), `$1"${next}"`),
    )
  else if (file.endsWith('Cargo.toml') && /^(engines|apps)\//.test(file))
    count += edit(file, (text) =>
      text.replace(RegExp(`^version = "${old}"`, 'm'), `version = "${next}"`),
    )
  else if (file.endsWith('Cargo.lock'))
    edit(file, (text) =>
      text.replace(RegExp(`(name = "fledgent[\\w-]*"\\r?\\nversion = )"${old}"`, 'g'), `$1"${next}"`),
    )
}
edit('package-lock.json', (text) => {
  const lock = JSON.parse(text)
  lock.version = next
  for (const [where, x] of Object.entries(lock.packages)) {
    if (where.startsWith('node_modules/')) continue
    if (x.version === last) x.version = next
    for (const list of [x.dependencies, x.devDependencies])
      for (const name in list) if (name.startsWith('@fledgent/')) list[name] = next
  }
  return JSON.stringify(lock, null, 2) + '\n'
})
console.log(
  `${last} → ${next} in ${count} files. Commit them, then: git tag v${next} && git push origin v${next}`,
)
