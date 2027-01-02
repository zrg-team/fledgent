import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parse } from 'yaml'
import { isNewer, versionFiles } from '../scripts/version.mjs'
import { remove } from './program.mjs'

const desktop = 'apps/desktop/src-tauri'
const manifests = [
  'package.json',
  'package-lock.json',
  'apps/desktop/package.json',
  'packages/example/package.json',
  `${desktop}/tauri.conf.json`,
  `${desktop}/Cargo.toml`,
  `${desktop}/Cargo.lock`,
  'engines/example/Cargo.toml',
  'engines/example/Cargo.lock',
]

const picture = 'docs/assets/releases/1.1.0/map.webp'
const highlight = `### The map\n\nIt is better.\n\n![A map](${picture})`

/** A clean main at the last published version, with an optional draft for the next one. */
function project(t, draft = true) {
  mkdirSync('trial', { recursive: true })
  const base = mkdtempSync(path.resolve('trial/publish-'))
  t.after(() => remove(base))
  const cwd = path.join(base, 'app')
  const env = {
    ...process.env,
    GIT_ALLOW_PROTOCOL: 'file',
    GIT_CONFIG_GLOBAL: path.join(base, 'config'),
    GIT_CONFIG_NOSYSTEM: '1',
  }
  const put = (file, text) => {
    mkdirSync(path.join(cwd, path.dirname(file)), { recursive: true })
    writeFileSync(path.join(cwd, file), text)
  }
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env }).trim()
  const call = (good, args, more, input = '') => {
    const result = spawnSync(process.execPath, args, {
      ...{ cwd, input, encoding: 'utf8', env: { ...env, ...more }, timeout: 30000 },
    })
    assert.ifError(result.error)
    assert.equal(result.status, good ? 0 : 1, result.stdout + result.stderr)
    return result.stdout + result.stderr
  }
  const github = ['--import', pathToFileURL('tests/publish-github.mjs').href]
  const script = path.resolve('scripts/publish.mjs')
  /** Runs a command that has to work, or one that has to fail. */
  const works = (command, TRIAL, ...args) => call(true, [...github, script, command, ...args], { TRIAL })
  const fails = (command, TRIAL, ...args) =>
    call(false, [...github, script, command, ...args], { TRIAL })
  const sync = () => call(true, ['scripts/version.mjs'])
  const pushed = (ref) => git('ls-remote', 'origin', ref).split('\t')[0]

  put('CHANGELOG.md', '## 1.0.0\n\nFirst\n')
  put('other.txt', 'unchanged')
  put('package.json', '{"version":"1.0.0"}\n')
  put('apps/desktop/package.json', '{"version":"1.0.0"}\n')
  put('packages/example/package.json', '{"version":"1.0.0","dependencies":{"@fledgent/a":"1.0.0"}}\n')
  const packages = { '': { version: '1.0.0' }, 'node_modules/other': { version: '1.0.0' } }
  put('package-lock.json', JSON.stringify({ version: '1.0.0', packages }, null, 2) + '\n')
  put(`${desktop}/tauri.conf.json`, '{"version":"1.0.0"}\n')
  for (const dir of [desktop, 'engines/example']) {
    put(`${dir}/Cargo.toml`, 'version = "1.0.0"\n\n[dependencies]\nother = { version = "1.0.0" }\n')
    const other = 'name = "other"\nversion = "1.0.0"\n'
    put(`${dir}/Cargo.lock`, `name = "fledgent-example"\nversion = "1.0.0"\n\n${other}`)
  }
  mkdirSync(path.join(cwd, 'scripts'), { recursive: true })
  copyFileSync('scripts/version.mjs', path.join(cwd, 'scripts/version.mjs'))
  git('init', '--quiet', '-b', 'main')
  git('config', 'user.name', 'Trial')
  git('config', 'user.email', 'trial@example.org')
  git('init', '--quiet', '--bare', '-b', 'main', '../origin.git')
  git('remote', 'add', 'origin', '../origin.git')
  git('add', '.')
  git('commit', '-qm', 'First')
  git('push', '--quiet', '-u', 'origin', 'main')
  git('tag', 'v1.0.0')
  function push(message) {
    git('add', '.')
    git('commit', '-qm', message)
    git('push', '--quiet', 'origin', 'main')
  }
  if (draft) {
    put('CHANGELOG.md', `## 1.1.0\n\nSecond\n\n${highlight}\n\n## 1.0.0\n\nFirst\n`)
    put(picture, 'picture')
  }
  put('other.txt', 'pushed')
  push('Ordinary changes')
  const prompt = (answer, ...args) =>
    call(true, [...github, script, 'release', ...args], {}, answer + '\n')
  const gate = (LATEST = 'v1.0.0') => {
    const output = path.join(base, 'out')
    writeFileSync(output, '')
    const message = call(true, [...github, path.resolve('scripts/release-check.mjs')], {
      TRIAL: 'gate',
      LATEST,
      GITHUB_OUTPUT: output,
      GITHUB_STEP_SUMMARY: '',
    })
    return message + readFileSync(output, 'utf8')
  }
  const read = (file) => readFileSync(path.join(cwd, file), 'utf8')
  return { git, put, read, works, fails, sync, pushed, prompt, gate, push }
}

test('a build takes the version of package.json into every file that has one', (t) => {
  const { read, sync, git, put } = project(t)
  put('package.json', '{"version":"1.1.0"}\n')
  assert.match(sync(), /version 1\.1\.0 into 8 files/)
  for (const file of manifests) assert.match(read(file), /1\.1\.0/, file)
  // What belongs to others stays.
  assert.equal(JSON.parse(read('package-lock.json')).packages['node_modules/other'].version, '1.0.0')
  assert.match(read('engines/example/Cargo.toml'), /other = \{ version = "1\.0\.0"/)
  assert.match(read('engines/example/Cargo.lock'), /name = "other"\nversion = "1\.0\.0"/)
  assert.equal(JSON.parse(read('packages/example/package.json')).dependencies['@fledgent/a'], '1.1.0')
  assert.equal(sync(), '')
  assert.equal(git('diff', '--name-only').split('\n').length, manifests.length)
  // A new program or package is never forgotten.
  const all = execFileSync('git', ['ls-files', 'apps', 'engines', 'packages'], { encoding: 'utf8' })
  const has =
    /^(apps|packages|engines)\/[^/]+(\/src-tauri)?\/(package\.json|Cargo\.(toml|lock)|tauri\.conf\.json)$/
  const files = all.split('\n').filter((file) => has.test(file))
  assert.deepEqual(
    files.filter((file) => !versionFiles().includes(file)),
    [],
  )
  assert.match(readFileSync('scripts/build.mjs', 'utf8'), /^syncVersions\(\)$/m)
})

test('the interactive shortcut writes the requested version and notes, pushes main and exits without a tag', (t) => {
  const { git, prompt, pushed, gate } = project(t)
  const preview = prompt('minor', '--look')
  assert.match(
    preview,
    /Next version[\s\S]*v1\.1\.0[\s\S]*tauri\.conf\.json[\s\S]*Nothing was changed or pushed/,
  )
  const banner = 'docs/assets/releases/1.1.0/cover.svg'
  assert.ok(preview.split('\n').includes(banner))
  assert.equal(git('status', '--short'), '')
  assert.equal(git('rev-list', '--count', 'HEAD'), '2')
  assert.match(prompt('v1.1.0'), /Pushed v1\.1\.0 to main/)
  assert.equal(git('log', '-1', '--format=%s'), 'Release Fledgent v1.1.0')
  assert.equal(git('rev-list', '--count', 'HEAD'), '3')
  assert.equal(pushed('refs/heads/main'), git('rev-parse', 'HEAD'))
  assert.equal(git('ls-remote', '--tags', 'origin'), '')
  assert.equal(git('tag', '--list', 'v1.1.0'), '')
  for (const file of manifests) assert.match(git('show', 'HEAD:' + file), /1\.1\.0/, file)
  assert.match(git('show', 'HEAD:CHANGELOG.md'), /Second[\s\S]*### 📡 The map/)
  assert.equal(git('show', 'HEAD:' + picture), 'picture')
  assert.match(git('show', 'HEAD:' + banner), /Fledgent 1\.1\.0/)
  assert.equal(git('status', '--short'), '')
  assert.match(gate(), /ready=true\ntag=v1\.1\.0/)
})

test('a manual push qualifies as soon as its last missing picture arrives, regardless of the command', (t) => {
  const { put, push, gate, git } = project(t, false)
  put('package.json', '{"version":"1.1.0"}\n')
  push('New version only')
  assert.match(gate(), /Waiting for notes[\s\S]*ready=false/)
  put('CHANGELOG.md', '## 1.1.0\n\nSecond\n\n' + highlight + '\n\n## 1.0.0\n\nFirst\n')
  push('Changelog only')
  assert.match(gate(), /Missing release banner[\s\S]*ready=false/)
  put('docs/assets/releases/1.1.0/cover.svg', '<svg/>')
  push('Banner')
  assert.match(gate(), /map.webp is not there[\s\S]*ready=false/)
  put(picture, 'picture')
  push('Image only')
  assert.match(gate(), /ready=true\ntag=v1\.1\.0/)
  assert.match(gate(''), /ready=true/)
  for (const tag of ['v1.1.0', 'v1.2.0']) assert.match(gate(tag), /Release skipped[\s\S]*ready=false/)
  assert.equal(git('status', '--short'), '')
  assert.equal(git('tag', '--list', 'v1.1.0'), '')
})

test('the shortcut accepts increments and exact numbers, and stops on cancellation or a non-increase', (t) => {
  const { prompt, fails, git, pushed } = project(t)
  const before = git('rev-parse', 'HEAD')
  assert.match(prompt(''), /Cancelled/)
  for (const input of ['1.0.0', 'v0.9.9', 'oops'])
    assert.match(fails('release', 'local', input), /higher than v1.0.0/)
  assert.match(prompt('major', '--look'), /Release v2.0.0 from main/)
  assert.match(prompt('1.5.0', '--look'), /Release v1.5.0 from main/)
  assert.equal(git('status', '--short'), '')
  assert.equal(pushed('refs/heads/main'), before)
})

test('local edits and unpushed commits stop a release before GitHub or any writes', (t) => {
  const { git, put, fails, pushed, read } = project(t)
  const first = git('rev-parse', 'HEAD')
  const check = () => {
    const before = git('status', '--short')
    assert.match(fails('release', 'no-github'), /Local changes found[\s\S]*push/)
    assert.equal(git('status', '--short'), before)
    assert.equal(git('rev-parse', 'HEAD'), first)
  }
  put('untracked.txt', 'new')
  check()
  git('add', 'untracked.txt')
  check()
  put('untracked.txt', 'changed')
  put('package.json', '{"version":"1.2.0"}\n')
  check()
  assert.equal(git('show', ':untracked.txt'), 'new')
  assert.equal(read('untracked.txt'), 'changed')
  git('add', '.')
  git('commit', '-qm', 'Waiting to push')
  assert.match(fails('release', 'no-github'), /unpushed commits.*git push origin main/)
  assert.equal(pushed('refs/heads/main'), first)
  assert.equal(git('ls-remote', '--tags', 'origin'), '')
})

test('the release command leaves a checkout behind main alone', (t) => {
  const { git, fails, pushed } = project(t)
  const first = git('rev-parse', 'HEAD')
  const next = git('commit-tree', 'HEAD^{tree}', '-p', first, '-m', 'New on origin')
  git('push', '--quiet', 'origin', next + ':refs/heads/main')
  assert.match(fails('release', 'no-github'), /Sync main/)
  assert.equal(git('rev-parse', 'HEAD'), first)
  assert.equal(git('status', '--short'), '')
  assert.equal(pushed('refs/heads/main'), next)
})

test('invalid inputs and incomplete notes stop before the release commit', (t) => {
  const { git, put, works, fails, pushed, push } = project(t, false)
  assert.match(fails('release', 'ok', '--anyway'), /Usage/)
  assert.match(fails('release', 'local', 'minor'), /No product changes/)
  put('CHANGELOG.md', '## 1.1.0\n\nSecond\n\n### The map\n\nIt is better.\n\n## 1.0.0\n\nFirst\n')
  push('Draft')
  assert.match(works('release', 'local', 'minor', '--look'), /highlight-1\.svg/)
  put('CHANGELOG.md', '## 1.1.0\n\nSecond\n\n### The map\n\n## 1.0.0\n\nFirst\n')
  push('Incomplete draft')
  const first = git('rev-parse', 'HEAD')
  assert.match(fails('release', 'local', 'minor'), /The map: Say in two sentences/)
  assert.equal(git('rev-parse', 'HEAD'), first)
  assert.equal(pushed('refs/heads/main'), first)
  assert.equal(git('ls-remote', '--tags', 'origin'), '')
})

test('the update-only command watches its trial without pushing or tagging', (t) => {
  const { git, works, pushed } = project(t)
  const before = git('status', '--short')
  assert.match(works('try', 'try'), /Try an update was queued on main[\s\S]*passed: Try an update/)
  assert.equal(git('status', '--short'), before)
  assert.equal(pushed('refs/heads/main'), git('rev-parse', 'HEAD'))
  assert.equal(git('ls-remote', '--tags', 'origin'), '')
})

test('the release command makes notes and pictures from committed product changes and GitHub checks the result', (t) => {
  const { git, put, works, gate } = project(t, false)
  put('apps/feature.ts', 'board')
  git('add', 'apps/feature.ts')
  git('commit', '-qm', 'feat(tasks): filter tasks by assignee (t-007)')
  put('apps/feature.ts', 'board and links')
  git('commit', '-qm', 'fix: restore links', '--', 'apps/feature.ts')
  git('push', '--quiet', 'origin', 'main')
  const before = git('status', '--short')
  const preview = works('release', 'local', 'minor', '--look')
  assert.match(
    preview,
    /Filter tasks by assignee[\s\S]*highlight-1\.svg[\s\S]*### Fixed[\s\S]*Restore links/,
  )
  assert.doesNotMatch(preview, /feat\(tasks\)|t-007/)
  assert.equal(git('status', '--short'), before)
  works('release', 'local', 'minor')
  assert.match(git('show', 'HEAD:CHANGELOG.md'), /## 1\.1\.0[\s\S]*## 1\.0\.0\n\nFirst/)
  assert.match(git('show', 'HEAD:docs/assets/releases/1.1.0/highlight-1.svg'), /FLEDGENT  1\.1\.0/)
  assert.equal(git('status', '--short'), '')
  assert.match(gate(), /ready=true/)
  assert.match(gate('v1.1.0'), /ready=false/)
})

test('a skipped draft becomes the root version with fresh images and the previous release stays intact', (t) => {
  const { put, git, works, read, push } = project(t, false)
  const old = '## 1.0.0\n\nFirst\n'
  put(
    'CHANGELOG.md',
    '## 1.0.2\n\nNew map.\n\n### Map\n\nView changes.\n\n![Map](docs/assets/releases/1.0.2/old.webp)\n\n' +
      old,
  )
  put('docs/assets/releases/1.0.2/old.webp', 'old image')
  push('Prepare draft')
  works('release', 'local', 'minor')
  const text = git('show', 'HEAD:CHANGELOG.md')
  assert.match(text, /## 1\.1\.0[\s\S]*New map[\s\S]*1\.1\.0\/highlight-1.svg/)
  assert.ok(read('CHANGELOG.md').endsWith(old))
  assert.doesNotMatch(text, /1\.0\.2/)
  assert.equal(read('docs/assets/releases/1.0.2/old.webp'), 'old image')
})

test('every main push is evaluated and only ready commits get update trials, installers and publication', () => {
  assert.ok(isNewer('1.10.0', '1.9.9'))
  const workflow = (name) => parse(readFileSync('.github/workflows/' + name + '.yml', 'utf8'))
  assert.deepEqual(Object.keys(workflow('try-update').on).sort(), ['workflow_call', 'workflow_dispatch'])
  const check = workflow('check')
  assert.ok(check.on.push.branches.includes('!main'))
  const { app, rust } = check.jobs
  assert.equal(rust.needs, 'plan')
  assert.deepEqual(app.needs, ['plan', 'rust'])
  assert.match(app.if, /needs\.rust\.result == 'success'/)
  assert.match(app.if, /needs\.rust\.result == 'skipped' && needs\.plan\.outputs\.crates == ''/)
  const release = workflow('release')
  assert.deepEqual(release.on, { push: { branches: ['main'] } })
  const { version, checks, trial, build, publish } = release.jobs
  assert.match(version.steps.at(-1).run, /node scripts\/release-check.mjs/)
  assert.equal(checks.uses, './.github/workflows/check.yml')
  assert.deepEqual(trial.needs, ['version', 'checks'])
  assert.equal(trial.uses, './.github/workflows/try-update.yml')
  assert.equal(trial.if, "needs.version.outputs.ready == 'true'")
  assert.deepEqual(build.needs, ['checks', 'trial'])
  assert.equal(publish.needs, 'build')
  assert.equal(
    publish.steps.find((step) => step.uses?.startsWith('actions/download-artifact')).with.pattern,
    'release-*',
  )
  assert.match(publish.steps.at(-2).run, /node scripts\/release-check.mjs/)
  assert.equal(publish.steps.at(-1).if, "steps.plan.outputs.ready == 'true'")
  assert.match(
    publish.steps.at(-1).run,
    /git push origin "\$GITHUB_SHA:refs\/tags\/\$TAG"[\s\S]*gh release create[\s\S]*gh release upload[\s\S]*--draft=false --latest/,
  )
})
