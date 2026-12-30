// Everything around a new version, see "Publishing a version" in CONTRIBUTING.md:
//   npm run release:build     a signed installer for this computer, in the folder `release`
//   npm run release:publish   puts the version online for Windows, macOS and Linux
//   npm run release:status    what is online, and what is being built
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { notesOf } from './release.mjs'

const repo = 'zrg-team/fledgent'
const [what, ...options] = process.argv.slice(2)
const { version } = JSON.parse(readFileSync('package.json', 'utf8')),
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

/** Everything that would make a version one that has to be repaired with the next one. */
function problems(commit) {
  const found = []
  if (!notesOf(version)) found.push(`CHANGELOG.md has no part "## ${version}".`)
  if (git('tag', '--list', tag) || git('ls-remote', '--tags', 'origin', tag))
    found.push(`${tag} exists already. For the next one: npm run release:version <number>`)
  const last = newest()
  if (last && !isNewer(version, last.tagName)) found.push(`${last.tagName} is online and not older.`)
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
async function publish() {
  git('fetch', '--quiet', 'origin')
  const commit = git('rev-parse', 'HEAD'),
    found = problems(commit)
  const open = git('status', '--short', '--untracked-files=no')
  if (open) console.log(`These changes are not committed, so they will not be in it:\n${open}\n`)
  for (const text of found) console.log('- ' + text)
  if (found.length && !options.includes('--anyway'))
    throw Error('Nothing was published. To do it in spite of this: npm run release:publish -- --anyway')
  if (options.includes('--look')) return console.log(`${tag} can go out. Nothing was published.`)

  git('tag', tag, commit)
  git('push', 'origin', `refs/tags/${tag}`)
  console.log(`${tag} is on its way. GitHub builds it for each system, which takes a while.`)
  let run
  for (let i = 0; i < 20 && !run; i++) {
    await sleep(3000)
    run = runs(['--workflow', 'release.yml', '--branch', tag])[0]
  }
  if (!run) throw Error(`GitHub has not started yet. Look at https://github.com/${repo}/actions`)
  console.log(run.url)
  // It goes on at GitHub, also when somebody stops waiting here.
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
