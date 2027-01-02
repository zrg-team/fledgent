// Everything around a new version, see "Publishing a version" in CONTRIBUTING.md.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'
import { saveNotes } from './notes.mjs'
import { lastTag, prepareNotes } from './prepare-notes.mjs'
import { currentVersion, isNewer, isReleaseVersion, syncVersions, versionChanges } from './version.mjs'

const repo = 'zrg-team/fledgent'
const [what, ...options] = process.argv.slice(2)
const look = options.includes('--look') || process.env.npm_config_look === 'true'
const current = currentVersion()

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

/** Only the separate release:try command needs the GitHub CLI. */
function dispatch() {
  const url = must('gh', ['workflow', 'run', 'try-update.yml', '--ref', 'main', '--repo', repo])
  console.log(url || 'Try an update was queued on main.')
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
  // A trial that already failed before the first poll gets one more attempt.
  run.tries ??= 0
  if (first || (noMachine(jobs) && run.tries < 3)) {
    run.tries++
    run.attempt++
    console.log(`"${run.workflowName}" ended with ${conclusion}. Its failed jobs start again.`)
    const again = ['run', 'rerun', id, '--repo', repo]
    if (!ask('gh', [...again, '--failed']).ok) must('gh', again)
    return false
  }
  throw Error(
    `"${run.workflowName}" ended with ${conclusion}: ${run.url}\nRun the same command to try again.`,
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
  const url = dispatch()
  await finish(
    await appears(() =>
      trials().find((run) => (url ? url.includes(run.url) : !previous.has(run.databaseId))),
    ),
  )
}

const remote = (ref) => git('ls-remote', 'origin', ref).split('\t')[0]
const remoteMain = () => remote('refs/heads/main')

/** A release never merges, cleans, or publishes pending work. Run this before even looking up a release. */
function cleanMain() {
  if (git('branch', '--show-current') !== 'main') throw Error('Run this from main.')
  const dirty = lines(
    git('status', '--porcelain=v1', '--untracked-files=all', '--ignore-submodules=none'),
  )
  if (dirty.length)
    throw Error(
      'Local changes found. Review them, commit and push the intended changes first. Start from a clean main.\n' +
        dirty.slice(0, 12).join('\n') +
        (dirty.length > 12 ? '\n…' : ''),
    )
  return git('rev-parse', 'HEAD')
}

function readyMain() {
  const head = cleanMain()
  const url = git('remote', 'get-url', '--push', 'origin')
  if (
    !/^(https:\/\/github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])zrg-team\/fledgent(?:\.git)?$/i.test(
      url,
    )
  )
    throw Error(`origin must push to ${repo}.`)
  const base = remoteMain()
  if (head !== base) {
    if (base && ask('git', ['merge-base', '--is-ancestor', base, head]).ok)
      throw Error('Local main has unpushed commits. Push them first with git push origin main.')
    throw Error('Local main differs from origin/main. Sync main and push any local commits first.')
  }
  if (currentVersion() !== current) throw Error('The version changed. Run npm run release again.')
  return head
}

async function nextVersion(given) {
  if (!isReleaseVersion(current)) throw Error('Use a numeric version in the root package.json.')
  const [major, minor, patch] = current.split('.').map(BigInt)
  const bumps = new Map([
    ['patch', `${major}.${minor}.${patch + 1n}`],
    ['minor', `${major}.${minor + 1n}.0`],
    ['major', `${major + 1n}.0.0`],
  ])
  if (given === undefined) {
    console.log(`Current version: v${current}`)
    console.log([...bumps].map(([name, value]) => `${name} → v${value}`).join('   '))
    const input = createInterface({ input: process.stdin, output: process.stdout })
    process.stdout.write('Next version (patch, minor, major or a version number, blank cancels): ')
    for await (const line of input) {
      given = line.trim()
      break
    }
    if (!given) return
  }
  const version = bumps.get(given) ?? given.replace(/^v/, '')
  if (!isNewer(version, current)) throw Error(`Choose a version higher than v${current}.`)
  return version
}

/** The shortcut ends at the main push. GitHub decides whether that commit is ready to release. */
async function release() {
  const args = options.filter((arg) => arg !== '--look')
  if (args.length > 1 || args[0]?.startsWith('-'))
    throw Error('Usage: npm run release -- [patch|minor|major|VERSION] [--look]')
  const head = readyMain()
  const version = await nextVersion(args[0])
  if (!version) return console.log('Cancelled. Nothing was changed or pushed.')
  const tag = 'v' + version
  // The preceding release tag may have been created by GitHub since the last local push.
  if (
    !look &&
    !ask('git', ['show-ref', '--verify', '--quiet', 'refs/tags/v' + current]).ok &&
    remote('refs/tags/v' + current)
  )
    git('fetch', '--quiet', 'origin', 'tag', 'v' + current)
  const previous = lastTag()
  if (previous && !isNewer(version, previous)) throw Error(`Choose a version higher than v${previous}.`)
  const { files, problems, notes } = await prepareNotes(version, previous)
  if (problems.length)
    throw Error(
      `The notes are not ready. Look at them with npm run release:notes.\n- ${problems.join('\n- ')}`,
    )
  console.log(`Release ${tag} from main:\n${notes}\n`)
  const paths = [...files.keys(), ...versionChanges(version).keys()]
  if (look) {
    if (paths.length) console.log(`Files to commit:\n${paths.join('\n')}\n`)
    console.log('GitHub Actions will evaluate the push. Nothing was changed or pushed.')
    return
  }
  if (readyMain() !== head) throw Error('main changed during preparation. Run npm run release again.')
  saveNotes(files)
  syncVersions(version)
  git('add', '--', ...paths)
  git('commit', '--only', '-m', `Release Fledgent ${tag}`, '--', ...paths)
  const commit = cleanMain()
  if (git('rev-parse', commit + '^') !== head || remoteMain() !== head)
    throw Error('main changed. Review and push the release commit first.')
  console.log(`Pushing ${commit} to main.`)
  git('push', '--no-follow-tags', 'origin', `${commit}:refs/heads/main`)
  console.log(
    `Pushed ${tag} to main. Follow GitHub Actions at https://github.com/${repo}/actions/workflows/release.yml`,
  )
}

const work = { desktop: desktopRelease, release, try: tryUpdate }[what]
try {
  if (!work) throw Error('desktop, release or try')
  await work()
} catch (error) {
  console.error('\n' + error.message)
  process.exitCode = 1
}
