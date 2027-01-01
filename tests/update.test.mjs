// New versions of the app: what a release says, what the page does with it, and an installer that
// meets programs which are still running.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { build } from 'esbuild'
import { notesOf } from '../scripts/notes.mjs'
import { answerOf, downloadsOf, partsOf } from '../scripts/release.mjs'
import { remove } from './program.mjs'

const window = 'apps/desktop/src-tauri'
const config = JSON.parse(fs.readFileSync(`${window}/tauri.conf.json`, 'utf8'))

test('a release names an installer for each system, and the version that is new', () => {
  const systems = [
    ['win32', 'x64', 'windows-x86_64-nsis'],
    ['darwin', 'arm64', 'darwin-aarch64-app'],
    ['darwin', 'x64', 'darwin-x86_64-app'],
    ['linux', 'x64', 'linux-x86_64-deb'],
  ]
  const found = systems.map(([platform, arch, target]) => {
    const parts = partsOf({ platform, arch, version: '1.2.3' })
    assert.equal(parts.target, target)
    return { target, file: path.basename(parts.update.to ?? parts.update.from), signature: 'signed' }
  })
  // Both Macs are in one release.
  assert.equal(new Set(found.map((x) => x.file)).size, systems.length)
  const answer = answerOf('1.2.3', 'What is new', found)
  assert.equal(answer.version, '1.2.3')
  for (const { url, signature } of Object.values(answer.platforms)) {
    assert.match(
      url,
      /^https:\/\/github\.com\/zrg-team\/fledgent\/releases\/download\/v1\.2\.3\/Fledgent_/,
    )
    assert.equal(signature, 'signed')
  }
})

test('the page of a release says which file is for whom', () => {
  const systems = [
    ['win32', 'x64', 'Windows'],
    ['darwin', 'arm64', 'Mac with an Apple chip'],
    ['darwin', 'x64', 'Mac with an Intel chip'],
    ['linux', 'x64', 'Ubuntu'],
  ]
  const all = systems.map(([platform, arch]) => partsOf({ platform, arch, version: '1.2.3' }))
  const files = all.flatMap(({ update, more }) => [update.to ?? update.from, ...more])
  const text = downloadsOf('1.2.3', [...files.map((x) => path.basename(x)), 'latest.json'])
  const links = [...text.matchAll(/\[([^\]]+)\]\(([^)]+\/releases\/download\/v1\.2\.3\/[^)]+)\)/g)]
  // The one for somebody new, and not what the updates of a Mac take.
  const names = ['x64-setup.exe', 'aarch64.dmg', 'x64.dmg', 'amd64.deb']
  assert.equal(links.length, systems.length)
  links.forEach(([, who, file], i) => {
    assert.ok(who.startsWith(systems[i][2]), who)
    assert.ok(file.endsWith('_' + names[i]), file)
  })
})

test('the notes of a version end where the next one begins', () => {
  const text = '# What is new\n\n## 1.1.0\r\n\r\n- Second\r\n\r\n## 1.0.0\n\n- First\n'
  assert.equal(notesOf('1.1.0', text), '- Second')
  assert.equal(notesOf('1.0.0', text), '- First')
  assert.equal(notesOf('1.0', text), undefined)
  // People see it before they update, so no version goes out without it.
  assert.ok(notesOf(config.version), `CHANGELOG.md says what is new in ${config.version}`)
})

test('an installed app takes only what we have signed', () => {
  const { endpoints, pubkey, ...more } = config.plugins.updater
  assert.deepEqual(endpoints, [
    'https://github.com/zrg-team/fledgent/releases/latest/download/latest.json',
  ])
  assert.match(Buffer.from(pubkey, 'base64').toString(), /minisign public key/)
  // Otherwise an old version could be offered as a new one. Nothing else may loosen the check.
  assert.deepEqual(more, { requireSignedVersion: true })
})

/** The store of the page, with a window that only pretends. */
async function page(window, saved = {}) {
  globalThis.__window = window
  globalThis.document = { cookie: '' }
  globalThis.localStorage = {
    getItem: (key) => saved[key] ?? null,
    setItem: (key, x) => (saved[key] = x),
  }
  const stub = {
    name: 'window',
    setup(b) {
      b.onResolve({ filter: /services\/api$/ }, () => ({ path: 'api', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
        contents: 'export const updates = globalThis.__window',
      }))
    },
  }
  const { outputFiles } = await build({
    entryPoints: ['apps/ui/src/features/update/store.ts'],
    ...{ bundle: true, format: 'esm', platform: 'node', write: false, plugins: [stub] },
    external: ['react'],
    banner: { js: `// ${Math.random()}` },
  })
  const code = outputFiles[0].text.replace(/from "react"/g, `from "${import.meta.resolve('react')}"`)
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
}
/** Finds a new version, unless `failed`. */
function pretend({ stage = 'idle', able = true, failed = null } = {}) {
  const asked = []
  let now = {
    able,
    current: '1.0.0',
    stage,
    version: null,
    notes: null,
    done: 0,
    total: null,
    failed: null,
  }
  const step = (name, next) => async () => {
    asked.push(name)
    return (now = { ...now, version: '1.1.0', failed: null, ...next })
  }
  return {
    asked,
    able: true,
    state: async () => now,
    look: step('look', failed ? { version: null, failed } : { stage: 'found' }),
    load: step('load', { stage: 'ready' }),
    place: step('place', { stage: 'placing' }),
  }
}

test('opening the app looks once, and a download waits for a click', async () => {
  const window = pretend()
  const { lookOnOpen, updating } = await page(window)
  await lookOnOpen()
  await lookOnOpen()
  assert.deepEqual(window.asked, ['look'])
  await updating.load()
  assert.deepEqual(window.asked, ['look', 'load'])
  // It is here already.
  await updating.load()
  await updating.place()
  assert.deepEqual(window.asked, ['look', 'load', 'place'])
})

test('with the switch on, only the last step waits for a click', async () => {
  const saved = {},
    first = pretend()
  const { updating } = await page(first, saved)
  updating.setAutomatic(true)
  assert.deepEqual(first.asked, [], 'there was nothing to download yet')
  const next = pretend()
  const again = await page(next, saved)
  await again.lookOnOpen()
  assert.deepEqual(next.asked, ['look', 'load'])
})

test('a copy from the source code, and one that has its download, ask nobody', async () => {
  for (const options of [{ able: false }, { stage: 'ready' }]) {
    const window = pretend(options)
    const { lookOnOpen } = await page(window, { 'fledgent-update-auto': 'yes' })
    await lookOnOpen()
    assert.deepEqual(window.asked, [])
  }
})

test('without a connection nothing is new, and nobody says that it is the newest', async () => {
  const window = pretend({ failed: { at: 'looking', why: 'no connection' } })
  const { lookOnOpen, updating } = await page(window, { 'fledgent-update-auto': 'yes' })
  await lookOnOpen()
  assert.deepEqual(window.asked, ['look'])
  assert.equal(updating.lookedAt(), undefined)
})

const makensis = path.join(process.env.LOCALAPPDATA ?? '', 'tauri/NSIS/makensis.exe')
const cannot =
  process.platform !== 'win32'
    ? 'Windows only'
    : !fs.existsSync(makensis) && 'needs one desktop build first'
test('an update replaces programs that are running, and they go on', { skip: cannot }, async (t) => {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(tmpdir(), 'fl-update-test-')))
  t.after(() => remove(base))
  const put = (file, body) => {
    const to = path.join(base, file)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.writeFileSync(to, body)
    return to
  }
  const program = fs.readFileSync('dist/fledgent-wait.exe')
  const files = ['runtime/one.exe', 'runtime/deep/two.exe', 'runtime/deep/text.txt']
  for (const file of files) {
    put('app/' + file, file.endsWith('.exe') ? program : 'old')
    put('new/' + file, file.endsWith('.exe') ? Buffer.concat([program, Buffer.from('new')]) : 'new')
  }
  put('app/runtime/gone.txt', 'only the old version has it')
  const script = put(
    'test.nsi',
    [
      'Unicode true',
      'RequestExecutionLevel user',
      `OutFile "${base}\\setup.exe"`,
      `InstallDir "${base}\\app"`,
      `!include "${path.resolve(window, 'installer.nsh')}"`,
      'Section',
      '!insertmacro NSIS_HOOK_PREINSTALL',
      'SetOutPath $INSTDIR',
      'CreateDirectory "$INSTDIR\\runtime\\deep"',
      ...files
        .map((f) => f.replaceAll('/', '\\'))
        .map((f) => `File /a "/oname=${f}" "${base}\\new\\${f}"`),
      'WriteUninstaller "$INSTDIR\\uninstall.exe"',
      'SectionEnd',
      'Section Uninstall',
      '!insertmacro NSIS_HOOK_PREUNINSTALL',
      'SectionEnd',
    ].join('\r\n'),
  )
  const made = spawnSync(makensis, ['-V2', script], { encoding: 'utf8' })
  assert.equal(made.status, 0, made.stdout + made.stderr)

  // It waits until somebody tells it what to do.
  const running = files
    .slice(0, 2)
    .map((file) =>
      spawn(path.join(base, 'app', file), ['rest'], { cwd: path.join(base, 'app/runtime') }),
    )
  t.after(() => running.forEach((x) => x.kill()))
  await Promise.all(running.map((x) => once(x, 'spawn')))
  // A second update finds the programs of the first one, which still run.
  for (const round of [1, 2]) {
    assert.equal(spawnSync(path.join(base, 'setup.exe'), ['/S']).status, 0)
    for (const file of files) {
      const [now, wanted] = ['app/', 'new/'].map((dir) => fs.readFileSync(path.join(base, dir + file)))
      assert.ok(now.equals(wanted), `${file} is the new one after update ${round}`)
    }
    assert.ok(
      running.every((x) => x.exitCode === null),
      'what was running still runs',
    )
    const names = fs.readdirSync(path.join(base, 'app/runtime'), { recursive: true })
    assert.equal(names.filter((name) => name.endsWith('.old')).length, 2, names.join())
    assert.ok(!names.includes('gone.txt'))
  }
  running.forEach((x) => x.kill())
  await Promise.all(running.map((x) => once(x, 'exit')))
  const old = () =>
    fs
      .readdirSync(path.join(base, 'app/runtime'), { recursive: true })
      .filter((name) => name.endsWith('.old'))
  assert.equal(old().length, 2)
  // It has an icon beside the clock, and so has another copy of the app.
  const icons = [put('app/runtime/fledgent-tray.exe', fs.readFileSync('dist/fledgent-tray.exe'))]
  icons.push(put('other/fledgent-tray.exe', fs.readFileSync(icons[0])))
  const [own, other] = icons.map((file, i) => {
    const home = path.dirname(put(`home${i}/empty`, ''))
    const icon = spawn(file, [], { stdio: ['pipe', 'pipe', 'ignore'] })
    icon.stdin.write(JSON.stringify({ app: file, file: path.join(home, 'tray.json') }) + '\n')
    t.after(() => icon.kill())
    return { icon, env: { ...process.env, FLEDGENT_HOME: home } }
  })
  await Promise.all([own, other].map(({ icon }) => once(icon.stdout, 'data')))
  // The uninstaller removes them, and so does the next update. The last words keep it from starting a
  // copy of itself, so that it is done when it comes back.
  const uninstall = [path.join(base, 'app/uninstall.exe'), ['/S', '_?=' + path.join(base, 'app')]]
  const how = { windowsVerbatimArguments: true, env: own.env }
  assert.equal(spawnSync(...uninstall, how).status, 0)
  if (own.icon.exitCode === null) await once(own.icon, 'exit')
  assert.equal(other.icon.exitCode, null, 'the icon of another copy stays')
  other.icon.kill()
  await once(other.icon, 'exit')
  assert.deepEqual(old(), [], 'the uninstaller leaves nothing behind')
  fs.writeFileSync(path.join(base, 'app/runtime/deep/two.exe.1.old'), 'old')
  assert.equal(spawnSync(path.join(base, 'setup.exe'), ['/S']).status, 0)
  assert.deepEqual(old(), [], 'the next update leaves nothing behind')
})

test('the window that opens from a .dmg shows the steps, and is as sharp as the screen', async () => {
  const { layout, size } = await import('../scripts/mac-window.mjs')
  const picture = fs.readFileSync('apps/desktop/mac/window.png')
  const [width, height] = [16, 20].map((at) => picture.readUInt32BE(at))
  assert.deepEqual([width, height], [size.width * 2, size.height * 2])
  // Without it the Finder shows two points for one, and only a quarter of the picture.
  const dense = picture.indexOf('pHYs')
  assert.ok(dense > 0)
  assert.equal(picture.readUInt32BE(dense + 4), 5669)
  for (const name of ['Fledgent.app', 'Applications', 'Open Settings'])
    assert.match(layout('Fledgent'), new RegExp(`set position of item "${name}" to`))
  // The names of the buttons are those of the system, so the guide and the picture must agree.
  const [drawn, guide] = ['apps/desktop/mac/window.html', 'docs/GUIDE.md'].map((x) =>
    fs.readFileSync(x, 'utf8'),
  )
  for (const word of ['Done', 'Move to Trash', 'Open Anyway'])
    assert.ok(drawn.includes(`>${word}<`) && guide.includes(`**${word}**`), word)
})
