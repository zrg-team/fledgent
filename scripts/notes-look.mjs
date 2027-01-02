import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import Markdown from 'markdown-it'
import { book, saveNotes, notesOf, pageOf, shortOf, versionsIn } from './notes.mjs'
import { lastTag, prepareNotes } from './prepare-notes.mjs'
import { currentVersion, isNewer, isReleaseVersion } from './version.mjs'
import { downloadsOf, sampleFiles } from './release.mjs'

const look = 'trial/release-notes.html'

/** The page on GitHub, and beside it what an installed app shows. */
function draw(version) {
  const markdown = new Markdown({ html: true })
  const page = pageOf(version, downloadsOf(version, sampleFiles(version)), {
    from: '../',
  })
  const parts = {
    version,
    page: markdown.render(page),
    app: markdown.render(shortOf(notesOf(version)).replace('\n', '\n\n')),
  }
  const frame = readFileSync(new URL('notes-look.html', import.meta.url), 'utf8')
  mkdirSync(path.dirname(look), { recursive: true })
  writeFileSync(
    look,
    frame.replace(/\{(version|page|app)\}/g, (_, name) => parts[name]),
  )
}
/** What has changed in the app since the version before. It is easy to forget something. */
function changesBefore(version) {
  const all = versionsIn(readFileSync(book, 'utf8')),
    before = all[all.indexOf(version) + 1]
  if (!before) return
  const range = [`v${before}..HEAD`, '--', 'apps', 'engines', 'packages']
  const { stdout } = spawnSync('git', ['log', '--format=- %s', ...range], {
    encoding: 'utf8',
  })
  if (stdout)
    console.log(
      `\nChanges of the app since ${before}. Is each one that people notice in the notes?\n${stdout.trim()}`,
    )
}

try {
  const version = process.argv[2] ?? currentVersion()
  if (!isReleaseVersion(version)) throw Error('Usage: npm run release:notes -- [0.25.0]')
  const previous = lastTag()
  if (!previous || isNewer(version, previous)) {
    const { files, problems, original } = await prepareNotes(version, previous)
    if (readFileSync(book, 'utf8') !== original)
      throw Error('The notes changed. Run npm run release:notes again.')
    for (const file of saveNotes(files).keys()) console.log(`Wrote ${file}`)
    changesBefore(version)
    console.log(
      problems.length ? `\nStill missing:\n- ${problems.join('\n- ')}` : '\nThe notes are ready.',
    )
  } else if (!notesOf(version)) throw Error(`No notes for ${version}.`)
  draw(version)
  console.log(`\nHow it will look: ${pathToFileURL(path.resolve(look)).href}`)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
