// Tasks in the folder of a project, and how each source control system leaves them out. These tests
// run the real programs: only they know whether a rule works.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { home } from './home.mjs'

/** In the job that has every program, a missing one is a failure and never a skipped test. */
const all = !!process.env.FLEDGENT_SOURCE_CONTROL
/** What `svn status` and the others print has the signs of this computer. */
const lines = (text) => text.split(/\r?\n/).filter(Boolean)
const plain = (names) => names.map((name) => name.replaceAll('\\', '/').replace(/^\.\/|\/$/g, ''))

/**
 * `start` makes a working copy, `mine` adds a rule of a person, `rules` reads everything that holds
 * rules, and `add` is what people type to add everything. It says what is followed then.
 */
const systems = {
  git: {
    title: 'Git',
    tools: ['git'],
    start: (run) => run('git', 'init', '--quiet'),
    mine: (_, w) => w.put('repo/.git/info/exclude', '# Local rules\r\n/notes/'),
    rules: (_, w) => [fs.readFileSync(w.at('repo/.git/info/exclude'), 'utf8')],
    add(run) {
      run('git', 'add', '--all')
      return run('git', 'ls-files', '-z').split('\0')
    },
  },
  jujutsu: {
    title: 'Jujutsu',
    tools: ['jj'],
    start: (run) => run('jj', 'git', 'init', '--no-colocate', '.'),
    mine: (_, w) => w.put('repo/.gitignore', '/notes/\n'),
    rules: (_, w) => [fs.readFileSync(w.at('repo/.gitignore'), 'utf8')],
    add: (run) => lines(run('jj', '--no-pager', 'file', 'list')),
  },
  mercurial: {
    title: 'Mercurial',
    tools: ['hg'],
    start: (run) => run('hg', 'init'),
    mine: (_, w) => w.put('repo/.hg/hgrc', '[ui]\nusername = Me\n'),
    rules: (run, w) => [
      fs.readFileSync(w.at('repo/.hg/hgrc'), 'utf8'),
      fs.readdirSync(w.at('repo/.hg')).filter((name) => /fledgent|hgrc/.test(name)),
    ],
    add(run) {
      run('hg', 'addremove', '--quiet')
      return lines(run('hg', 'files'))
    },
  },
  svn: {
    title: 'SVN',
    tools: ['svnadmin', 'svn'],
    wide: 'config',
    start(run, w) {
      run('svnadmin', 'create', w.at('svn'))
      run('svn', 'checkout', '--quiet', pathToFileURL(w.at('svn')).href, '.')
    },
    mine: (_, w) => w.put('.subversion/config', '[miscellany]\nglobal-ignores = *.o\n'),
    rules: (_, w) => [fs.readFileSync(w.at('.subversion/config'), 'utf8')],
    add(run) {
      run('svn', 'add', '--force', '--quiet', '.')
      const row = /^[^?I].{7} +\S+ +\S+ +\S+ +(.+)$/
      return lines(run('svn', 'status', '--verbose')).flatMap((line) => row.exec(line)?.[1] ?? [])
    },
  },
  fossil: {
    title: 'Fossil',
    tools: ['fossil'],
    start(run, w) {
      run('fossil', 'init', w.at('one.fossil'))
      run('fossil', 'open', w.at('one.fossil'), '--force')
    },
    mine: (run) => run('fossil', 'settings', 'ignore-glob', '*.o,"my notes/*"'),
    rules: (run) => [run('fossil', 'settings', 'ignore-glob')],
    add(run) {
      run('fossil', 'addremove', '--dotfiles')
      return lines(run('fossil', 'ls'))
    },
  },
  breezy: {
    title: 'Breezy',
    tools: ['brz'],
    wide: 'ignore',
    start: (run) => run('brz', 'init', '--quiet', '.'),
    mine(run, w) {
      run('brz', 'ls', '--ignored')
      fs.appendFileSync(w.at('cfg/breezy/ignore'), 'my notes')
    },
    rules: (_, w) => [fs.readFileSync(w.at('cfg/breezy/ignore'), 'utf8')],
    add(run) {
      run('brz', 'add', '--quiet')
      return run('brz', 'ls', '--versioned', '--recursive', '--null').split('\0')
    },
  },
  perforce: {
    title: 'Perforce',
    tools: ['p4d', 'p4'],
    start(run, w) {
      // Without a port, the program starts a server of its own for each command.
      const port = 'rsh:p4d -r "' + w.dir('p4') + '" -L log -i'
      w.put('repo/.p4config', 'P4PORT=' + port + '\nP4USER=me\nP4CLIENT=here\n')
      w.env.P4CONFIG = '.p4config'
      const form = run('p4', 'client', '-o').replace(/^Root:.*$/m, 'Root: ' + w.at('repo'))
      run('p4', 'client', '-i', { input: form })
    },
    mine: (_, w) => w.put('repo/.p4ignore', 'notes\n.p4config\n'),
    rules: (_, w) => [fs.readFileSync(w.at('repo/.p4ignore'), 'utf8')],
    add(run) {
      run('p4', 'reconcile', '...')
      const row = /^\/\/depot\/(.+)#\d+ - /
      return lines(run('p4', 'opened', '...')).flatMap((line) => row.exec(line)?.[1] ?? [])
    },
  },
  darcs: {
    title: 'darcs',
    tools: ['darcs'],
    start: (run) => run('darcs', 'initialize'),
    mine: (_, w) => fs.appendFileSync(w.at('repo/_darcs/prefs/boring'), '^my notes$'),
    rules: (_, w) => [fs.readFileSync(w.at('repo/_darcs/prefs/boring'), 'utf8')],
    add(run) {
      run('darcs', 'add', '--recursive', '--quiet', '.')
      return lines(run('darcs', 'show', 'files'))
    },
  },
}

/** A project at `repo/<part>` inside of everything in `names`. Nothing of the person is read. */
async function project(t, names, { part = '', before } = {}) {
  const w = await home(t)
  for (const key of Object.keys(w.env))
    if (/^(GIT|JJ|HG|P4|FOSSIL|BRZ|BZR)/i.test(key)) delete w.env[key]
  Object.assign(w.env, { APPDATA: w.dir('roaming'), USER: 'me', EMAIL: 'me@example.org' })
  const at = (...p) => path.join(w.base, ...p)
  const cwd = w.dir('repo')
  const run = (tool, ...args) => {
    const more = typeof args.at(-1) === 'object' ? args.pop() : {}
    // Perforce believes this more than the folder that it runs in.
    const env = { ...w.env, PWD: cwd }
    return execFileSync(tool, args, {
      ...{ cwd, env, windowsHide: true, encoding: 'utf8' },
      stdio: ['pipe', 'pipe', 'pipe'],
      ...more,
    })
  }
  for (const tool of names.flatMap((name) => systems[name].tools)) {
    if (spawnSync(tool, ['version'], { env: w.env, windowsHide: true }).error?.code !== 'ENOENT')
      continue
    assert(!all, tool + ' is not installed, and this job has to have it')
    t.skip(tool + ' is not installed')
    return
  }
  w.put(path.join('repo', part, 'file'), 'text')
  const context = { ...w, at }
  for (const name of names) systems[name].start(run, context)
  before?.(run, context)
  w.start()
  const root = at('repo', part)
  const { agents } = await w.ask({ op: 'create', name: 'notes', client: 'claude', root })
  const id = agents[0].id
  const change = (mode, more) => ({ op: 'filesTaskSettings', id, mode, ...more })
  const settings = (...args) => w.ask(change(...args))
  const read = (area = 'tasks') => w.ask({ op: 'filesWorkspace', id, area })
  const probe = (where = { id }) => w.ask({ op: 'setupTaskExclusion', ...where })
  const states = async () => Object.fromEntries((await probe()).map((x) => [x.name, x.state]))
  const denied = async (...args) => (await w.reply(change(...args))).message?.code
  const note = async (name, text, revision = '') => ({
    ...{ op: 'filesWriteNote', id, area: 'tasks', path: (await read()).path },
    ...{ name, revision, text },
  })
  return { ...context, run, root, id, settings, read, probe, states, denied, note }
}
/** Every file below, so a test sees when something was left behind. */
const tree = (dir) => fs.readdirSync(dir, { recursive: true }).toSorted()
const image = fs.readFileSync('docs/assets/tasks-board.png', 'base64')

for (const [name, system] of Object.entries(systems)) {
  test(system.title + ' leaves the tasks of one project out until they are shared', async (t) => {
    const part = 'part [1]'
    const w = await project(t, [name], { part })
    if (!w) return
    const { run } = w
    // The parts are followed already, as in most projects.
    w.put('repo/part 1/file', 'text')
    system.mine(run, w)
    const mine = system.rules(run, w)
    assert(plain(system.add(run)).includes('part [1]/file'))
    // Looking changes nothing.
    const before = tree(w.root)
    const [seen] = await w.probe()
    assert.deepEqual([seen.title, seen.state], [system.title, system.wide ? 'computer' : 'ready'])
    assert.deepEqual(await w.probe({ root: w.root }), [seen])
    assert.deepEqual([tree(w.root), system.rules(run, w)], [before, mine])
    if (system.wide) {
      assert.equal(path.basename(seen.file), system.wide)
      assert.equal(await w.denied('ignored'), 'controlAsk')
      assert.equal(await w.denied('ignored', { agreed: ['git'] }), 'controlAsk')
      assert.deepEqual([tree(w.root), system.rules(run, w)], [before, mine])
    }
    await w.settings('ignored', system.wide && { agreed: [name] })
    assert.deepEqual(await w.states(), { [name]: 'ignored' })
    await w.ask(await w.note('t-018.md', 'One task'))
    await w.ask(await w.note('fledgent-board.md', 'Board'))
    const { path: folder } = await w.read()
    const picture = { op: 'filesAddImage', id: w.id, path: folder, name: 't-018-12345678.png' }
    await w.ask({ ...picture, data: image })
    w.put('repo/part [1]/.tasks of others', 'text')
    w.put('repo/part 1/.tasks/t-001.md', 'Of another project')
    const followed = plain(system.add(run))
    assert.deepEqual(
      followed.filter((file) => file.startsWith('part [1]/.tasks')),
      ['part [1]/.tasks of others'],
    )
    // A rule for the user counts for all projects, and the question before it says so.
    assert.equal(followed.includes('part 1/.tasks/t-001.md'), !system.wide)
    assert.deepEqual(await w.states(), { [name]: 'ignored' })
    await w.settings('project')
    assert.deepEqual(system.rules(run, w), mine)
    const shared = plain(system.add(run)).filter((file) => file.startsWith('part [1]/.tasks/'))
    assert(shared.includes('part [1]/.tasks/t-018.md') && shared.length >= 3, shared.join())
    assert(!shared.some((file) => file.includes('ignore')), shared.join())
    assert.equal((await w.read()).files.find((f) => f.name === 't-018.md').text, 'One task')
    // Now they are followed, and no rule can change that.
    assert.deepEqual(await w.states(), { [name]: 'followed' })
    const before2 = tree(w.root)
    assert.equal(await w.denied('ignored', { agreed: [name] }), 'controlFollowed')
    assert.deepEqual([tree(w.root), system.rules(run, w)], [before2, mine])
  })
}

for (const [inner, outer] of [
  ['git', 'mercurial'],
  ['git', 'svn'],
  ['jujutsu', 'fossil'],
  ['mercurial', 'breezy'],
]) {
  const title = systems[inner].title + ' inside ' + systems[outer].title
  test(title + ' needs the rule in both, or gets none', async (t) => {
    const w = await project(t, [outer, inner])
    if (!w) return
    const pair = [systems[inner], systems[outer]]
    const agreed = [inner, outer].filter((name) => systems[name].wide)
    for (const system of pair) system.mine(w.run, w)
    const rules = () => pair.map((system) => system.rules(w.run, w))
    const mine = rules()
    if (agreed.length) {
      assert.equal(await w.denied('ignored'), 'controlAsk')
      assert.deepEqual(rules(), mine)
      assert(!fs.existsSync(w.at('repo/.tasks')), 'the first system got no rule either')
    }
    await w.settings('ignored', { agreed })
    await w.ask(await w.note('t-018.md', 'One task'))
    assert.deepEqual(await w.states(), { [inner]: 'ignored', [outer]: 'ignored' })
    for (const system of pair) {
      const followed = plain(system.add(w.run))
      assert(followed.includes('file'), system.title)
      assert(!followed.some((file) => file.startsWith('.tasks')), system.title + followed.join())
    }
    await w.settings('project')
    assert.deepEqual(rules(), mine)
    for (const system of pair) assert(plain(system.add(w.run)).includes('.tasks/t-018.md'), system.title)
  })
}

for (const [name, system] of Object.entries(systems)) {
  test(system.title + ' leaves the files of a project out beside its tasks', async (t) => {
    const w = await project(t, [name], { part: 'part [1]' })
    if (!w) return
    const { run } = w
    system.mine(run, w)
    const mine = system.rules(run, w)
    // Most systems say nothing about a folder that they do not follow themselves.
    system.add(run)
    const agreed = system.wide && { agreed: [name] }
    const ask = (act, more) => ({ op: 'written', id: w.id, act, ...more })
    let n = 0
    const followed = (folder) => {
      // darcs calls it an error when there is nothing to add.
      w.put(`repo/part [1]/new-${n++}`, 'text')
      return plain(system.add(run)).filter((file) => file.startsWith('part [1]/' + folder + '/'))
    }
    const plan = await w.ask(ask('plan', { to: 'ignored' }))
    assert.deepEqual(
      plan.controls.map((x) => [x.title, x.state]),
      [[system.title, system.wide ? 'computer' : 'ready']],
    )
    if (system.wide) {
      const no = await w.reply(ask('move', { to: 'ignored' }))
      assert.equal(no.message?.code, 'controlAsk')
      assert(!fs.existsSync(path.join(w.root, '.fledgent')))
    }
    assert.deepEqual((await w.ask(ask('move', { to: 'ignored', ...agreed }))).differences, [])
    assert(fs.existsSync(path.join(w.root, '.fledgent/project.json')))
    await w.settings('ignored', agreed)
    await w.ask(await w.note('t-018.md', 'One task'))
    assert.deepEqual([followed('.fledgent'), followed('.tasks')], [[], []])
    // Sharing one of them leaves the other one where it was.
    assert.equal((await w.ask(ask('move', { to: 'project' }))).files, 'project')
    assert.deepEqual(
      [followed('.fledgent'), followed('.tasks')],
      [['part [1]/.fledgent/project.json'], []],
    )
    await w.settings('project')
    assert.deepEqual(followed('.tasks'), ['part [1]/.tasks/t-018.md'])
    assert.deepEqual(system.rules(run, w), mine)
    assert(!fs.existsSync(path.join(w.root, '.fledgent/.gitignore')))
  })
}

test('a rule of a person is enough, and stays when the tasks are shared', async (t) => {
  const w = await project(t, ['git'])
  assert.deepEqual((await w.read('settings')).location, { mode: 'off', suggested: 'ignored' })
  w.put('repo/.git/info/exclude', '.tasks/\n')
  assert.deepEqual(await w.states(), { git: 'ignored' })
  await w.settings('ignored')
  await w.ask(await w.note('t-018.md', 'One task'))
  assert(!fs.existsSync(w.at('repo/.tasks/.gitignore')))
  // Without any rule, a new task would be followed. So nothing is written.
  w.put('repo/.git/info/exclude', '')
  const denied = await w.reply(await w.note('t-019.md', 'Keep local'))
  assert.equal(denied.message?.code, 'controlRefused', JSON.stringify(denied))
  assert(!fs.existsSync(w.at('repo/.tasks/t-019.md')))
  w.put('repo/.git/info/exclude', '.tasks/\n')
  await w.settings('project')
  assert.equal(fs.readFileSync(w.at('repo/.git/info/exclude'), 'utf8'), '.tasks/\n')
})

test('the choice stays protected until somebody shares the tasks', async (t) => {
  const w = await project(t, ['git'])
  const rule = w.at('repo/.tasks/.gitignore')
  await w.settings('ignored')
  await w.ask(await w.note('t-018.md', 'One task'))
  const text = fs.readFileSync(rule, 'utf8')
  await w.settings('off')
  assert.equal((await w.read('settings')).location.previous, 'ignored')
  await w.settings('ignored')
  assert.equal(fs.readFileSync(rule, 'utf8'), text)
  await w.settings('private')
  await w.settings('custom', { folder: w.dir('elsewhere') })
  assert.equal(fs.readFileSync(rule, 'utf8'), text)
  await w.settings('project')
  assert(!fs.existsSync(rule))
  // Without a task in it, nothing has to be protected, and nothing stays behind.
  fs.rmSync(w.at('repo/.tasks'), { recursive: true })
  await w.settings('ignored')
  await w.settings('private')
  assert(!fs.existsSync(w.at('repo/.tasks')))
})

test('a rule of an earlier version still counts, and goes when the tasks are shared', async (t) => {
  const w = await project(t, ['git'])
  await w.settings('ignored')
  const file = path.join(w.env.FLEDGENT_HOME, 'task-settings')
  const [name] = fs.readdirSync(file)
  // As version 0.21 left it.
  const { createHash } = await import('node:crypto')
  const key = createHash('sha256').update(w.root).digest('hex').slice(0, 16)
  const mine = '# Local rules\r\n/notes/'
  const old = mine + '\n# Fledgent tasks ' + key + '\n/.tasks/\n# End Fledgent tasks\n'
  w.put('repo/.git/info/exclude', old)
  fs.rmSync(w.at('repo/.tasks/.gitignore'))
  fs.writeFileSync(path.join(file, name), '{"mode":"ignored","managed":true}')
  assert.deepEqual(await w.states(), { git: 'ignored' })
  await w.ask(await w.note('t-018.md', 'One task'))
  assert.deepEqual(tree(w.at('repo/.tasks')), ['t-018.md'], 'the old rule is enough')
  await w.settings('project')
  assert.equal(fs.readFileSync(w.at('repo/.git/info/exclude'), 'utf8'), mine)
})

test('a linked folder of Git has its own choice', async (t) => {
  const w = await project(t, ['git'], {
    before(run) {
      run('git', 'add', '--all')
      const user = ['-c', 'user.name=Me', '-c', 'user.email=me@example.org']
      run('git', ...user, 'commit', '--quiet', '--message=Base')
      run('git', 'worktree', 'add', '--quiet', '--detach', '../linked')
    },
  })
  const other = { op: 'create', name: 'linked', client: 'claude', root: w.at('linked') }
  const { agents } = await w.ask(other)
  const linked = agents.find((x) => x.name === 'linked').id
  const change = (id, mode) => w.ask({ op: 'filesTaskSettings', id, mode })
  const visible = (dir) => {
    w.put(dir + '/.tasks/t-001.md', 'Local')
    return w.run('git', '-C', w.at(dir), 'status', '--porcelain', '--untracked-files=all')
  }
  await change(linked, 'ignored')
  assert.deepEqual([visible('linked'), /t-001/.test(visible('repo'))], ['', true])
  await change(w.id, 'ignored')
  await change(linked, 'project')
  assert.deepEqual([/t-001/.test(visible('linked')), visible('repo')], [true, ''])
})

test('two SVN projects share one rule, and the last one takes it away', async (t) => {
  const w = await project(t, ['svn'])
  if (!w) return
  w.run('svn', 'checkout', '--quiet', pathToFileURL(w.at('svn')).href, w.dir('second'))
  systems.svn.mine(w.run, w)
  const rules = () => systems.svn.rules(w.run, w)[0]
  const mine = rules()
  const other = { op: 'create', name: 'second', client: 'claude', root: w.at('second') }
  const { agents } = await w.ask(other)
  const second = agents.find((x) => x.name === 'second').id
  const change = (id, mode, more) => w.ask({ op: 'filesTaskSettings', id, mode, ...more })
  await change(w.id, 'ignored', { agreed: ['svn'] })
  // The rule is there, so nobody has to be asked again.
  await change(second, 'ignored')
  assert.equal(rules(), '[miscellany]\nglobal-ignores = *.o .tasks\n')
  await change(w.id, 'project')
  assert.match(rules(), /\.tasks/, 'the second project still needs it')
  await change(second, 'project')
  assert.equal(rules(), mine)
})

test('a list that the team shares in Fossil wins, so nothing is promised', async (t) => {
  const w = await project(t, ['git', 'fossil'])
  if (!w) return
  w.put('repo/.fossil-settings/ignore-glob', '*.o\n')
  assert.deepEqual(await w.states(), { git: 'ready', fossil: 'refused' })
  assert.equal(await w.denied('ignored'), 'controlRefused')
  assert(!fs.existsSync(w.at('repo/.tasks')), 'Git got no rule either')
  assert.equal((await w.read('settings')).location.mode, 'off')
  // The team can add the folder itself.
  w.put('repo/.fossil-settings/ignore-glob', '*.o\n.tasks/*\n')
  w.put('repo/.tasks/t-001.md', 'Here already')
  assert.equal((await w.states()).fossil, 'ignored')
})

test('Mercurial folders that share one history have their own choice', async (t) => {
  const w = await project(t, ['mercurial'])
  if (!w) return
  const share = ['--config', 'extensions.share=', 'share', '--quiet']
  w.run('hg', 'addremove', '--quiet')
  w.run('hg', 'commit', '--message=Base', '--user=Me')
  w.run('hg', ...share, w.at('repo'), w.at('shared'))
  await w.settings('ignored')
  const { status, stderr } = spawnSync('hg', ['status', '--all'], {
    ...{ cwd: w.at('shared'), env: w.env, encoding: 'utf8', windowsHide: true },
  })
  assert.deepEqual([status, stderr], [0, ''], 'the other folder gets no warning about a missing file')
  w.put('shared/.tasks/t-001.md', 'Shared')
  assert.match(w.run('hg', '--cwd', w.at('shared'), 'status'), /t-001/)
})

test('without source control there is nothing to leave out', async (t) => {
  const w = await project(t, [])
  assert.deepEqual((await w.read('settings')).location, { mode: 'off' })
  assert.deepEqual(await w.probe(), [])
  await w.settings('project')
  assert.equal(await w.denied('ignored'), 'controlNone')
  assert.equal((await w.read('settings')).location.mode, 'project')
})

test('a second system around the project blocks new tasks until it has its rule', async (t) => {
  const w = await project(t, ['git'])
  await w.settings('ignored')
  const write = await w.note('t-001.md', 'Original')
  const revision = await w.ask(write)
  // Its folder alone is enough: nobody can say what that system does.
  w.dir('repo/.sl')
  assert.deepEqual(await w.states(), { git: 'ignored', sapling: 'refused' })
  const denied = await w.reply({ ...write, revision, text: 'Must stay local' })
  assert.equal(denied.message?.code, 'controlRefused')
  assert.equal(fs.readFileSync(w.at('repo/.tasks/t-001.md'), 'utf8'), 'Original')
})
