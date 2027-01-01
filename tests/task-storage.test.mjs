import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { home } from './home.mjs'

async function project(t, { init = true, nested = false } = {}) {
  const w = await home(t)
  for (const key of Object.keys(w.env)) if (/^GIT_/i.test(key)) delete w.env[key]
  w.env.APPDATA = w.dir('roaming')
  const cwd = w.dir('repo')
  const git = (...args) =>
    execFileSync('git', args, { cwd, env: w.env, windowsHide: true, encoding: 'utf8' }).trim()
  if (init) git('init', '--quiet')
  if (nested) {
    git(
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.org',
      'commit',
      '--allow-empty',
      '-qm',
      'Base',
    )
    git('worktree', 'add', '--quiet', '--detach', '../linked')
  }
  w.start()
  const root = nested ? w.dir('linked/part [1]') : cwd
  const { agents } = await w.ask({ op: 'create', name: 'notes', client: 'claude', root })
  const id = agents[0].id
  const settings = (mode, more) => w.ask({ op: 'filesTaskSettings', id, mode, ...more })
  const read = (area = 'tasks') => w.ask({ op: 'filesWorkspace', id, area })
  const exclude = path.join(cwd, '.git/info/exclude')
  const probe = (where = { id }) => w.ask({ op: 'setupTaskExclusion', ...where })
  return { ...w, git, id, root, read, settings, exclude, probe }
}

test('ignored tasks share the project files and stay excluded until switching back to In project', async (t) => {
  const w = await project(t)
  assert.deepEqual((await w.read('settings')).location, { mode: 'off', suggested: 'ignored' })
  const before = '# Local rules\r\n/notes/'
  w.put('repo/.git/info/exclude', before)
  assert.equal(await w.probe(), 'git')
  assert.equal(await w.probe({ root: w.root }), 'git')
  assert.equal(fs.readFileSync(w.exclude, 'utf8'), before)
  assert(!fs.existsSync(path.join(w.root, '.tasks')))
  await w.settings('ignored')
  const local = await w.read()
  assert.equal(local.path, path.join(w.base, 'repo', '.tasks'))
  const rule = fs.readFileSync(w.exclude, 'utf8')
  assert(rule.startsWith(before))
  const write = { id: w.id, path: local.path, revision: '', area: 'tasks', op: 'filesWriteNote' }
  await w.ask({ ...write, name: 't-018.md', text: 'One task' })
  await w.ask({ ...write, name: 'fledgent-board.md', text: 'Board' })
  const name = 't-018-12345678.png'
  await w.ask({
    op: 'filesAddImage',
    id: w.id,
    path: local.path,
    name,
    data: fs.readFileSync('docs/assets/tasks-board.png', 'base64'),
  })
  const files = ['.tasks/fledgent-board.md', '.tasks/images/' + name, '.tasks/t-018.md']
  assert.deepEqual(w.git('check-ignore', ...files).split(/\r?\n/), files)
  // A manual change to Git should never silently expose a new task.
  fs.writeFileSync(w.exclude, before)
  const save = await w.reply({ ...write, name: 't-019.md', text: 'Keep local' })
  assert.equal(save.message?.code, 'taskGitUnavailable', JSON.stringify(save))
  assert(!fs.existsSync(path.join(local.path, 't-019.md')))
  fs.writeFileSync(w.exclude, rule)
  await w.settings('off')
  assert.equal((await w.read('settings')).location.previous, 'ignored')
  await w.settings('ignored')
  assert.equal(fs.readFileSync(w.exclude, 'utf8'), rule)
  await w.settings('private')
  await w.settings('custom', { folder: w.dir('elsewhere') })
  assert.equal(w.git('ls-files', '--others', '--exclude-standard', '--', '.tasks'), '')
  await w.settings('project')
  assert.equal(fs.readFileSync(w.exclude, 'utf8'), before)
  assert(!fs.existsSync(path.join(w.base, 'repo/.gitignore')))
  assert.deepEqual(
    w.git('ls-files', '--others', '--exclude-standard', '--', '.tasks').split(/\r?\n/),
    files,
  )
  assert.equal((await w.read()).files.find((f) => f.name === 't-018.md').text, 'One task')
})

test('ignored mode refuses tracked files, ineffective rules and folders without Git', async (t) => {
  const w = await project(t, { init: false })
  assert.deepEqual((await w.read('settings')).location, { mode: 'off' })
  const attempt = async (code) => {
    assert.equal(await w.probe(), code === 'taskGitTracked' ? 'tracked' : 'unavailable')
    const reply = await w.reply({ op: 'filesTaskSettings', id: w.id, mode: 'ignored' })
    assert.equal(reply.message?.code, code, JSON.stringify(reply))
    assert.equal((await w.read('settings')).location.mode, 'project')
  }
  await w.settings('project')
  await attempt('taskGitUnavailable')
  w.git('init', '--quiet')
  const rule = w.put('repo/.git/info/exclude', '/notes/\n')
  const ignore = w.put('repo/.gitignore', '!/.tasks/\n')
  assert.equal(await w.probe(), 'unavailable')
  assert(!fs.existsSync(path.join(w.root, '.tasks')))
  w.put('repo/.tasks/t-018.md', 'Already here')
  assert.equal(await w.probe({ root: w.root }), 'unavailable')
  assert.equal(fs.readFileSync(rule, 'utf8'), '/notes/\n')
  await attempt('taskGitUnavailable')
  assert.equal(fs.readFileSync(ignore, 'utf8'), '!/.tasks/\n')
  w.git('add', '--', '.tasks/t-018.md')
  await attempt('taskGitTracked')
  assert.equal(w.git('ls-files', '--', '.tasks'), '.tasks/t-018.md')
  assert.equal(fs.readFileSync(rule, 'utf8'), '/notes/\n')
})

test('ignore only the nested project in a linked worktree and respect existing exclusions', async (t) => {
  const w = await project(t, { nested: true })
  const visible = () =>
    w.git('-C', '../linked', 'ls-files', '--others', '--exclude-standard', '--', '*/.tasks/*')
  w.put('linked/part [1]/.tasks/t-001.md', 'Local')
  w.put('linked/part 1/.tasks/t-001.md', 'Other')
  assert.equal(await w.probe(), 'git')
  assert.match(visible(), /part \[1\]/)
  await w.settings('ignored')
  assert.equal(visible(), 'part 1/.tasks/t-001.md')
  await w.settings('project')
  assert.match(visible(), /part \[1\]/)
  const user = '.tasks/\n'
  fs.writeFileSync(w.exclude, user)
  await w.settings('ignored')
  await w.settings('project')
  assert.equal(fs.readFileSync(w.exclude, 'utf8'), user)
  assert.equal(visible(), '')
})

test('unverified SVN exclusions do not change the folder or enable ignored mode', async (t) => {
  const w = await project(t, { init: false })
  w.dir('repo/.svn')
  const files = () => fs.readdirSync(w.root, { recursive: true })
  const before = files()
  assert.equal(await w.probe(), 'svnRequired')
  const denied = await w.reply({ op: 'filesTaskSettings', id: w.id, mode: 'ignored' })
  assert.equal(denied.message?.code, 'taskExclusionUnavailable')
  assert.equal((await w.read('settings')).location.mode, 'off')
  assert.deepEqual(files(), before)
})

test('a second working copy marker blocks new writes to Git-ignored tasks', async (t) => {
  const w = await project(t)
  await w.settings('ignored')
  const { path: folder } = await w.read()
  const write = { op: 'filesWriteNote', id: w.id, area: 'tasks', path: folder, name: 't-001.md' }
  const revision = await w.ask({ ...write, revision: '', text: 'Original' })
  w.dir('repo/.svn')
  assert.equal(await w.probe(), 'unavailable')
  const denied = await w.reply({ ...write, revision, text: 'Must stay local' })
  assert.equal(denied.message?.code, 'taskExclusionUnavailable')
  assert.equal(fs.readFileSync(path.join(folder, write.name), 'utf8'), 'Original')
})

test('SVN can use an existing ignore property without changing it', async (t) => {
  const w = await project(t, { init: false })
  const options = { cwd: w.root, env: w.env, windowsHide: true, encoding: 'utf8' }
  for (const tool of ['svnadmin', 'svn']) {
    const result = spawnSync(tool, ['--version', '--quiet'], options)
    if (result.error?.code === 'ENOENT') return t.skip(tool + ' is not installed')
    assert.equal(result.status, 0, result.stderr)
  }
  const repository = path.join(w.base, 'svn-repository')
  execFileSync('svnadmin', ['create', repository], options)
  const config = w.dir('svn-config')
  const svn = (...args) =>
    execFileSync('svn', ['--config-dir', config, '--non-interactive', ...args], options)
  svn('checkout', pathToFileURL(repository).href, '.')
  w.dir('repo/.tasks')
  assert.equal(await w.probe(), 'svnRequired')
  svn('propset', 'svn:ignore', 'other\n.tasks', '.')
  const before = svn('propget', 'svn:ignore')
  assert.equal(await w.probe({ root: w.root }), 'svn')
  await w.settings('ignored')
  const { path: folder } = await w.read()
  await w.ask({
    op: 'filesWriteNote',
    id: w.id,
    area: 'tasks',
    path: folder,
    name: 't-018.md',
    revision: '',
    text: 'Local',
  })
  assert.match(svn('status', '--no-ignore'), /^I\s+\.tasks/m)
  await w.settings('project')
  assert.equal(svn('propget', 'svn:ignore'), before)
})
