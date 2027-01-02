// What a project knows is in files that people edit with any program, and the next session has it.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { home, until } from './home.mjs'
import { program } from './program.mjs'

/** Says everything that it was started with. */
const codex = `const fs=require('fs')
if(process.argv.includes('mcp')){console.log('[]');process.exit(0)}
const text=process.stdin.isTTY?'':fs.readFileSync(0,'utf8')
console.log(JSON.stringify({args:process.argv.slice(2),text}))`

/** A project in a home of its own, with the command line in its folder. */
async function project(t) {
  const w = await home(t, { codex })
  const id = w.init('shop', 'codex')
  const cwd = path.join(w.base, 'shop')
  const files = (...p) => path.join(w.env.FLEDGENT_HOME, 'projects', id, 'files', ...p)
  const run = (...args) => {
    const r = spawnSync(program, args, { cwd, env: w.env, encoding: 'utf8', input: '' })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  }
  const write = (name, text) => {
    fs.mkdirSync(path.dirname(files(name)), { recursive: true })
    fs.writeFileSync(files(name), text)
  }
  const show = () => JSON.parse(run('files'))
  const now = async () => (await w.ask({ op: 'list' })).agents.find((a) => a.id === id)
  const change = async (op, more) => {
    const { version } = await now()
    return w.ask({ op, id, version, ...more })
  }
  return { ...w, id, cwd, files, run, write, show, now, change }
}
const read = (file) => fs.readFileSync(file, 'utf8')
/** Runs Git with a name of its own, because a computer that only checks has none. */
const tryGit = (cwd, ...args) => {
  const own = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false']
  return spawnSync('git', [...own, ...args], { cwd, encoding: 'utf8' })
}
const git = (cwd, ...args) => {
  const r = tryGit(cwd, ...args)
  assert.equal(r.status, 0, r.stderr)
  return r.stdout
}
/** Every file below a folder, with its text. */
const all = (dir) =>
  Object.fromEntries(
    fs
      .readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => path.join(e.parentPath, e.name))
      .map((file) => [path.relative(dir, file).replaceAll('\\', '/'), read(file)]),
  )

test('what somebody edits is in the next session', async (t) => {
  const w = await project(t)
  const session = () => w.run('run', '--client', 'codex', '--task', 'Say hello')
  assert.doesNotMatch(session(), /Answer in Vietnamese/)
  w.write('instructions.md', 'Answer in Vietnamese.\n')
  w.write('rules.md', '# Ours\n\n- Never edit `dist` by hand\n')
  w.write(
    'skills/release/SKILL.md',
    '---\nname: release\ndescription: Makes a release\n---\nRun the tests.\n',
  )
  const said = session()
  assert.match(said, /Answer in Vietnamese\./)
  assert.match(said, /Never edit `dist` by hand/)
  assert.match(said, /release/)
  assert.match(w.run('skill', 'release'), /Run the tests\./)
  assert.deepEqual(w.show().differences, [])
  assert.equal(
    read(w.files('rules.md')),
    '# Ours\n\n- Never edit `dist` by hand\n',
    'it stays as it was',
  )
})

test('the page hears of an edit, and can take it back', async (t) => {
  const w = await project(t)
  w.start()
  await w.change('instructions', { text: 'Use tabs.' })
  w.write('instructions.md', 'Use spaces.\n')
  const open = async () => {
    const { agents } = await w.ask({ op: 'list', open: w.id })
    return agents[0].policy.instructions === 'Use spaces.'
  }
  await until(open, 'the edit on the page', 15000)
  assert.equal((await w.now()).events[0].kind, 'files')
  await w.change('rollback')
  assert.equal(read(w.files('instructions.md')), 'Use tabs.\n')
})

test('a text that both have changed is asked about once', async (t) => {
  const w = await project(t)
  w.start()
  await w.change('instructions', { text: 'Answer briefly.' })
  w.write('instructions.md', 'Answer at length.\n')
  await w.change('instructions', { text: 'Answer in ten lines.' })
  const shown = await w.ask({ op: 'written', id: w.id })
  assert.deepEqual(shown.differences, [{ file: 'instructions.md', line: 0, why: 'both' }])
  assert.equal(shown.both[0].parts[0].theirs, 'Answer at length.')
  assert.equal(shown.both[0].parts[0].ours, 'Answer in ten lines.')
  const text = read(w.files('instructions.md'))
  assert(text.includes('at length') && text.includes('ten lines'), 'nothing is lost meanwhile')
  const next = await w.ask({ op: 'written', id: w.id, act: 'decide', keep: 'file' })
  assert.deepEqual(next.differences, [])
  assert.equal(read(w.files('instructions.md')), 'Answer at length.\n')
  assert.equal((await w.now()).policy.instructions, 'Answer at length.')
})

test('a broken file never stops a session', async (t) => {
  const w = await project(t)
  w.write('rules.md', '- Always use tabs\n')
  w.run('files')
  w.write('project.json', '{\n  "name": "shop",\n}')
  w.write('rules.md', '<<<<<<< HEAD\n- Always use spaces\n')
  const { differences } = w.show()
  assert.deepEqual(
    differences.map((d) => [d.file, d.line, d.why]),
    [
      ['project.json', 3, 'json'],
      ['rules.md', 1, 'marks'],
    ],
  )
  const said = w.run('run', '--client', 'codex', '--task', 'Say hello')
  assert.match(said, /Always use tabs/)
  assert.doesNotMatch(said, /Always use spaces/)
  assert.deepEqual(JSON.parse(w.run('files', 'restore')).differences, [])
  assert.equal(read(w.files('rules.md')), '- Always use tabs\n')
})

test('the list of all projects looks at no file', async (t) => {
  const w = await project(t)
  w.start()
  await w.ask({ op: 'written', id: w.id })
  w.write('rules.md', '- Always use tabs\n')
  await sleep(5000)
  assert.deepEqual((await w.now()).policy.rules, [])
})

test('every file says the same as the database, whatever happens to it', async (t) => {
  const w = await project(t)
  w.start()
  const other = w.start()
  // Two windows and a person change the same file again and again.
  for (let i = 0; i < 8; i++) {
    const [{ version }] = (await other.ask({ op: 'list' })).agents
    fs.appendFileSync(w.files('rules.md'), `- Rule number ${i} by hand\n`)
    await other.reply({ op: 'instructions', id: w.id, version, text: `Round ${i}` })
  }
  const { differences } = w.show()
  assert.deepEqual(differences, [])
  const rules = (await w.now()).policy.rules.map((rule) => rule.text)
  assert.equal(rules.length, 8)
  assert.deepEqual(
    read(w.files('rules.md')).trim().split('\n'),
    rules.map((text) => '- ' + text),
  )
  const db = new DatabaseSync(path.join(w.env.FLEDGENT_HOME, 'agents.db'), { readOnly: true })
  const waits = db.prepare('SELECT count(*) AS n FROM project_files WHERE pending IS NOT NULL').get()
  db.close()
  assert.equal(waits.n, 0)
})

test('a second computer has the same after a checkout', async (t) => {
  const w = await project(t)
  git(w.cwd, 'init', '-q')
  w.write('instructions.md', 'Answer in Vietnamese.\n')
  w.write('rules.md', '- Never edit `dist` by hand\n')
  w.write(
    'skills/release/SKILL.md',
    '---\nname: release\ndescription: Makes a release\n---\n\nRun the tests.\n',
  )
  assert.equal(JSON.parse(w.run('files', 'use', 'project')).files, 'project')
  git(w.cwd, 'add', '-A')
  git(w.cwd, 'commit', '-qm', 'Share it')
  const files = all(path.join(w.cwd, '.fledgent'))
  assert.deepEqual(Object.keys(files).sort(), [
    'instructions.md',
    'project.json',
    'rules.md',
    'skills/release/SKILL.md',
  ])
  // Nothing in them is about this computer.
  const text = Object.values(files).join('\n')
  for (const own of [w.id, w.base, w.base.replaceAll('\\', '/'), JSON.stringify(w.base).slice(1, -1)])
    assert(!text.includes(own), own)

  const other = await home(t, { codex })
  git(other.base, 'clone', '-q', w.cwd, 'copy')
  const cwd = path.join(other.base, 'copy')
  const run = (...args) => {
    const r = spawnSync(program, args, { cwd, env: other.env, encoding: 'utf8', input: '' })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  }
  run('init', '--name', 'copy', '--client', 'codex', '--files', 'project')
  const a = JSON.parse(run('show'))
  assert.equal(a.name, 'shop')
  assert.equal(a.policy.instructions, 'Answer in Vietnamese.')
  assert.deepEqual(
    a.policy.rules.map((rule) => rule.text),
    ['Never edit `dist` by hand'],
  )
  assert.match(run('skill', 'release'), /Run the tests\./)
  assert.match(run('run', '--client', 'codex', '--task', 'Say hello'), /Answer in Vietnamese\./)
  assert.equal(git(cwd, 'status', '--porcelain'), '', 'nobody has touched anything')
  // A change there comes here with the next update.
  fs.appendFileSync(path.join(cwd, '.fledgent/rules.md'), '- Write tests first\n')
  git(cwd, 'commit', '-qam', 'One more')
  git(w.cwd, 'pull', '-q', cwd)
  assert.match(w.run('run', '--client', 'codex', '--task', 'Say hello'), /Write tests first/)
  assert.equal(git(w.cwd, 'status', '--porcelain'), '')
})

test('without its database, a project has its files again when somebody adds it', async (t) => {
  const w = await home(t, { codex })
  const cwd = w.dir('shop')
  const run = (...args) => spawnSync(program, args, { cwd, env: w.env, encoding: 'utf8', input: '' })
  const add = (place) => run('init', '--name', 'shop', '--client', 'codex', '--files', place)
  const lose = () => {
    for (const end of ['', '-wal', '-shm'])
      fs.rmSync(path.join(w.env.FLEDGENT_HOME, 'agents.db' + end), { force: true })
    assert.notEqual(run('show').status, 0, 'nobody knows it any more')
  }
  assert.equal(add('managed').status, 0)
  const { id } = JSON.parse(run('show').stdout)
  const own = path.join(w.env.FLEDGENT_HOME, 'projects', id, 'files')
  fs.writeFileSync(path.join(own, 'instructions.md'), 'Answer in Vietnamese.\n')
  fs.writeFileSync(path.join(own, 'rules.md'), '- Never edit `dist` by hand\n')
  run('files')
  lose()
  // It can not go into the project with a key in it. Then everything is as it was before.
  const key = 'sk-ant-' + 'aB3dE5gH7jK9mN1pQ2sT'.repeat(2)
  fs.appendFileSync(path.join(own, 'rules.md'), `- Use ${key}\n`)
  const no = add('project')
  assert.notEqual(no.status, 0)
  assert.match(no.stderr, /rules\.md/)
  assert.match(fs.readFileSync(path.join(own, 'rules.md'), 'utf8'), /sk-ant/)
  assert.equal(fs.existsSync(path.join(cwd, '.fledgent')), false)
  fs.writeFileSync(path.join(own, 'rules.md'), '- Never edit `dist` by hand\n')
  for (const place of ['managed', 'project', 'project']) {
    assert.equal(add(place).status, 0)
    const a = JSON.parse(run('show').stdout)
    assert.equal(a.id, id)
    assert.equal(a.policy.instructions, 'Answer in Vietnamese.')
    assert.deepEqual(
      a.policy.rules.map((rule) => rule.text),
      ['Never edit `dist` by hand'],
    )
    assert.doesNotMatch(run('files').stdout, /differences": \[\s*\{/)
    lose()
  }
})

test('a second computer opens the same type of project and knows what was approved', async (t) => {
  const w = await project(t)
  w.start()
  git(w.cwd, 'init', '-q')
  const files = {
    'art/cover.svg': '<svg>one</svg>',
    'art/cover-v2.svg': '<svg>two</svg>',
    'story.md': 'a\nb\n',
  }
  for (const [name, text] of Object.entries(files)) w.put('shop/' + name, text)
  await w.change('setMode', { mode: 'images' })
  const approve = async (w, id, kind, n) => {
    const { items } = await w.ask({ op: 'workLook', id, kind })
    const { file, stamp } = items[0].versions[n]
    return w.ask({ op: 'workApprove', id, kind, item: items[0].key, file, stamp, on: true })
  }
  await approve(w, w.id, 'picture', 1)
  await approve(w, w.id, 'text', 0)
  w.run('files', 'use', 'project')
  git(w.cwd, 'add', '-A')
  git(w.cwd, 'commit', '-qm', 'Share it')

  const other = await home(t, { codex })
  git(other.base, 'clone', '-q', w.cwd, 'copy')
  const cwd = path.join(other.base, 'copy')
  // Source control there writes the same text with other ends of the lines, and every file is newer.
  fs.writeFileSync(path.join(cwd, 'story.md'), 'a\r\nb\r\n')
  const init = ['init', '--name', 'copy', '--client', 'codex', '--files', 'project']
  assert.equal(spawnSync(program, init, { cwd, env: other.env, input: '' }).status, 0)
  other.start()
  const there = async (open) => (await other.ask({ op: 'list', open })).agents[0]
  const { id, mode } = await there()
  assert.equal(mode, 'images')
  const look = async (kind) => (await other.ask({ op: 'workLook', id, kind })).items[0].approved
  assert.deepEqual(await look('picture'), { file: 'art/cover-v2.svg', same: true })
  assert.deepEqual(await look('text'), { file: 'story.md', same: true })
  fs.writeFileSync(path.join(cwd, 'art/cover-v2.svg'), '<svg>new</svg>')
  assert.deepEqual(await look('picture'), { file: 'art/cover-v2.svg', same: false })

  // Somebody changes both in an editor, and the page that has the project open gets it by itself.
  const about = path.join(cwd, '.fledgent/project.json')
  const now = JSON.parse(read(about))
  const approved = now.approved.filter((x) => x.file !== 'story.md')
  fs.writeFileSync(about, JSON.stringify({ ...now, mode: 'writing', approved }, null, 2))
  await until(async () => (await there(id)).mode === 'writing', 'the other type', 15000)
  assert.equal(await look('text'), undefined)
  assert.equal((await look('picture')).file, 'art/cover-v2.svg')
  // Two people have approved different versions, and both lines are there after a merge.
  const sha256 = createHash('sha256').update(files['art/cover.svg']).digest('hex')
  approved.push({ file: 'art/cover.svg', sha256 })
  fs.writeFileSync(about, JSON.stringify({ ...now, mode: 'images', approved }, null, 2))
  await until(async () => (await there(id)).mode === 'images', 'both versions', 15000)
  assert.equal((await look('picture')).file, 'art/cover-v2.svg')
})

test('a conflict of Git keeps what both branches have', async (t) => {
  const w = await project(t)
  w.start()
  git(w.cwd, 'init', '-q', '-b', 'main')
  for (const name of ['a.svg', 'a-v2.svg', 'b.svg', 'm.svg'])
    w.put('shop/art/' + name, `<svg>${name}</svg>`)
  w.run('files', 'use', 'project')
  const rules = path.join(w.cwd, '.fledgent/rules.md'),
    about = path.join(w.cwd, '.fledgent/project.json')
  const open = async () => (await w.ask({ op: 'list', open: w.id })).agents.find((a) => a.id === w.id)
  const approve = async (item, n = 0) => {
    const { items } = await w.ask({ op: 'workLook', id: w.id, kind: 'picture' })
    const { file, stamp } = items.find((x) => x.key === item).versions[n]
    await w.ask({ op: 'workApprove', id: w.id, kind: 'picture', item, file, stamp, on: true })
  }
  // The app has seen what this branch has, as nearly always. So that is not what both began with.
  const edit = async (text, count) => {
    fs.writeFileSync(rules, text)
    await until(async () => (await open()).policy.rules.length === count, 'the edit', 20000)
  }
  const commit = (name) => git(w.cwd, 'add', '-A') + git(w.cwd, 'commit', '-qm', name)
  await edit('- First rule\n', 1)
  await approve('art/b.svg')
  commit('Both begin here')
  git(w.cwd, 'branch', 'mine')
  await edit('- First rule\n- Theirs\n', 2)
  await approve('art/a.svg')
  commit('Theirs')
  git(w.cwd, 'checkout', '-q', 'mine')
  const back = async (a) => a.policy.rules.length === 1 && a.approved.length === 1
  await until(async () => back(await open()), 'the other branch', 20000)
  await edit('- First rule\n- Mine\n', 2)
  await approve('art/a.svg', 1)
  await approve('art/m.svg')
  commit('Mine')
  const said = tryGit(w.cwd, 'merge', 'main').stdout
  assert.match(said, /CONFLICT.*rules\.md/)
  assert.match(said, /CONFLICT.*project\.json/)
  const joined = async () => (await open()) && !/<<<|>>>/.test(read(rules) + read(about))
  await until(joined, 'one text again', 30000)
  for (const rule of ['First rule', 'Mine', 'Theirs'])
    assert.match(read(rules), new RegExp(`^- ${rule}$`, 'm'))
  const files = JSON.parse(read(about)).approved.map((x) => x.file)
  assert.deepEqual(files.sort(), ['art/a-v2.svg', 'art/a.svg', 'art/b.svg', 'art/m.svg'])
  // Of two versions of one picture the later one counts.
  const { items } = await w.ask({ op: 'workLook', id: w.id, kind: 'picture' })
  assert.deepEqual(items.find((x) => x.key === 'art/a.svg').approved, {
    file: 'art/a-v2.svg',
    same: true,
  })
  assert.deepEqual(w.show().differences, [])
})

test('a place that is chosen for a new project, or nothing is added', async (t) => {
  const w = await home(t, { codex })
  const cwd = w.dir('new')
  const run = (...args) => spawnSync(program, args, { cwd, env: w.env, encoding: 'utf8', input: '' })
  const no = run('init', '--name', 'new', '--client', 'codex', '--files', 'ignored')
  assert.notEqual(no.status, 0)
  assert.match(no.stderr, /not in source control/)
  assert.notEqual(run('show').status, 0, 'there is no project')
  git(cwd, 'init', '-q')
  assert.equal(run('init', '--name', 'new', '--client', 'codex', '--files', 'ignored').status, 0)
  assert(fs.existsSync(path.join(cwd, '.fledgent/project.json')))
  assert.equal(git(cwd, 'status', '--porcelain', '.fledgent'), '')
  assert.notEqual(run('init', '--name', 'x', '--files', 'nowhere').status, 0)
  // Without the choice, as an older page asks, nothing comes into the folder.
  const other = w.dir('plain')
  spawnSync(program, ['init', '--name', 'plain', '--client', 'codex'], { cwd: other, env: w.env })
  assert.deepEqual(fs.readdirSync(other), [])
})

test('the page sees what a move would do, and a key stops it', async (t) => {
  const w = await project(t)
  w.start()
  git(w.cwd, 'init', '-q')
  const key = 'sk-ant-' + 'aB3dE5gH7jK9mN1pQ2sT'.repeat(2)
  await w.change('instructions', { text: 'Use ' + key })
  const ask = (act, more) => ({ op: 'written', id: w.id, act, ...more })
  const plan = await w.ask(ask('plan', { to: 'project' }))
  assert.deepEqual(plan.files, ['instructions.md', 'project.json'])
  assert.equal(plan.keys[0].line, 1)
  assert(!JSON.stringify(plan).includes(key))
  assert.deepEqual(
    plan.controls.map((x) => x.name),
    ['git'],
  )
  const no = await w.reply(ask('move', { to: 'project' }))
  assert.equal(no.message.code, 'filesKey')
  assert(!fs.existsSync(path.join(w.cwd, '.fledgent')))
  const done = await w.ask(ask('move', { to: 'ignored' }))
  assert.equal(done.files, 'ignored')
  assert.equal(done.folder, path.join(w.cwd, '.fledgent'))
  assert(!fs.existsSync(w.files()))
  const said = await w.ask(ask('move', { to: 'project', noKeys: [plan.keys[0].id] }))
  assert.equal(said.files, 'project')
  assert.match(git(w.cwd, 'status', '--porcelain', '.fledgent'), /\.fledgent/)
})

test('what the page needs before the files get a place, and after it', async (t) => {
  const w = await project(t)
  w.start()
  git(w.cwd, 'init', '-q')
  const before = await w.ask({ op: 'setupFiles', root: w.cwd })
  assert.deepEqual(
    before.controls.map((x) => [x.title, x.state]),
    [['Git', 'ready']],
  )
  assert.equal(before.brings, undefined)
  const at = async () => (await w.now()).files
  assert.equal((await at()).place, 'managed')

  await w.change('instructions', { text: 'Build first.' })
  await w.change('install', { client: 'codex' })
  const profile = path.join(w.cwd, '.agents/skills/shop/SKILL.md')
  const state = async () => (await w.now()).profiles.codex
  assert.deepEqual([(await state()).state, (await state()).how], ['ready', 'app'])
  assert.ok(!fs.existsSync(profile), 'nobody else would use it')
  // With the files, its profile goes where others see it.
  await w.ask({ op: 'written', id: w.id, act: 'move', to: 'project' })
  assert.match(read(profile), /Build first\./)
  assert.equal((await state()).how, 'shared')
  for (const own of [w.id, w.base, w.base.replaceAll('\\', '\\\\')])
    assert.ok(!read(profile).includes(own))
  await w.change('instructions', { text: 'Test first.' })
  assert.match(read(profile), /Test first\./)
  w.put('shop/.fledgent/rules.md', '- Prices are in cents\n')
  const shown = await w.ask({ op: 'written', id: w.id })
  assert.match(read(profile), /- Prices are in cents/)
  assert.deepEqual(
    shown.edits.map((e) => [e.file, e.less, e.more]),
    [['rules.md', [], ['- Prices are in cents']]],
  )
  assert.ok((await at()).mark)
  const undone = await w.ask({ op: 'written', id: w.id, act: 'undo', files: ['rules.md'] })
  assert.equal(undone.edits, undefined)
  assert.equal(read(path.join(w.cwd, '.fledgent/rules.md')).trim(), '')
  assert.doesNotMatch(read(profile), /cents/)

  // A key keeps its file waiting, and the page says which line has it.
  await w.change('instructions', { text: 'Hi.\nThe password is Sommer2026!' })
  const held = await w.ask({ op: 'written', id: w.id })
  assert.deepEqual([held.keys[0].file, held.keys[0].line], ['instructions.md', 2])
  assert.equal((await at()).check, 1)
  assert.doesNotMatch(read(profile), /Sommer2026/)
  await w.ask({ op: 'written', id: w.id, act: 'allow', noKeys: [held.keys[0].id] })
  assert.match(read(profile), /Sommer2026/)
  assert.equal((await at()).check, 0)

  // Somebody else gets the folder, and sees what comes with it before it counts.
  const { brings } = await w.ask({ op: 'setupFiles', id: w.id })
  assert.deepEqual([brings.rules, brings.skills], [0, 0])
  assert.ok(brings.files.some((x) => x.file === 'instructions.md' && /password/.test(x.text)))
  await w.ask({ op: 'written', id: w.id, act: 'move', to: 'ignored' })
  assert.ok(!fs.existsSync(path.join(w.cwd, '.agents')))
  assert.equal((await state()).how, 'app')
})

test('tasks start with the same place, until somebody chooses another one', async (t) => {
  const w = await project(t)
  w.start()
  git(w.cwd, 'init', '-q')
  const read = async () => (await w.ask({ op: 'filesWorkspace', id: w.id, area: 'settings' })).location
  w.run('files', 'use', 'project')
  assert.deepEqual(await read(), { mode: 'off' })
  w.run('files', 'use', 'ignored')
  assert.deepEqual(await read(), { mode: 'off', suggested: 'ignored' })
  await w.ask({ op: 'filesTaskSettings', id: w.id, mode: 'project' })
  assert.deepEqual(await read(), { mode: 'project' })
  // Each has its own rule, and one goes without the other.
  await w.ask({ op: 'filesTaskSettings', id: w.id, mode: 'ignored' })
  w.run('files', 'use', 'project')
  fs.mkdirSync(path.join(w.cwd, '.tasks'), { recursive: true })
  fs.writeFileSync(path.join(w.cwd, '.tasks/t-001.md'), '# One\n')
  const status = git(w.cwd, 'status', '--porcelain')
  assert(status.includes('.fledgent') && !status.includes('.tasks'), status)
})

test('others get what was learned when somebody shares it', async (t) => {
  const w = await project(t)
  git(w.cwd, 'init', '-q')
  w.write('rules.md', '- Never edit `dist` by hand\n')
  w.run('files')
  // Learning takes several sessions, so the mark of it is set by hand.
  const db = new DatabaseSync(path.join(w.env.FLEDGENT_HOME, 'agents.db'))
  const body = JSON.parse(db.prepare('SELECT body FROM agents').get().body)
  body.policy.rules[0].auto = true
  db.prepare('UPDATE agents SET body=?').run(JSON.stringify(body))
  db.close()
  const shown = JSON.parse(w.run('files', 'use', 'project'))
  assert.deepEqual(shown.learned, [{ file: 'rules.md', text: 'Never edit `dist` by hand' }])
  const file = path.join(w.cwd, '.fledgent/rules.md')
  assert(!fs.existsSync(file) || !read(file).includes('dist'))
  assert.match(w.run('run', '--client', 'codex', '--task', 'Say hello'), /Never edit .dist. by hand/)
  assert.equal(JSON.parse(w.run('files', 'share')).learned, undefined)
  assert.equal(read(file), '- Never edit `dist` by hand\n')
})

// The same project in each place, in turns.
const timed = process.env.FLEDGENT_TIME_FILES === '1'
test('time a save and the list in each place', { skip: !timed && 'only to measure' }, async (t) => {
  const middle = (all) => all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)]
  const runs = {}
  for (const to of ['managed', 'ignored', 'project']) {
    const w = await project(t)
    w.start()
    git(w.cwd, 'init', '-q')
    for (let n = 1; n < 12; n++) w.init('more-' + n, 'codex')
    w.write('rules.md', Array.from({ length: 40 }, (_, n) => `- Rule ${n} about the build\n`).join(''))
    for (let n = 0; n < 12; n++)
      w.write(
        `skills/skill-${n}/SKILL.md`,
        `---\nname: skill-${n}\ndescription: Helps with ${n}\n---\n\n${'Do this step. '.repeat(150)}\n`,
      )
    w.run('files', 'use', to)
    let n = 0
    let seen = (await w.ask({ op: 'list', open: w.id })).mark
    runs[to] = {
      async save() {
        const { version } = await w.now()
        const start = performance.now()
        await w.ask({ op: 'instructions', id: w.id, version, text: 'Use tabs. ' + n++ })
        return performance.now() - start
      },
      async list() {
        const start = performance.now()
        const said = await w.ask({ op: 'list', open: w.id, seen })
        const time = performance.now() - start
        seen = said.mark
        return time
      },
      async command() {
        const start = performance.now()
        w.run('files')
        return performance.now() - start
      },
    }
  }
  for (const what of ['save', 'list', 'command']) {
    const all = Object.fromEntries(Object.keys(runs).map((to) => [to, []]))
    for (let round = 0; round < 10; round++)
      for (const to of Object.keys(runs)) {
        const times = []
        for (let i = 0; i < (what === 'command' ? 3 : 15); i++) times.push(await runs[to][what]())
        all[to].push(middle(times))
      }
    for (const [to, times] of Object.entries(all))
      console.log('files-ms', what, to, middle(times).toFixed(2), 'up to', Math.max(...times).toFixed(2))
  }
})
