// What a release consists of. `gather` runs on each system after its installers are built, and
// `list` once at the end. It writes the file in which the installed apps look for a new version.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { home, notesOf, pageOf, shortOf } from './notes.mjs'

const out = 'release',
  downloads = home + '/releases/download'

/** The parts of a build that people download, and the one that an installed app takes. */
export function partsOf({ platform, arch, version }) {
  const cpu = { x64: 'x86_64', arm64: 'aarch64' }[arch]
  if (platform === 'win32')
    return {
      target: `windows-${cpu}-nsis`,
      update: { from: `nsis/Fledgent_${version}_${arch}-setup.exe` },
      more: [],
    }
  if (platform === 'darwin') {
    const name = `Fledgent_${version}_${arch === 'x64' ? 'x64' : cpu}`
    // Tauri gives it the same name on every Mac.
    return {
      target: `darwin-${cpu}-app`,
      update: { from: 'macos/Fledgent.app.tar.gz', to: `${name}.app.tar.gz` },
      more: [`dmg/${name}.dmg`],
    }
  }
  const deb = { x64: 'amd64', arm64: 'arm64' }[arch]
  return { target: `linux-${cpu}-deb`, update: { from: `deb/Fledgent_${version}_${deb}.deb` }, more: [] }
}
/** The names that these files have in a version, for a look at its page before they are built. */
export const sampleFiles = (version) =>
  [
    ['win32', 'x64'],
    ['darwin', 'arm64'],
    ['darwin', 'x64'],
    ['linux', 'x64'],
  ].flatMap(([platform, arch]) => {
    const { update, more } = partsOf({ platform, arch, version })
    return [update.to ?? update.from, ...more].map((file) => path.basename(file))
  })
/** Which file is for whom. Only the page of the release has it, because an installed app knows. */
export function downloadsOf(version, files, base = `${downloads}/v${version}`) {
  const kinds = [
    ['Windows', /setup\.exe$/],
    ['Mac with an Apple chip', /aarch64\.dmg$/],
    ['Mac with an Intel chip', /x64\.dmg$/],
    ['Ubuntu and Debian', /\.deb$/],
  ]
  const links = kinds.flatMap(([who, name]) =>
    files.filter((x) => name.test(x)).map((x) => `**[${who}](${base}/${encodeURIComponent(x)})**`),
  )
  const guide = `${home}/blob/v${version}/docs/GUIDE.md#install`
  return [
    `⬇️ ${links.join(' · ')}`,
    `<sub>Already have Fledgent? It updates itself. The first time, Windows and macOS ask once whether you trust the app. On a Mac, select **Done** and not **Move to Trash**. [What to select then](${guide})</sub>`,
  ].join('\n\n')
}
/** The answer to every installed app that asks for a new version. */
export function answerOf(version, notes, found, base = `${downloads}/v${version}`) {
  const platforms = Object.fromEntries(
    found.map(({ target, file, signature }) => [
      target,
      { url: `${base}/${encodeURIComponent(file)}`, signature },
    ]),
  )
  return { version, notes, pub_date: new Date().toISOString(), platforms }
}

export function gather(bundle = 'apps/desktop/src-tauri/target/release/bundle') {
  const { version } = JSON.parse(readFileSync('apps/desktop/src-tauri/tauri.conf.json', 'utf8'))
  const { target, update, more } = partsOf({ ...process, version })
  mkdirSync(out, { recursive: true })
  const file = update.to ?? path.basename(update.from)
  copyFileSync(`${bundle}/${update.from}`, `${out}/${file}`)
  for (const other of more) copyFileSync(`${bundle}/${other}`, `${out}/${path.basename(other)}`)
  const signature = readFileSync(`${bundle}/${update.from}.sig`, 'utf8').trim()
  writeFileSync(`${out}/${target}.part.json`, JSON.stringify({ version, target, file, signature }))
}
export function list(base) {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
  const parts = readdirSync(out).filter((name) => name.endsWith('.part.json'))
  const found = parts.map((name) => JSON.parse(readFileSync(`${out}/${name}`, 'utf8')))
  if (!found.length) throw Error('There is nothing to publish.')
  const other = found.find((x) => x.version !== version)
  if (other) throw Error(`${other.target} is version ${other.version} and not ${version}.`)
  const notes = notesOf(version)
  if (!notes) throw Error(`CHANGELOG.md does not say what is new in ${version}.`)
  writeFileSync(
    `${out}/latest.json`,
    JSON.stringify(answerOf(version, shortOf(notes), found, base), null, 2),
  )
  writeFileSync('release-notes.md', pageOf(version, downloadsOf(version, readdirSync(out), base)) + '\n')
  for (const name of parts) rmSync(`${out}/${name}`)
  console.log(readdirSync(out).join('\n'))
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [what, base] = process.argv.slice(2)
  if (what === 'gather') gather()
  else if (what === 'list') list(base)
  else throw Error('gather or list')
}
