import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { home } from './home.mjs'

const windows = process.platform === 'win32'
const iso = (minutes) => new Date(Date.now() - minutes * 60000).toISOString()

/** A `gh` that answers from a file, and writes down what it was asked. */
function gh(w) {
  const file = path.join(w.base, 'answers.json'),
    log = path.join(w.base, 'asked.txt')
  const script = `
import fs from 'node:fs'
const asked = process.argv.slice(2)
fs.appendFileSync(${JSON.stringify(log)}, asked.join(' ') + '\\n')
const all = JSON.parse(fs.readFileSync(${JSON.stringify(file)}, 'utf8'))
const [, answer] = Object.entries(all).find(([part]) => asked.at(-1).includes(part)) ?? []
if (!answer) {
  console.error('gh: Not Found (HTTP 404)')
  process.exit(1)
}
if (answer.code) {
  console.error(answer.says)
  process.exit(answer.code)
}
console.log(JSON.stringify(answer))
`
  w.put('bin/gh.mjs', script)
  if (windows) w.put('bin/gh.cmd', '@node "%~dp0gh.mjs" %*\r\n')
  else w.put('bin/gh', '#!/bin/sh\nexec node "$(dirname "$0")/gh.mjs" "$@"\n', 0o755)
  return {
    says: (all) => fs.writeFileSync(file, JSON.stringify(all)),
    asked: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) : []),
  }
}
function git(w, ...args) {
  const who = ['-c', 'user.name=x', '-c', 'user.email=x@example.invalid']
  const said = spawnSync('git', [...who, ...args], { cwd: w.dir('shop'), env: w.env, encoding: 'utf8' })
  assert.equal(said.status, 0, said.stderr)
  return said.stdout.trim()
}
/** GitHub knows `origin/main` as this commit. */
function push(w) {
  git(w, 'commit', '-q', '--allow-empty', '-m', 'x')
  git(w, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
}
const run = (n, branch, state, more) => {
  const [status, conclusion = null] = state.split(' ')
  return {
    ...{ id: 9000 + n, name: 'Checks', display_title: 'Change ' + n, run_number: n, run_attempt: 1 },
    ...{
      event: 'push',
      status,
      conclusion,
      head_branch: branch,
      head_sha: 'abcdef1234',
      workflow_id: 7,
    },
    ...{ run_started_at: iso(9), created_at: iso(9), updated_at: iso(5) },
    html_url: 'https://github.com/me/shop/actions/runs/' + (9000 + n),
    ...{ head_repository: { full_name: 'me/shop' }, ...more },
  }
}

test('The CI runs of a project, and when GitHub is asked for them', async (t) => {
  const w = await home(t),
    github = gh(w)
  git(w, 'init', '-q', '-b', 'main')
  git(w, 'remote', 'add', 'origin', 'https://me:hunter2hunter2@github.com/me/shop.git')
  push(w)
  git(w, 'branch', '-q', '--set-upstream-to=origin/main')
  git(w, 'branch', 'secret-plan')
  w.put('shop/.github/workflows/checks.yml', 'on: push\n')
  const workflow_runs = [
    run(5, 'main', 'in_progress'),
    run(4, 'main', 'completed failure', { workflow_id: 8, name: 'Website' }),
    run(3, 'main', 'completed failure'),
    run(2, 'someone', 'completed failure'),
    run(1, 'main', 'completed failure', { head_repository: { full_name: 'you/shop' } }),
  ]
  const jobs = [
    {
      ...{ id: 1, name: 'tests', status: 'completed', conclusion: 'failure' },
      ...{ started_at: iso(9), completed_at: iso(5), html_url: 'https://github.com/me/shop/x' },
      steps: [{ name: 'Run the tests', status: 'completed', conclusion: 'failure' }],
    },
  ]
  github.says({ '/actions/runs?': { workflow_runs }, '/actions/runs/9004/jobs': { jobs } })

  const id = w.init('shop')
  w.start()
  const told = (message) => w.ask({ id, ...message })
  const look = () => told({ op: 'liveBuilds' })
  const first = await look()
  assert.deepEqual([first.on, first.problem, first.file], [true, null, '.github/workflows/checks.yml'])
  // The run before the last one of a workflow says nothing any more, and that of a stranger never did.
  assert.deepEqual(
    first.runs.map((b) => [b.number, b.name, b.state, b.why.kind, b.why.path]),
    [
      [5, 'Checks', 'running', 'here', ''],
      [4, 'Website', 'failed', 'here', ''],
    ],
  )
  assert.equal(first.runs[1].url, 'https://github.com/me/shop/actions/runs/9004')
  const [asked, ...more] = github.asked()
  assert.match(asked, /^api --hostname github\.com repos\/me\/shop\/actions\/runs\?per_page=\d+/)
  assert.equal(more.length, 0)
  // Who looks again and again does not ask GitHub again and again.
  assert.deepEqual((await look()).runs, first.runs)
  assert.equal(github.asked().length, 1)

  // A push is seen in the files of Git.
  push(w)
  await look()
  assert.equal(github.asked().length, 2)
  // Neither the password in the address nor a branch that was never pushed goes anywhere.
  assert.ok(!/hunter2|secret-plan/.test(JSON.stringify([github.asked(), first])))

  const parts = await told({ op: 'liveBuild', build: first.runs[1].id })
  const { name, state, step } = parts.jobs[0]
  assert.deepEqual([name, state, step, parts.problem], ['tests', 'failed', 'Run the tests', null])
  // Only what is in the list can be asked for.
  const before = github.asked().length
  for (const build of ['me/shop/1', 'me/other/9004', '../9004'])
    assert.deepEqual(await told({ op: 'liveBuild', build }), { jobs: [], problem: 'denied' })
  assert.equal(github.asked().length, before)

  // The switch of the project.
  const turn = async (enabled) => {
    const { agents } = await w.ask({ op: 'list' })
    await told({ op: 'builds', version: agents[0].version, enabled })
  }
  await turn(false)
  const off = await look()
  assert.deepEqual([off.on, off.runs, off.at, off.file], [false, [], null, first.file])
  push(w)
  await look()
  assert.equal(github.asked().length, before)

  github.says({
    '/actions/runs?': { code: 4, says: 'To get started with GitHub CLI, run: gh auth login' },
  })
  await turn(true)
  const { runs, problem } = await look()
  assert.deepEqual([runs, problem], [[], 'signedOut'])
})

test('A project without GitHub asks nobody', async (t) => {
  const w = await home(t),
    github = gh(w)
  const id = w.init('shop')
  w.start()
  const look = () => w.ask({ op: 'liveBuilds', id })
  const none = { at: null, on: true, runs: [], problem: null, file: null }
  assert.deepEqual(await look(), none)
  git(w, 'init', '-q', '-b', 'main')
  git(w, 'remote', 'add', 'origin', 'https://gitlab.com/me/shop.git')
  w.put('shop/.github/workflows/checks.yml', 'on: push\n')
  assert.deepEqual(await look(), none)
  assert.deepEqual(github.asked(), [])
})
