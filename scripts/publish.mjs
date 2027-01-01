// Everything around a new version, see "Publishing a version" in CONTRIBUTING.md.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fillNotes, folder, notesChanges, notesOf, problemsOf } from './notes.mjs'
import {
  currentVersion,
  isReleaseVersion,
  syncVersions,
  versionChanges,
  versionFiles,
  withVersion,
} from './version.mjs'

const repo = 'zrg-team/fledgent'
const [what, ...options] = process.argv.slice(2)
const look = options.includes('--look') || process.env.npm_config_look === 'true'
const version = currentVersion()
const tag = 'v' + version

function ask(program, args) {
  const { status, stdout, stderr, error } = spawnSync(program, args, { encoding: 'utf8' })
  if (error?.code === 'ENOENT' && program === 'gh')
    throw Error('This needs the GitHub CLI. Get it at https://cli.github.com, then run: gh auth login')
  if (error) throw error
  return { ok: status === 0, text: stdout.trimEnd(), problem: stderr.trim() }
}
function must(program, args) {
  const said = ask(program, args)
  if (!said.ok) throw Error(said.problem || `${program} ${args.join(' ')} failed.`)
  return said.text
}
const git = (...args) => must('git', args)
const lines = (text) => text.split('\n').filter(Boolean)
const github = (...args) => JSON.parse(must('gh', [...args, '--repo', repo]) || '[]')
const show = (program, args, env) => execFileSync(program, args, { stdio: 'inherit', env })
/** npm is a script, and only the program that runs this one finds it on every system. */
const npm = (args, env) => show(process.execPath, [process.env.npm_execpath, ...args], env)

const runs = (more) =>
  github('run', 'list', ...more, '--json', 'databaseId,workflowName,status,headBranch,url')
/** The version that people have. One that is not finished is only a draft. */
const newest = () => {
  const more = ['--exclude-drafts', '--limit', '1', '--json', 'tagName,publishedAt']
  const [last] = github('release', 'list', ...more)
  return last
}
const numbers = (version) => version.replace(/^v/, '').split('.').map(Number)
const isNewer = (a, b) => {
  const [x, y] = [numbers(a), numbers(b)],
    at = x.findIndex((n, i) => n !== y[i])
  return at >= 0 && x[at] > y[at]
}

/** Where the key is. It never belongs in this repository. */
function key() {
  const { TAURI_SIGNING_PRIVATE_KEY: given } = process.env
  const file = path.join(homedir(), '.tauri', 'fledgent-update.key')
  if (given) return given
  if (existsSync(file)) return file
  throw Error(`An installed app takes only what is signed, and the key is missing. Put it into ${file}.`)
}
function desktopRelease() {
  if (!process.env.npm_execpath) throw Error('Start this with npm run desktop:release.')
  const env = {
    ...process.env,
    TAURI_SIGNING_PRIVATE_KEY: key(),
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? '',
  }
  npm(['run', 'desktop:prepare'])
  npm(
    [
      'run',
      'tauri',
      '-w',
      '@fledgent/desktop',
      '--',
      'build',
      '--config',
      'bundle.json',
      '--config',
      'release.json',
    ],
    env,
  )
  show(process.execPath, ['scripts/mac-window.mjs'])
}

/** What a release waits for. */
const workflows = { 'Try an update': 'try-update.yml', 'Check Fledgent': 'check.yml' }

function dispatch(name) {
  const url = must('gh', ['workflow', 'run', workflows[name], '--ref', 'main', '--repo', repo])
  console.log(url || name + ' was queued on main.')
  return url
}

/** GitHub sometimes has no free Mac for so long that it gives up. Such a job has no steps. */
const noMachine = (jobs) => {
  const failed = jobs.filter((job) => !['success', 'skipped'].includes(job.conclusion))
  return failed.length > 0 && failed.every((job) => !job.steps?.length)
}
/** Looks at a run once, and tells whether it has passed. */
function passed(run) {
  const id = String(run.databaseId)
  const said = ask('gh', ['run', 'view', id, '--repo', repo, '--json', 'status,conclusion,attempt,jobs'])
  if (!said.ok) {
    // The connection can be away for a moment in such a long time.
    if ((run.missed = (run.missed ?? 0) + 1) > 10) throw Error(said.problem)
    return false
  }
  run.missed = 0
  const { status, conclusion, attempt, jobs } = JSON.parse(said.text)
  // It can take a moment until GitHub shows the new attempt.
  if (attempt < (run.attempt ?? 0)) return false
  run.told ??= new Set()
  for (const { name, conclusion } of jobs)
    if (conclusion === 'success' && !run.told.has(name)) {
      run.told.add(name)
      console.log(`  passed: ${run.workflowName}, ${name}`)
    }
  const first = run.attempt === undefined
  run.attempt = attempt
  if (status !== 'completed') return false
  if (conclusion === 'success') return true
  // What had failed before this command began gets another try, because somebody has started it again.
  run.tries ??= 0
  if (first || (noMachine(jobs) && run.tries < 3)) {
    run.tries++
    run.attempt++
    console.log(`"${run.workflowName}" ended with ${conclusion}. Its failed jobs start again.`)
    const again = ['run', 'rerun', id, '--repo', repo]
    if (!ask('gh', [...again, '--failed']).ok) must('gh', again)
    return false
  }
  const why =
    conclusion === 'cancelled' ? 'A newer push to main stops the checks of the last one.\n' : ''
  throw Error(
    `"${run.workflowName}" ended with ${conclusion}: ${run.url}\n${why}Run the same command to try again.`,
  )
}
/** Waits until all of these have passed. */
async function finish(...open) {
  for (const run of open) console.log(`${run.workflowName}: ${run.url}`)
  for (;;) {
    open = open.filter((run) => !passed(run))
    if (!open.length) return
    await sleep(30_000)
  }
}
async function appears(find) {
  for (let i = 0; i < 20; i++) {
    const run = find()
    if (run) return run
    await sleep(3000)
  }
  throw Error('GitHub has not started yet. Look at https://github.com/' + repo + '/actions')
}

async function tryUpdate() {
  const trials = () =>
    runs(['--workflow', 'try-update.yml', '--branch', 'main', '--event', 'workflow_dispatch'])
  const previous = new Set(trials().map((run) => run.databaseId))
  const url = dispatch('Try an update')
  await finish(
    await appears(() =>
      trials().find((run) => (url ? url.includes(run.url) : !previous.has(run.databaseId))),
    ),
  )
}

// Both start by themselves when a push changes something that they look at, and otherwise here.
async function waitForChecks(commit) {
  const names = Object.keys(workflows)
  let missing = names
  console.log('Waiting for GitHub to check ' + commit + '.')
  for (let i = 0; i < 40; i++) {
    const checks = runs(['--commit', commit, '--branch', 'main'])
    const expected = names.map((name) => checks.find((run) => run.workflowName === name))
    missing = names.filter((_, index) => !expected[index])
    if (!missing.length) return finish(...expected)
    if (i === 3) {
      if (remoteMain() !== commit) throw Error('main changed before all checks could start.')
      missing.forEach(dispatch)
    }
    await sleep(3000)
  }
  throw Error('Waiting for ' + missing.join(' and ') + '. Run npm run release again later.')
}

const remote = (ref) => git('ls-remote', 'origin', ref).split('\t')[0]
const remoteMain = () => remote('refs/heads/main')

/** Files with a version that somebody has also changed in another way. That is not for a release to commit. */
function otherChanges() {
  const changed = lines(git('diff', '--name-only', 'HEAD', '--', ...versionFiles()))
  const plain = (file, text) => withVersion(file, text, version).trimEnd()
  return changed.filter(
    (file) => plain(file, git('show', 'HEAD:' + file)) !== plain(file, readFileSync(file, 'utf8')),
  )
}

/** Commits the version and its notes, and pushes main. Returns the commit, or nothing with `--look`. */
function prepare() {
  if (git('branch', '--show-current') !== 'main') throw Error('Run this from main.')
  const url = git('remote', 'get-url', '--push', 'origin')
  if (
    !/^(https:\/\/github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])zrg-team\/fledgent(?:\.git)?$/i.test(
      url,
    )
  )
    throw Error(`origin must push to ${repo}.`)
  if (look) {
    if (
      git('rev-parse', 'origin/main') !== remoteMain() ||
      git('rev-list', '--count', 'HEAD..origin/main') !== '0'
    )
      throw Error('Update main with git pull --ff-only before previewing the release.')
  } else {
    git('fetch', '--quiet', 'origin')
    git('merge', '--ff-only', '--no-autostash', 'origin/main')
  }
  if (currentVersion() !== version) throw Error('The version changed on main. Run the command again.')
  const missing = problemsOf(version)
  if (missing.length)
    throw Error(
      `The notes are not ready. Look at them with npm run release:notes.\n- ${missing.join('\n- ')}`,
    )
  const others = otherChanges()
  if (others.length)
    throw Error(
      `These files have more changes than the version. Commit them first:\n${others.join('\n')}`,
    )

  console.log(`Release ${tag} from main:\n${notesOf(version)}\n`)
  const pictures = folder(version),
    own = ['CHANGELOG.md', pictures, ...versionFiles()]
  const ahead = git('log', '--oneline', 'origin/main..HEAD')
  if (ahead) console.log(`Commits that go out with it:\n${ahead}\n`)
  const left = lines(git('status', '--short', '--', '.', ...own.map((file) => `:(exclude)${file}`)))
  if (left.length)
    console.log(
      ['Not part of it, because it is not committed:', ...left.slice(0, 10)].join('\n') +
        (left.length > 10 ? `\nand ${left.length - 10} more` : '') +
        '\n',
    )
  const changed = () => lines(git('diff', '--name-only', 'HEAD', '--', ...own))
  if (look) {
    const files = new Set([
      ...changed(),
      ...lines(git('ls-files', '--others', '--exclude-standard', '--', pictures)),
      ...notesChanges(version).keys(),
      ...versionChanges(version).keys(),
    ])
    if (files.size) console.log(`Files to commit:\n${[...files].join('\n')}\n`)
    console.log('Then push main, wait for both checks, and publish. Nothing was changed or pushed.')
    return
  }
  syncVersions(version)
  fillNotes(version)
  // The page of the release takes its pictures from the commit.
  git('add', '--', pictures)
  const files = changed()
  if (files.length) git('commit', '--only', '-m', `Release Fledgent ${version}`, '--', ...files)
  const commit = git('rev-parse', 'HEAD')
  console.log(`Pushing ${commit} to main.`)
  git('push', 'origin', `${commit}:refs/heads/main`)
  return commit
}

/** The whole way of a version, or the rest of it when an earlier call has stopped somewhere. */
async function release() {
  if (!isReleaseVersion(version)) throw Error('Set a version such as 0.22.0 in package.json.')
  if (options.some((arg) => arg !== '--look')) throw Error('Usage: npm run release -- [--look]')
  const last = newest()
  if (last && !isNewer(version, last.tagName))
    throw Error(
      `${last.tagName} is online, and package.json says ${version}. Set the next version there, and write what is new in CHANGELOG.md.`,
    )
  if (!remote(`refs/tags/${tag}`)) {
    const commit = prepare()
    if (!commit) return
    await waitForChecks(commit)
    // Exactly what was checked goes out. Later commits on main wait for the next version.
    git('push', 'origin', `${commit}:refs/tags/${tag}`)
    git('tag', '--force', tag, commit)
  } else if (look) return console.log(`${tag} is on its way, and not online yet.`)
  console.log(`${tag} is on its way. GitHub builds it for each system, which takes a while.`)
  await finish(await appears(() => runs(['--workflow', 'release.yml', '--branch', tag])[0]))
  status()
}

function status() {
  const last = newest()
  if (last?.tagName !== tag) throw Error(`The build has passed, but ${tag} is not online.`)
  console.log(`\nOnline: https://github.com/${repo}/releases/tag/${tag}`)
  for (const { name, size } of github('release', 'view', tag, '--json', 'assets').assets)
    console.log(`  ${name}, ${(size / 1e6).toFixed(1)} MB`)
}

const work = { desktop: desktopRelease, release, try: tryUpdate }[what]
try {
  if (!work) throw Error('desktop, release or try')
  await work()
} catch (error) {
  console.error('\n' + error.message)
  process.exitCode = 1
}
