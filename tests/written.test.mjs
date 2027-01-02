// Instructions, rules and skills are files that the app writes for each project, and nothing is lost
// there. What people change in them is in `project-files.test.mjs`.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { home } from './home.mjs'
import { program } from './program.mjs'

const skill = (i, size = 200) => ({
  ...{ name: 'skill-' + i, description: 'Helps with ' + i, body: 'Step one.\n' + 'x'.repeat(size) },
  ...{ source_trajectories: [], origin: 'resource' },
})
/** A project with a policy as a long use leaves it, and a window on it. */
async function open(t, { executable = program, count = 1, skills = 3, size } = {}) {
  const w = await home(t)
  const [first] = Array.from({ length: count }, (_, i) => w.init('project-' + i))
  const db = new DatabaseSync(path.join(w.env.FLEDGENT_HOME, 'agents.db'))
  for (const { id, body } of db.prepare('SELECT id, body FROM agents').all()) {
    const agent = JSON.parse(body)
    agent.policy.instructions = 'Use tabs.\n\n# Style\nNo `any`.'
    agent.policy.skills = Array.from({ length: skills }, (_, i) => skill(i, size))
    db.prepare('UPDATE agents SET body = ? WHERE id = ?').run(JSON.stringify(agent), id)
  }
  db.close()
  w.start(executable)
  const files = (...p) => path.join(w.env.FLEDGENT_HOME, 'projects', first, 'files', ...p)
  const project = async () => (await w.ask({ op: 'list' })).agents.find((a) => a.id === first)
  const say = async (text) => {
    const { id, version } = await project()
    return w.ask({ op: 'instructions', id, version, text })
  }
  const look = (act) => w.ask({ op: 'written', id: first, ...(act && { act }) })
  return { ...w, id: first, files, project, say, look }
}
/** Nobody has to wait for the files, so a test waits until they are there. */
async function until(check) {
  for (let i = 0; i < 200; i++) {
    const found = check()
    if (found) return found
    await new Promise((done) => setTimeout(done, 50))
  }
  assert.fail('this never happened: ' + check)
}
const tree = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })

test('every project gets its files, and none of them is in the folder of the project', async (t) => {
  const w = await open(t)
  await until(() => fs.existsSync(w.files('skills/skill-2/SKILL.md')))
  assert.equal(fs.readFileSync(w.files('instructions.md'), 'utf8'), 'Use tabs.\n\n# Style\nNo `any`.\n')
  await w.say('Use spaces.')
  assert.equal(fs.readFileSync(w.files('instructions.md'), 'utf8'), 'Use spaces.\n')
  assert.deepEqual((await w.look()).differences, [])
  assert.deepEqual(tree(path.join(w.base, 'project-0')), [], 'the repository got nothing')
})

test('a broken file gets the last good text again, and what it had is put aside', async (t) => {
  const w = await open(t)
  const file = w.files('project.json')
  await until(() => fs.existsSync(file))
  await w.look()
  fs.writeFileSync(file, '{\n  "name": "Anything goes."\n}\n')
  const { differences } = await w.look()
  assert.deepEqual(differences, [{ file: 'project.json', line: 2, why: 'value' }])
  assert.equal((await w.project()).name, 'project-0')
  await w.look('restore')
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).name, 'project-0')
  const kept = tree(path.join(w.env.FLEDGENT_HOME, 'projects')).filter((f) =>
    f.parentPath.includes('kept'),
  )
  const texts = kept
    .filter((f) => f.isFile())
    .map((f) => fs.readFileSync(path.join(f.parentPath, f.name), 'utf8'))
  assert(
    texts.some((text) => text.includes('Anything goes.')),
    'what somebody wrote is still there',
  )
  assert.deepEqual((await w.look()).differences, [])
})

test('without the folder everything is as before, and it comes back by itself', async (t) => {
  const w = await open(t)
  await until(() => fs.existsSync(w.files('instructions.md')))
  const before = (await w.project()).policy
  fs.rmSync(path.join(w.env.FLEDGENT_HOME, 'projects'), { recursive: true })
  assert.deepEqual((await w.project()).policy, before)
  await w.say('Use spaces.')
  assert.equal(fs.readFileSync(w.files('instructions.md'), 'utf8'), 'Use spaces.\n')
  assert.deepEqual((await w.look()).differences, [])
  assert(fs.existsSync(w.files('skills/skill-0/SKILL.md')))
})

test('two windows that save at the same time leave one whole text', async (t) => {
  const w = await open(t)
  await until(() => fs.existsSync(w.files('instructions.md')))
  const other = w.start()
  let saved = 0
  const write = async (window, name) => {
    for (let i = 0; i < 12; i++) {
      const { agents } = await window.ask({ op: 'list' })
      const { id, version } = agents.find((a) => a.id === w.id)
      // Who comes second has to read again. That is an answer and no lost text. The first code is for
      // a change before the request, the second for one in the middle of it.
      const text = `${name} ${i}\n` + name.repeat(4000)
      const reply = await window.reply({ op: 'instructions', id, version, text })
      if (reply.ok) saved++
      else assert.match(String(reply.message?.code), /^(versionChanged|dataChanged)$/)
    }
  }
  await Promise.all([write(w, 'a'), write(other, 'b')])
  assert(saved >= 12, String(saved))
  const { differences } = await w.look()
  assert.deepEqual(differences, [])
  const text = fs.readFileSync(w.files('instructions.md'), 'utf8')
  assert.equal(text, (await w.project()).policy.instructions + '\n')
})

test('the command line names the files and what is different', async (t) => {
  const w = await open(t)
  let cwd = path.join(w.base, 'project-0')
  const run = (...args) => {
    const { stdout, stderr, status } = spawnSync(program, ['files', ...args], {
      ...{ cwd, env: w.env, encoding: 'utf8' },
    })
    assert.equal(status, 0, stderr)
    return JSON.parse(stdout)
  }
  const { all, ...rest } = run()
  assert.deepEqual(rest, { files: 'managed', folder: w.files(), differences: [] })
  assert.deepEqual(
    all.filter((x) => !x.file.startsWith('skills/')).map((x) => x.file),
    ['instructions.md', 'project.json'],
  )
  fs.writeFileSync(w.files('skills/skill-1/SKILL.md'), '---\nname: skill-1\n')
  assert.deepEqual(run().differences, [{ file: 'skills/skill-1/SKILL.md', line: 1, why: 'head' }])
  assert.equal(run('all').length, 1)
  assert.deepEqual(run('restore').differences, [])
  assert.match(fs.readFileSync(w.files('skills/skill-1/SKILL.md'), 'utf8'), /Helps with 1/)
  // All projects can be asked for from any folder.
  cwd = w.base
  assert.equal(run('all').length, 1)
})

// FLEDGENT_TIME_SAVE names the program of release 1. Both run at once and take turns.
const old = process.env.FLEDGENT_TIME_SAVE
test('time a save in turns against release 1', { skip: !old && 'only to measure' }, async (t) => {
  const runs = []
  for (const executable of [old, program]) {
    const w = await open(t, { executable, count: 12, skills: 12, size: 2050 })
    await new Promise((done) => setTimeout(done, 1500))
    let n = 0
    runs.push({
      async changed() {
        const { id, version } = await w.project()
        const start = performance.now()
        await w.ask({ op: 'instructions', id, version, text: 'Use tabs. ' + n++ })
        return performance.now() - start
      },
      async same() {
        const { id, version, freehand } = await w.project()
        const start = performance.now()
        await w.ask({ op: 'freehand', id, version, enabled: n++ % 2 === 0 || !freehand })
        return performance.now() - start
      },
      async list() {
        const start = performance.now()
        await w.project()
        return performance.now() - start
      },
    })
  }
  const middle = (all) => all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)]
  for (const what of ['changed', 'same', 'list']) {
    for (const run of runs) for (let i = 0; i < 5; i++) await run[what]()
    const rounds = [[], []]
    for (let round = 0; round < 10; round++)
      for (const index of round % 2 ? [1, 0] : [0, 1]) {
        const times = []
        for (let i = 0; i < 15; i++) times.push(await runs[index][what]())
        rounds[index].push(middle(times))
      }
    console.log(
      'save-ms',
      what,
      ...rounds.map((all) => `${middle(all).toFixed(2)} (up to ${Math.max(...all).toFixed(2)})`),
    )
  }
})
