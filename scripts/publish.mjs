// Everything around a new version, see "Publishing a version" in CONTRIBUTING.md:
//   npm run release:publish 0.16.0  version, commit, push, wait for checks and publish
//   npm run release:build           a signed installer for this computer, in the folder `release`
//   npm run release:publish         publish a version already prepared by hand
//   npm run release:status          what is online, and what is being built
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { notesOf } from './release.mjs'

const repo = 'zrg-team/fledgent'
const [what, ...options] = process.argv.slice(2)
const versions = options.filter((arg) => !arg.startsWith('-'))
const requested = what === 'publish' ? versions[0] : undefined
const look = options.includes('--look') || process.env.npm_config_look === 'true'
const current = () => JSON.parse(readFileSync('package.json', 'utf8')).version
const version = requested || current(),
  tag = `v${version}`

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
  if (existsSync(file)) return readFileSync(file, 'utf8')
  throw Error(`An installed app takes only what is signed, and the key is missing. Put it into ${file}.`)
}
function build() {
  if (!process.env.npm_execpath) throw Error('Start this with: npm run release:build')
  const env = {
    ...process.env,
    TAURI_SIGNING_PRIVATE_KEY: key(),
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD: '',
  }
  rmSync('release', { recursive: true, force: true })
  npm(['run', 'desktop:release'], env)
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

function checked(commit) {
  const found = []
  if (!git('branch', '--remotes', '--contains', commit))
    found.push('This commit is not on GitHub yet. Run: git push')
  const checks = runs(['--commit', commit]).filter((x) => x.workflowName !== 'Release')
  if (!checks.length) found.push('GitHub has not checked this commit.')
  for (const x of checks)
    if (x.status !== 'completed') found.push(`"${x.workflowName}" is still running: ${x.url}`)
    else if (x.conclusion !== 'success')
      found.push(`"${x.workflowName}" ended with ${x.conclusion}: ${x.url}`)
  return found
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

// Changing apps/desktop triggers both workflows. GitHub may list one before the other.
async function waitForChecks(commit) {
  const missing = new Set(['Check Fledgent', 'Try an update'])
  console.log(`Waiting for GitHub to check ${commit}.`)
  for (let i = 0; i < 40; i++) {
    const checks = runs(['--commit', commit, '--branch', 'main', '--event', 'push'])
    for (const run of checks) {
      if (missing.delete(run.workflowName)) watch(run)
    }
    if (!missing.size) return
    await sleep(3000)
  }
  throw Error(
    `Waiting for ${[...missing].join(' and ')}. Run npm run release:publish ${version} again later.`,
  )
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
  // Only the files touched by version.mjs and the release notes can enter the commit.
  const files = [
    'package.json',
    'package-lock.json',
    '*/package.json',
    '*tauri.conf.json',
    '*Cargo.toml',
    '*Cargo.lock',
  ]
  const dirty = git('status', '--short', '--untracked-files=no', '--', ...files)
  if (dirty) throw Error(`Commit your changes to version files first:\n${dirty}`)
  const last = current()
  if (version !== last && !isNewer(version, last)) throw Error(`This checkout is already at ${last}.`)
  const notes = git('status', '--porcelain', '--', 'CHANGELOG.md')
  if (notes && (version === last || notes.startsWith('MM')))
    throw Error('Commit the changes to CHANGELOG.md first.')
  console.log(`Release ${tag} from main:\n${notesOf(version)}\n`)
  const ahead = git('log', '--oneline', 'origin/main..HEAD')
  if (ahead) console.log(`Local commits that will be pushed:\n${ahead}`)
  const excluded = git('status', '--short', '--', '.', ':(exclude)CHANGELOG.md')
  if (excluded) {
    const count = excluded.split('\n').length
    console.log(
      `Leaving ${count} uncommitted paths out of this release. Check the release notes against committed changes.`,
    )
    if (look) console.log(excluded)
  }
  if (look) {
    console.log(
      version === last
        ? 'Resume the existing version.'
        : `Update ${last} to ${version} and commit the version files${notes ? ' and CHANGELOG.md' : ''}.`,
    )
    console.log('Push main, wait for both GitHub checks, then publish. Nothing was changed or pushed.')
    return
  }
  if (version !== last) {
    must(process.execPath, ['scripts/version.mjs', version])
    const changed = git('diff', '--name-only', '-z', '--', ...files)
      .split('\0')
      .filter(Boolean)
    if (!changed.includes('package.json')) throw Error('The version did not change.')
    if (notes) changed.push('CHANGELOG.md')
    git('commit', '--only', '-m', `Release Fledgent ${version}`, '--', ...changed)
  }
  const commit = git('rev-parse', 'HEAD')
  console.log(`Pushing ${commit} to main.`)
  git('push', 'origin', `${commit}:refs/heads/main`)
  return commit
}

async function publish() {
  if (requested !== undefined && !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(requested))
    throw Error('Give the new version, such as 0.16.0.')
  const allowed = requested ? [requested, '--look'] : ['--look', '--anyway']
  if (versions.length > 1 || options.some((arg) => !allowed.includes(arg)))
    throw Error('Usage: npm run release:publish -- [version] [--look]')
  if (!requested) git('fetch', '--quiet', 'origin')
  const commit = requested ? prepare() : git('rev-parse', 'HEAD')
  if (!commit) return // preview
  if (requested) await waitForChecks(commit)
  const found = [...problems(), ...checked(commit)]
  if (requested) {
    if (git('rev-parse', 'refs/heads/main') !== commit || remoteMain() !== commit)
      throw Error('main changed while GitHub was checking it. Nothing was tagged.')
    if (found.length) throw Error(found.join('\n'))
  } else {
    const open = git('status', '--short', '--untracked-files=no')
    if (open) console.log(`These changes are not committed, so they will not be in it:\n${open}\n`)
    for (const text of found) console.log('- ' + text)
    if (found.length && !options.includes('--anyway'))
      throw Error(
        'Nothing was published. To do it in spite of this: npm run release:publish -- --anyway',
      )
  }
  if (look) return console.log(`${tag} can go out. Nothing was published.`)

  git('tag', tag, commit)
  git('push', 'origin', `refs/tags/${tag}`)
  console.log(`${tag} is on its way. GitHub builds it for each system, which takes a while.`)
  let run
  for (let i = 0; i < 20 && !run; i++) {
    await sleep(3000)
    run = runs(['--workflow', 'release.yml', '--branch', tag])[0]
  }
  if (!run) throw Error(`GitHub has not started yet. Look at https://github.com/${repo}/actions`)
  // It goes on at GitHub, also when somebody stops waiting here.
  watch(run)
  status()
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

const work = { build, publish, status }[what]
try {
  if (!work) throw Error('build, publish or status')
  await work()
} catch (error) {
  console.error('\n' + error.message)
  process.exitCode = 1
}
