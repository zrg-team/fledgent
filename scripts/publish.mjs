// Everything around a new version, see "Publishing a version" in CONTRIBUTING.md.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { notesOf } from './release.mjs'
import { currentVersion, isReleaseVersion, versionChanges, writeVersions } from './version.mjs'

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
const github = (...args) => JSON.parse(must('gh', [...args, '--repo', repo]) || '[]')
const show = (program, args, env) => execFileSync(program, args, { stdio: 'inherit', env })
/** npm is a script, and only the program that runs this one finds it on every system. */
const npm = (args, env) => show(process.execPath, [process.env.npm_execpath, ...args], env)

const runs = (more) =>
  github('run', 'list', ...more, '--json', 'databaseId,workflowName,status,conclusion,headBranch,url')
const newest = () => {
  const [last] = github('release', 'list', '--limit', '1', '--json', 'tagName,publishedAt')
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
function desktopRelease({ clean = false } = {}) {
  if (!process.env.npm_execpath) throw Error('Start this with npm run desktop:release.')
  const env = {
    ...process.env,
    TAURI_SIGNING_PRIVATE_KEY: key(),
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? '',
  }
  if (clean) rmSync('release', { recursive: true, force: true })
  npm(['run', 'desktop:prepare'])
  npm(
    ['run', 'tauri', '-w', '@fledgent/desktop', '--', 'build', '--config', 'bundle.json', '--config', 'release.json'],
    env,
  )
  show(process.execPath, ['scripts/mac-window.mjs'])
}
function build() {
  desktopRelease({ clean: true })
  show(process.execPath, ['scripts/release.mjs', 'gather'])
  console.log(`\nVersion ${version} for this computer is in the folder release. Nothing is online yet.`)
}

/** Reject a duplicate or older version before writing any files. */
function problems() {
  const found = []
  if (!notesOf(version)) found.push(`CHANGELOG.md has no part "## ${version}".`)
  if (git('tag', '--list', tag) || git('ls-remote', '--tags', 'origin', tag))
    found.push(`${tag} exists already. Choose a new version.`)
  const last = newest()
  if (last && !isNewer(version, last.tagName)) found.push(`${last.tagName} is online and not older.`)
  return found
}

function dispatchTrial() {
  const url = must('gh', ['workflow', 'run', 'try-update.yml', '--ref', 'main', '--repo', repo])
  console.log(url || 'Try an update was queued on main.')
  return url
}

async function tryUpdate() {
  const trials = () =>
    runs(['--workflow', 'try-update.yml', '--branch', 'main', '--event', 'workflow_dispatch'])
  const previous = new Set(trials().map((run) => run.databaseId))
  const url = dispatchTrial()
  await watchNextRun(() =>
    trials().find((run) => url ? url.includes(run.url) : !previous.has(run.databaseId)),
  )
}

function watch(run) {
  console.log(run.url)
  if (run.status !== 'completed')
    show('gh', [
      'run',
      'watch',
      String(run.databaseId),
      '--repo',
      repo,
      '--exit-status',
      '--interval',
      '30',
    ])
  else if (run.conclusion !== 'success')
    throw Error(`"${run.workflowName}" ended with ${run.conclusion}: ${run.url}`)
}

// A push triggers Check Fledgent. Updates launch automatically when their files change.
async function waitForChecks(commit) {
  const names = ['Try an update', 'Check Fledgent']
  let missing = names
  console.log('Waiting for GitHub to check ' + commit + '.')
  for (let i = 0; i < 40; i++) {
    const checks = runs(['--commit', commit, '--branch', 'main'])
    const expected = names.map((name) => checks.find((run) => run.workflowName === name))
    missing = names.filter((_, index) => !expected[index])
    if (!missing.length) {
      for (const run of expected) watch(run)
      return
    }
    if (i === 3 && missing.includes('Try an update')) {
      if (remoteMain() !== commit) throw Error('main changed before the update trial could start.')
      dispatchTrial()
    }
    await sleep(3000)
  }
  throw Error('Waiting for ' + missing.join(' and ') + '. Run npm run release:publish again later.')
}

const remoteMain = () => git('ls-remote', 'origin', 'refs/heads/main').split('\t')[0]

function prepare() {
  if (git('branch', '--show-current') !== 'main') throw Error('Run this from main.')
  const remote = git('remote', 'get-url', '--push', 'origin')
  if (
    !/^(https:\/\/github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])zrg-team\/fledgent(?:\.git)?$/i.test(
      remote,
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

  const found = problems()
  if (found.length) throw Error(found.join('\n'))
  // Only commit the version changes made by this command.
  const files = [
    'package.json',
    'package-lock.json',
    'apps/*/package.json',
    'packages/*/package.json',
    '*tauri.conf.json',
    '*Cargo.toml',
    '*Cargo.lock',
  ]
  const dirty = git('status', '--short', '--untracked-files=no', '--', ...files)
  if (dirty) throw Error(`Commit your changes to version files first:\n${dirty}`)
  if (currentVersion() !== version)
    throw Error('The version changed on main. Run the command again.')
  if (git('status', '--porcelain', '--', 'CHANGELOG.md'))
    throw Error('Commit the changes to CHANGELOG.md first.')
  const changes = versionChanges(version)
  console.log(`Release ${tag} from main:\n${notesOf(version)}\n`)
  const ahead = git('log', '--oneline', 'origin/main..HEAD')
  if (ahead) console.log('Local commits that will be pushed:\n' + ahead)
  if (look) {
    if (changes.size)
      console.log('Version files to synchronize:\n' + [...changes.keys()].join('\n'))
    console.log(
      'Push main, wait for both GitHub checks, then publish. Nothing was changed or pushed.',
    )
    return
  }
  if (changes.size) {
    writeVersions(changes)
    git(
      'commit',
      '--only',
      '-m',
      'Synchronize Fledgent version ' + version,
      '--',
      ...changes.keys(),
    )
  }
  const commit = git('rev-parse', 'HEAD')
  console.log(`Pushing ${commit} to main.`)
  git('push', 'origin', `${commit}:refs/heads/main`)
  return commit
}

async function publish() {
  if (!isReleaseVersion(version)) throw Error('Set a release version in package.json.')
  if (options.some((arg) => arg !== '--look'))
    throw Error('Usage: npm run release:publish -- [--look]')
  const commit = prepare()
  if (!commit) return // preview
  await waitForChecks(commit)
  if (git('rev-parse', 'refs/heads/main') !== commit || remoteMain() !== commit)
    throw Error('main changed while GitHub was checking it. Nothing was tagged.')
  const found = problems()
  if (found.length) throw Error(found.join('\n'))

  git('push', 'origin', `${commit}:refs/tags/${tag}`)
  git('tag', tag, commit)
  console.log(`${tag} is on its way. GitHub builds it for each system, which takes a while.`)
  await watchNextRun(() => runs(['--workflow', 'release.yml', '--branch', tag])[0])
  status()
}

async function watchNextRun(find) {
  for (let i = 0; i < 20; i++) {
    const run = find()
    if (run) return watch(run)
    await sleep(3000)
  }
  throw Error('GitHub has not started yet. Look at https://github.com/' + repo + '/actions')
}

function status() {
  const last = newest()
  console.log(
    last
      ? `Online: ${last.tagName}, since ${new Date(last.publishedAt).toLocaleString()}\n  https://github.com/${repo}/releases/tag/${last.tagName}`
      : 'No version is online yet.',
  )
  if (last)
    for (const { name, size, downloadCount } of github(
      'release',
      'view',
      last.tagName,
      '--json',
      'assets',
    ).assets)
      console.log(`  ${name}, ${(size / 1e6).toFixed(1)} MB, downloaded ${downloadCount} times`)
  console.log(`Here: ${version}${last && !isNewer(version, last.tagName) ? '' : ', not online yet'}`)
  const busy = runs(['--limit', '20']).filter((x) => x.status !== 'completed')
  for (const x of busy) console.log(`Running: ${x.workflowName} for ${x.headBranch}, ${x.url}`)
}

const work = { build, desktop: desktopRelease, publish, status, try: tryUpdate }[what]
try {
  if (!work) throw Error('build, desktop, publish, status or try')
  await work()
} catch (error) {
  console.error('\n' + error.message)
  process.exitCode = 1
}
