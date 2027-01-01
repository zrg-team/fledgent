import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { remove } from './program.mjs'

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
  const release = (command, trial, ...args) => {
    const result = spawnSync(
      process.execPath,
      [
        '--import',
        pathToFileURL('tests/publish-github.mjs').href,
        path.resolve('scripts/publish.mjs'),
        command,
        ...args,
      ],
      { cwd, encoding: 'utf8', env: { ...env, TRIAL: trial }, timeout: 30000 },
    )
    assert.ifError(result.error)
    assert.equal(result.status, trial === 'ok' ? 0 : 1, result.stdout + result.stderr)
    return result.stdout + result.stderr
  }
  put('CHANGELOG.md', '## 1.0.0\n\nFirst\n')
  put('other.txt', 'unchanged')
  for (const file of ['package.json', 'apps/desktop/package.json', 'apps/desktop/tauri.conf.json'])
    put(file, '{"version":"1.0.0"}\n')
  put('package-lock.json', '{"version":"1.0.0","packages":{}}\n')
  put('engines/example/Cargo.toml', 'version = "1.0.0"\n')
  put('engines/example/Cargo.lock', 'name = "fledgent-example"\nversion = "1.0.0"\n')
  for (const script of ['scripts/version.mjs', 'scripts/release.mjs']) {
    mkdirSync(path.join(cwd, 'scripts'), { recursive: true })
    copyFileSync(script, path.join(cwd, script))
  }
  git('init', '--quiet', '-b', 'main')
  git('config', 'user.name', 'Trial')
  git('config', 'user.email', 'trial@example.org')
  git('init', '--quiet', '--bare', '-b', 'main', '../origin.git')
  git('remote', 'add', 'origin', '../origin.git')
  git('add', '.')
  git('commit', '-qm', 'First')
  git('push', '--quiet', '-u', 'origin', 'main')
  put('CHANGELOG.md', '## 1.1.0\n\nSecond\n\n## 1.0.0\n\nFirst\n')
  put('package.json', '{"version":"1.1.0"}\n')
  git('add', 'package.json', 'CHANGELOG.md')
  git('commit', '-qm', 'Choose the release version')
  const publish = (trial, ...args) => release('publish', trial, ...args)
  const tryUpdate = () => release('try', 'ok')
  return { git, put, publish, tryUpdate }
}

test('preview and publish only the release notes and versions, then tag the checked commit', (t) => {
  const { git, put, publish } = project(t)
  put('other.txt', 'staged')
  git('add', 'other.txt')
  put('other.txt', 'also unstaged')
  const before = git('status', '--short')
  assert.match(publish('ok', '--look'), /Nothing was changed or pushed/)
  assert.equal(git('status', '--short'), before)
  assert.equal(git('rev-list', '--count', 'HEAD'), '2')
  assert.match(publish('ok'), /Try an update/)
  const commit = git('rev-parse', 'HEAD')
  assert.equal(git('rev-parse', 'origin/main'), commit)
  assert.equal(git('ls-remote', 'origin', 'refs/tags/v1.1.0').split('\t')[0], commit)
  assert.equal(git('status', '--short'), 'MM other.txt')
  assert.equal(git('show', 'HEAD:other.txt'), 'unchanged')
  assert.equal(git('show', ':other.txt'), 'staged')
  assert.match(git('show', 'HEAD:CHANGELOG.md'), /Second/)
  for (const file of [
    'package.json',
    'package-lock.json',
    'apps/desktop/package.json',
    'apps/desktop/tauri.conf.json',
    'engines/example/Cargo.toml',
    'engines/example/Cargo.lock',
  ])
    assert.match(git('show', 'HEAD:' + file), /1\.1\.0/, file)
  assert.match(publish('duplicate'), /exists already/)
})

test('a failed or missing check prevents the tag and the same command can resume', (t) => {
  const { git, publish } = project(t)
  assert.match(publish('fail'), /ended with failure/)
  const commit = git('rev-parse', 'HEAD')
  assert.equal(git('tag'), '')
  assert.match(
    publish('missing'),
    /Try an update was queued on main[\s\S]*Waiting for Try an update/,
  )
  assert.equal(git('ls-remote', '--tags', 'origin'), '')
  publish('ok')
  assert.equal(git('rev-parse', 'v1.1.0'), commit)
})

test('a check that did not start with the push is started', (t) => {
  process.env.QUIET = '1'
  t.after(() => delete process.env.QUIET)
  const { git, publish } = project(t)
  assert.match(publish('ok'), /Try an update was queued on main[\s\S]*Check Fledgent was queued on main/)
  assert.equal(git('rev-parse', 'v1.1.0'), git('rev-parse', 'origin/main'))
})

test('no version changes on bad input or dirty manifests, no tag when main moves', (t) => {
  const { git, put, publish } = project(t)
  const first = git('rev-parse', 'HEAD')
  assert.match(publish('invalid', '--anyway'), /Usage/)
  put('package.json', '{"version":"1.1.0","local":"keep"}\n')
  assert.match(publish('dirty'), /changes to version files/)
  assert.equal(git('rev-parse', 'HEAD'), first)
  put('package.json', '{"version":"1.1.0"}\n')
  assert.match(publish('moved'), /main changed/)
  assert.equal(git('ls-remote', '--tags', 'origin'), '')
})

test('the update-only command watches its trial without pushing or tagging', (t) => {
  const { git, tryUpdate } = project(t)
  const local = git('rev-parse', 'HEAD')
  const remote = git('rev-parse', 'origin/main')
  assert.match(tryUpdate(), /Try an update was queued on main[\s\S]*Try an update/)
  assert.equal(git('rev-parse', 'HEAD'), local)
  assert.equal(git('rev-parse', 'origin/main'), remote)
  assert.equal(git('ls-remote', '--tags', 'origin'), '')
})
