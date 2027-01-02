// What GitHub checks for a change. A rule that is too narrow lets a mistake through, and nobody sees it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { execFileSync, spawn } from 'node:child_process'
import path from 'node:path'
import { caches, plan } from '../scripts/checks.mjs'
import { versionChanges } from '../scripts/version.mjs'
import { remove } from './program.mjs'

const linux = ['ubuntu-24.04'],
  all = [...linux, 'windows-latest', 'macos-latest']
const found = (...files) => {
  const { systems, crates } = plan(files)
  return [systems, crates.join(' ')]
}

function folder(t) {
  mkdirSync('trial', { recursive: true })
  const dir = mkdtempSync(path.resolve('trial/checks-'))
  t.after(() => remove(dir))
  return dir
}

test('only the systems and programs that a change can break are checked', () => {
  const page = 'apps/ui/src/app/App.tsx'
  // The landing page, notes and what somebody starts by hand
  for (const file of [
    ...['public/index.html', 'scripts/pages-team.mjs', 'tests/pages.browser.mjs', 'README.md'],
    ...[
      'docs/VISION.md',
      '.tasks/t-001.md',
      '.claude/agents/fledgent.md',
      '.github/workflows/pages.yml',
    ],
  ])
    assert.deepEqual(found(file), [[], ''], file)
  assert.deepEqual(found(), [[], ''])
  // The same on every system
  assert.deepEqual(found(page, 'docs/VISION.md'), [linux, ''])
  for (const file of ['tests/canvas.test.mjs', 'docs/GUIDE.md', 'apps/desktop/src-tauri/src/main.rs'])
    assert.deepEqual(found(file), [linux, ''], file)
  assert.deepEqual(found('packages/i18n/locales/vi/live.ts', 'engines/app/contracts.json'), [
    linux,
    'app',
  ])
  assert.deepEqual(found('packages/i18n/locales/vi/result.ts'), [linux, 'app'])
  // Programs, and those that use them
  assert.deepEqual(found(page, 'engines/live/src/main.rs'), [all, 'live'])
  assert.deepEqual(found('engines/meter/src/lib.rs'), [all, 'live meter'])
  assert.deepEqual(found('engines/files/src/lib.rs'), [all, 'app files wait'])
  assert.deepEqual(found('scripts/source-control.sh'), [linux, ''])
  assert.deepEqual(found('engines/js/src/lib.rs'), [all, 'app find js tools'])
  assert.deepEqual(found('engines/freehand/router.py'), [all, 'app'])
  assert.deepEqual(found('scripts/python.mjs'), [all, ''])
})

test('everything is checked when it is not clear what can break', () => {
  const crates = readdirSync('engines').filter((name) =>
    readdirSync(`engines/${name}`).includes('Cargo.toml'),
  )
  const everything = { systems: all, crates }
  assert.deepEqual(plan(), everything)
  for (const file of [
    '.github/workflows/check.yml',
    '.github/actions/setup/action.yml',
    'scripts/checks.mjs',
  ])
    assert.deepEqual(plan([file]), everything, file)
  assert.deepEqual(found('package-lock.json'), [all, ''])
  assert.deepEqual(found('something/new.txt'), [all, ''])
  // So a release never goes out without the check of everything.
  const release = [...versionChanges('999.0.0').keys()]
  assert.deepEqual(plan(release), everything)
})

test('files of this project that tests read are never left out', () => {
  const names = readdirSync('tests').filter(
    (name) => name.endsWith('.test.mjs') && name !== 'checks.test.mjs',
  )
  const read = names.flatMap((name) =>
    [
      ...readFileSync(`tests/${name}`, 'utf8').matchAll(/readFileSync\('((?:docs|examples)\/[^']+)'/g),
    ].map((m) => m[1]),
  )
  for (const file of read) assert.deepEqual(plan([file]).systems, linux, file)
})

test('libraries are kept until one of them changes, programs until their own code does', (t) => {
  const dir = folder(t)
  const needed = [
    'engines/*/Cargo.*',
    'engines/*/src/main.rs',
    'engines/*/p*',
    '*Cargo.*',
    'package*.json',
  ]
  const files = execFileSync('git', ['ls-files', '-z', 'scripts', '.github', ...needed], {
    encoding: 'utf8',
  })
  for (const file of new Set([...files.split('\0').filter(Boolean), 'scripts/checks.mjs']))
    cpSync(file, path.join(dir, file))
  const keys = (env) => {
    const said = execFileSync(process.execPath, ['scripts/checks.mjs', 'caches', 'x'], {
      ...{ cwd: dir, encoding: 'utf8', env: { ...process.env, ...env } },
    })
    return Object.fromEntries(
      said
        .trim()
        .split('\n')
        .map((line) => [line.split('=')[0], JSON.parse(line.slice(line.indexOf('=') + 1)).key]),
    )
  }
  const first = keys()
  assert.deepEqual(keys(), first)
  writeFileSync(path.join(dir, 'CHANGELOG.md'), '## 999.0.0\n\nNew\n')
  for (const args of [
    ['init', '--quiet'],
    ['add', '.'],
  ])
    execFileSync('git', args, { cwd: dir, stdio: 'ignore' })
  execFileSync(process.execPath, ['scripts/version.mjs', '999.0.0'], { cwd: dir, stdio: 'ignore' })
  const next = keys()
  assert.notEqual(next.programs, first.programs)
  assert.deepEqual({ ...next, programs: 0 }, { ...first, programs: 0 })
  // The check on GitHub runs with settings of its own, so this is one that it does not have.
  const other = keys({ CARGO_PROFILE_RELEASE_DEBUG: '1' })
  assert.notEqual(other.programs, next.programs)
  assert.notEqual(other.libraries, next.libraries)
  // Our own programs are compiled again anyway.
  assert.match(caches('x').libraries.path, /deps\/\*\n!\S+deps\/fledgent\*\n!\S+deps\/libfledgent\*/)
})

test('a change is compared with the last state that passed, not with the last push', async (t) => {
  const base = folder(t)
  const origin = path.join(base, 'origin'),
    dir = path.join(base, 'app')
  const git = (cwd, ...args) =>
    execFileSync('git', ['-c', 'user.name=Trial', '-c', 'user.email=trial@example.org', ...args], {
      ...{ cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    }).trim()
  const put = (...files) => {
    for (const file of files) cpSync(file, path.join(origin, file), { recursive: true })
    git(origin, 'add', '.')
    git(origin, 'commit', '-qm', files[0])
    return git(origin, 'rev-parse', 'HEAD')
  }
  mkdirSync(origin)
  git(origin, 'init', '--quiet', '-b', 'main')
  git(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true')
  const good = put('scripts', '.github', 'engines/live/Cargo.toml', 'engines/scan/Cargo.toml')
  put('engines/live/src/main.rs') // Its check was stopped by the next push.
  put('tests/program.mjs')
  git(base, 'clone', '--quiet', '--depth=1', 'file://' + origin.replaceAll('\\', '/'), 'app')
  let runs
  const server = createServer((_, answer) => {
    if (!runs) answer.statusCode = 500
    answer.end(JSON.stringify({ workflow_runs: runs }))
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  t.after(() => server.close())
  const event = path.join(base, 'event.json')
  writeFileSync(event, JSON.stringify({ repository: { default_branch: 'main' } }))
  const ask = async (name, full = false) => {
    const child = spawn(process.execPath, ['scripts/checks.mjs', 'plan'], {
      cwd: dir,
      env: {
        ...process.env,
        GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`,
        GITHUB_EVENT_NAME: name,
        FULL_CHECK: String(full),
        GITHUB_EVENT_PATH: event,
        GITHUB_REF_NAME: 'main',
        GITHUB_REPOSITORY: 'a/b',
        GITHUB_STEP_SUMMARY: '',
      },
    })
    let said = ''
    child.stdout.on('data', (data) => (said += data))
    await new Promise((done) => child.on('close', done))
    return said
  }
  const everything = `systems=${JSON.stringify(all)}\ncrates=live scan\n`
  // A fork can have a branch with the same name.
  runs = [
    { event: 'pull_request', head_sha: git(origin, 'rev-parse', 'HEAD') },
    { event: 'push', head_sha: good },
  ]
  assert.equal(await ask('push'), `systems=${JSON.stringify(all)}\ncrates=live\n`)
  runs[1].head_sha = git(origin, 'rev-parse', 'HEAD~1')
  assert.equal(await ask('push'), `systems=${JSON.stringify(linux)}\ncrates=\n`)
  assert.equal(await ask('push', true), everything)
  assert.equal(await ask('workflow_dispatch'), everything)
  runs = []
  assert.equal(await ask('push'), everything)
  runs = undefined
  assert.equal(await ask('push'), everything)
})
