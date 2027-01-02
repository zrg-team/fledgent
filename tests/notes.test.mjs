// What is new in a version: one part of CHANGELOG.md, its page on GitHub and the lines in the app.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { build } from 'esbuild'
import { cover } from '../scripts/cover.mjs'
import {
  areas,
  folder,
  notesOf,
  pageOf,
  problemsOf,
  read,
  shortOf,
  withIcons,
} from '../scripts/notes.mjs'
import { remove } from './program.mjs'

const notes = `Answer your agents without leaving the map.

### Running is your control room

A question opens right on the map. Answer it there.

![A question on the map](docs/assets/releases/1.1.0/answer.webp)

### 🎈 Terminals beside your files

They keep running.

![Two terminals](docs/assets/releases/1.1.0/terminals.webp)

### Also new

- **Paste images into tasks.** Agents
  see them too.
- 🦊 **Something** with its own icon.
- Nothing known here.

### Fixed

- **The start is quiet.** No white window.
`
const text = `# What is new\n\n## 1.1.0\n\n${notes}\n## 1.0.0\n\n- **First.** An entry without an icon\n`

test('every change gets an icon that fits, and one that somebody chose stays', () => {
  const next = withIcons('1.1.0', text)
  const { opening, highlights, more, fixed } = read(notesOf('1.1.0', next))
  assert.equal(opening, 'Answer your agents without leaving the map.')
  assert.deepEqual(
    highlights.map((x) => `${x.icon} ${x.title}`),
    ['📡 Running is your control room', '🎈 Terminals beside your files'],
  )
  assert.deepEqual(
    [...more, ...fixed].map((x) => `${x.icon} ${x.title}`),
    ['✅ Paste images into tasks', '🦊 Something', '✨ Nothing known here', '🚀 The start is quiet'],
  )
  assert.match(next, /^### Also new$/m)
  // A version that is online stays as it was, and a second time changes nothing.
  assert.ok(next.endsWith('- **First.** An entry without an icon\n'))
  assert.equal(withIcons('1.1.0', next), next)
  // The general icon only says that nothing was known.
  const known = next.replace('✨ Nothing known here', '✨ Skills are known')
  assert.match(withIcons('1.1.0', known), /^- 🌱 Skills are known/m)
})

test('the page shows the best first, and the app only the titles', () => {
  const page = pageOf('1.1.0', 'DOWNLOADS', { text: withIcons('1.1.0', text) })
  const order = [
    '## Answer your agents',
    'DOWNLOADS',
    '### 📡 Running',
    '### 🎈',
    '### Also new',
    '### Fixed',
  ]
  const places = order.map((part) => page.indexOf(part))
  assert.ok(
    places.every((at, i) => at >= 0 && at > (places[i - 1] ?? -1)),
    page,
  )
  // The pictures are those of this version, also when there is a newer one.
  const from = 'https://raw.githubusercontent.com/zrg-team/fledgent/v1.1.0/docs/assets/releases/1.1.0/'
  assert.ok(page.includes(`](${from}answer.webp)`), page)
  assert.ok(page.includes('- ✅ **Paste images into tasks.** Agents see them too.'), page)
  assert.ok(page.endsWith('/compare/v1.0.0...v1.1.0)'), page)
  assert.equal(
    shortOf(notesOf('1.1.0', withIcons('1.1.0', text))),
    'Answer your agents without leaving the map.\n- 📡 Running is your control room\n- 🎈 Terminals beside your files',
  )
  // Without highlights, the other entries say what is new.
  assert.equal(shortOf('Smaller.\n\n### Fixed\n\n- 💬 **One.** More'), 'Smaller.\n- 💬 One')
  // The page of the first version has nothing to compare with.
  assert.doesNotMatch(pageOf('1.0.0', '', { text }), /compare/)
})

test('a version does not go out without an opening and pictures, or as a wall of text', (t) => {
  const version = '0.0.1',
    dir = folder(version)
  t.after(() => remove(dir))
  const highlight = (title, file = `${dir}/one.webp`) => `### ${title}\n\nBetter.\n\n![It](${file})\n\n`
  const said = (notes) => problemsOf(version, notes).join('\n')
  assert.match(said(undefined), /Write what is new under "## 0\.0\.1"/)
  assert.match(said('### Also new\n\n- One'), /^Opening: Write one sentence/)
  assert.match(said('Better.'), /Nothing is listed/)
  assert.match(said('Better.\n\n### One\n\nText'), /One: It needs a picture/)
  assert.match(said('Better.\n\n' + highlight('One')), /one\.webp is not there/)
  assert.match(said('Better.\n\n' + highlight('One', 'docs/other.png')), /has to be in docs\/assets/)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(`${dir}/one.webp`, 'picture')
  assert.equal(said('Better.\n\n' + highlight('One')), '')
  assert.match(
    said(
      'Better.\n\n' +
        'One Two Three Four'
          .split(' ')
          .map((x) => highlight(x))
          .join(''),
    ),
    /4 high/,
  )
  assert.match(
    said(`Better.\n\n### Fixed\n\n- **Long.** ${'word '.repeat(50)}`),
    /^Long: It has \d+ char/,
  )
})

test('the banner has the number and a Bit for each kind of change', () => {
  for (const [, , bit] of areas) {
    const svg = cover('12.30.4', [bit])
    assert.match(svg, /<title id="title">Fledgent 12\.30\.4</)
    assert.doesNotMatch(svg, /\{\w+\}|undefined|NaN/, bit)
    assert.match(svg, /class="scene/)
  }
  assert.notEqual(
    cover('1.1.0', ['done']).match(/#\w+" d="M0 0h1280/)[0],
    cover('1.2.0', ['done']).match(/#\w+" d="M0 0h1280/)[0],
  )
})

test('the notes command uses the root version, completes a draft and is repeatable', (t) => {
  fs.mkdirSync('trial', { recursive: true })
  const cwd = fs.mkdtempSync(path.resolve('trial/notes-'))
  t.after(() => remove(cwd))
  const book = path.join(cwd, 'CHANGELOG.md')
  const call = (...args) => {
    const script = path.resolve('scripts/notes-look.mjs')
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], {
      cwd,
      env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(cwd) },
      encoding: 'utf8',
    })
    return { status, said: stdout + stderr }
  }
  fs.writeFileSync(path.join(cwd, 'package.json'), '{"version":"1.1.0"}')
  fs.writeFileSync(
    book,
    '# What is new\n\n## 1.1.0\n\n### Also new\n\n- **Open tasks.** See your board.\n\n## 1.0.0\n\n- First\n',
  )
  assert.equal(call('next').status, 1)
  const { status, said } = call()
  assert.equal(status, 0, said)
  assert.match(said, /Wrote CHANGELOG.md[\s\S]*The notes are ready/)
  assert.ok(fs.existsSync(path.join(cwd, folder('1.1.0'), 'cover.svg')))
  const begun = fs.readFileSync(book, 'utf8')
  assert.match(begun, /### ✅ Open tasks[\s\S]*highlight-1\.svg[\s\S]*## 1\.0\.0\n\n- First\n$/)
  assert.doesNotMatch(begun, /Name of the best|What is on the picture/)
  // Nothing is written twice.
  assert.doesNotMatch(call().said, /Added|Wrote/)
  assert.equal(fs.readFileSync(book, 'utf8'), begun)
  const html = fs.readFileSync(path.join(cwd, 'trial/release-notes.html'), 'utf8')
  assert.match(html, /src="\.\.\/docs\/assets\/releases\/1\.1\.0\/cover\.svg"/)
})

test('the app shows the icons, also in the notes of older versions', async () => {
  const { outputFiles } = await build({
    entryPoints: ['apps/ui/src/features/update/model.ts'],
    ...{ bundle: true, format: 'esm', write: false },
  })
  const code = Buffer.from(outputFiles[0].contents).toString('base64')
  const { noteLines, pageOf } = await import('data:text/javascript;base64,' + code)
  assert.deepEqual(noteLines('New.\n- 📡 Running\n\n- **Old.** In `a` list'), [
    { icon: undefined, words: 'New.' },
    { icon: '📡', words: 'Running' },
    { icon: '•', words: 'Old. In a list' },
  ])
  assert.equal(pageOf('1.1.0'), 'https://github.com/zrg-team/fledgent/releases/tag/v1.1.0')
})
