// Shows how the notes of the next version will look, and says what is missing. It writes what nobody
// has to do by hand: the icons and the banner. Usage: npm run release:notes -- [0.22.0]
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import Markdown from 'markdown-it'
import { book, fillNotes, folder, notesOf, pageOf, problemsOf, shortOf, versionsIn } from './notes.mjs'
import { downloadsOf, sampleFiles } from './release.mjs'

const look = 'trial/release-notes.html'

const skeleton = (version) => `## ${version}

### Name of the best new thing

Two sentences: what is better now, and for whom.

![What is on the picture](${folder(version)}/name.webp)

### Also new

### Fixed

`
/** The notes of a version that has none yet, above the others. */
function begin(version) {
  const text = readFileSync(book, 'utf8')
  if (versionsIn(text).includes(version)) return
  writeFileSync(book, text.replace(/^(?=## )/m, skeleton(version)))
  console.log(`Added "## ${version}" to ${book}.`)
}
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

const version = process.argv[2] ?? versionsIn(readFileSync(book, 'utf8'))[0]
if (/^\d+\.\d+\.\d+$/.test(version)) {
  begin(version)
  for (const file of fillNotes(version).keys()) console.log(`Wrote ${file}`)
  draw(version)
  changesBefore(version)
  const problems = problemsOf(version)
  console.log(
    problems.length ? `\nStill missing:\n- ${problems.join('\n- ')}` : '\nThe notes are ready.',
  )
  console.log(`\nHow it will look: ${pathToFileURL(path.resolve(look)).href}`)
} else {
  console.error('Usage: npm run release:notes -- [0.22.0]')
  process.exitCode = 1
}
