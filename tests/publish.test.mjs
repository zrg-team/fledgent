import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { versionFiles } from '../scripts/version.mjs'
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

/** A project in which somebody has just set the next version and written its notes. */
function project(t) {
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
  const call = (good, args, more) => {
    const result = spawnSync(process.execPath, args, {
      ...{ cwd, encoding: 'utf8', env: { ...env, ...more }, timeout: 30000 },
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
  put('CHANGELOG.md', `## 1.1.0\n\nSecond\n\n${highlight}\n\n## 1.0.0\n\nFirst\n`)
  put(picture, 'picture')
  put('package.json', '{"version":"1.1.0"}\n')
  const read = (file) => readFileSync(path.join(cwd, file), 'utf8')
  return { git, put, read, works, fails, sync, pushed }
}

test('a build takes the version of package.json into every file that has one', (t) => {
  const { read, sync, git } = project(t)
  assert.match(sync(), /version 1\.1\.0 into 8 files/)
  for (const file of manifests) assert.match(read(file), /1\.1\.0/, file)
  // What belongs to others stays.
  assert.equal(JSON.parse(read('package-lock.json')).packages['node_modules/other'].version, '1.0.0')
  assert.match(read('engines/example/Cargo.toml'), /other = \{ version = "1\.0\.0"/)
  assert.match(read('engines/example/Cargo.lock'), /name = "other"\nversion = "1\.0\.0"/)
  assert.equal(JSON.parse(read('packages/example/package.json')).dependencies['@fledgent/a'], '1.1.0')
  assert.equal(sync(), '')
  assert.equal(git('diff', '--name-only').split('\n').length, manifests.length + 1)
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

test('one command commits the version and its notes, pushes, waits and tags', (t) => {
  const { git, put, works, fails, pushed } = project(t)
  put('other.txt', 'staged')
  git('add', 'other.txt')
  put('other.txt', 'also unstaged')
  const before = git('status', '--short')
  const preview = works('release', 'ok', '--look')
  assert.match(preview, /not committed:\nMM other\.txt/)
  assert.match(preview, /tauri\.conf\.json[\s\S]*Nothing was changed or pushed/)
  const banner = 'docs/assets/releases/1.1.0/cover.svg'
  for (const file of [picture, banner]) assert.ok(preview.split('\n').includes(file), file)
  assert.equal(git('status', '--short'), before)
  assert.equal(git('rev-list', '--count', 'HEAD'), '1')

  const said = works('release', 'ok')
  assert.match(said, /passed: Try an update, two/)
  assert.match(said, /Online: \S+v1\.1\.0/)
  const commit = git('rev-parse', 'HEAD')
  assert.equal(git('log', '-1', '--format=%s'), 'Release Fledgent 1.1.0')
  assert.equal(git('rev-list', '--count', 'HEAD'), '2')
  for (const ref of ['refs/heads/main', 'refs/tags/v1.1.0']) assert.equal(pushed(ref), commit)
  assert.equal(git('rev-parse', 'v1.1.0'), commit)
  for (const file of manifests) assert.match(git('show', 'HEAD:' + file), /1\.1\.0/, file)
  assert.match(git('show', 'HEAD:CHANGELOG.md'), /Second[\s\S]*### 📡 The map/)
  // The page of the version takes them from there.
  assert.equal(git('show', 'HEAD:' + picture), 'picture')
  assert.match(git('show', 'HEAD:' + banner), /Fledgent 1\.1\.0/)
  // The work of others stays as it was.
  assert.equal(git('status', '--short'), 'MM other.txt')
  assert.equal(git('show', 'HEAD:other.txt'), 'unchanged')
  assert.equal(git('show', ':other.txt'), 'staged')

  // The tag is there, but its build was not online yet when somebody stopped waiting.
  assert.match(works('release', 'ok', '--look'), /on its way, and not online/)
  assert.match(works('release', 'ok'), /on its way[\s\S]*Online/)
  assert.equal(git('rev-parse', 'HEAD'), commit)
  assert.match(fails('release', 'online'), /v1\.1\.0 is online[\s\S]*next version/)
})

test('a check that failed prevents the tag, and the same command tries it again', (t) => {
  const { git, works, fails, pushed } = project(t)
  assert.match(fails('release', 'fail'), /"Check Fledgent" ended with failure/)
  const commit = git('rev-parse', 'HEAD')
  assert.match(fails('release', 'cancelled'), /ended with cancelled[\s\S]*newer push/)
  assert.match(fails('release', 'missing'), /Try an update was queued[\s\S]*Waiting for Try an update/)
  assert.equal(pushed('refs/tags/v1.1.0'), '')
  assert.match(works('release', 'failed-before'), /ended with failure\. Its failed jobs start again/)
  assert.equal(pushed('refs/tags/v1.1.0'), commit)
})

test('no free machine and no network for a moment stop nothing', (t) => {
  const again = project(t).works('release', 'no-machine')
  assert.equal(again.match(/"Check Fledgent" ended with cancelled/g).length, 2)
  assert.doesNotMatch(project(t).works('release', 'offline'), /start again/)
})

test('a check that did not start with the push is started', (t) => {
  process.env.QUIET = '1'
  t.after(() => delete process.env.QUIET)
  const { git, works, pushed } = project(t)
  const said = works('release', 'ok')
  assert.match(said, /Try an update was queued on main[\s\S]*Check Fledgent was queued on main/)
  assert.equal(pushed('refs/tags/v1.1.0'), git('rev-parse', 'HEAD'))
})

test('what was checked goes out, also when somebody goes on working on main', (t) => {
  const { git, works, pushed } = project(t)
  works('release', 'moved')
  assert.equal(git('log', '-1', '--format=%s', 'v1.1.0'), 'Release Fledgent 1.1.0')
  assert.equal(pushed('refs/tags/v1.1.0'), pushed('refs/heads/main'))
  assert.equal(git('log', '-1', '--format=%s'), 'A later change')
})

test('nothing is committed or pushed when something is missing', (t) => {
  const { git, put, fails, pushed } = project(t)
  const first = git('rev-parse', 'HEAD')
  assert.match(fails('release', 'ok', '--anyway'), /Usage/)
  put('package.json', '{"version":"1.1.0","local":"keep"}\n')
  assert.match(fails('release', 'ok'), /more changes than the version[\s\S]*package\.json/)
  put('package.json', '{"version":"1.1.0"}\n')
  put('CHANGELOG.md', '## 1.0.0\n\nFirst\n')
  assert.match(fails('release', 'ok'), /what is new under "## 1\.1\.0"/)
  put('CHANGELOG.md', '## 1.1.0\n\nSecond\n\n### The map\n\nIt is better.\n\n## 1.0.0\n\nFirst\n')
  assert.match(fails('release', 'ok', '--look'), /not ready[\s\S]*The map: It needs a picture/)
  assert.match(fails('release', 'ok'), /The map: It needs a picture/)
  put('package.json', '{"version":"next"}\n')
  assert.match(fails('release', 'ok'), /Set a version/)
  assert.equal(git('rev-parse', 'HEAD'), first)
  assert.equal(pushed('refs/heads/main'), first)
  assert.equal(git('ls-remote', '--tags', 'origin'), '')
})

test('the update-only command watches its trial without pushing or tagging', (t) => {
  const { git, works, pushed } = project(t)
  const before = git('status', '--short')
  assert.match(works('try', 'ok'), /Try an update was queued on main[\s\S]*passed: Try an update/)
  assert.equal(git('status', '--short'), before)
  assert.equal(pushed('refs/heads/main'), git('rev-parse', 'HEAD'))
  assert.equal(git('ls-remote', '--tags', 'origin'), '')
})
