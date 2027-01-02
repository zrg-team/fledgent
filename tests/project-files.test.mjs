// What a project knows is in files that people edit with any program, and the next session has it.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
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
