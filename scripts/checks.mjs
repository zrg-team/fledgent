// What the checks on GitHub do for a change, and what they keep for the next one. Why is in
// "Checks on GitHub" in CONTRIBUTING.md.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { compiler, fingerprint, folders } from './rust.mjs'

const linux = 'ubuntu-24.04'
const systems = [linux, 'windows-latest', 'macos-latest']
const has = (file) => (name) => existsSync(`engines/${name}/${file}`)
const crates = readdirSync('engines').filter(has('Cargo.toml'))

/** GitHub starts nothing when only other files changed. So the list is in the workflow. */
const workflow = readFileSync('.github/workflows/check.yml', 'utf8').replaceAll('\r', '')
const paths = workflow.match(/^ {4}paths:\n((?: {6}.*\n)+)/m)
const rules = [...paths[1].matchAll(/^ {6}- '(!?)(.+)'$/gm)].map(([, not, glob]) => {
  const parts = glob.split('**').map((part) => part.replace(/[.+]/g, '\\$&').replaceAll('*', '[^/]*'))
  return { counts: !not, files: RegExp(`^${parts.join('.*')}$`) }
})
const counts = (file) => rules.findLast((rule) => rule.files.test(file))?.counts

/** A mistake in these could hide all others. */
const itself = /^\.github\/|^scripts\/(checks|rust)\.mjs$/
/**
 * The page, its texts and lists made from them come out the same on every system, and so do their
 * tests. The window in `apps/desktop` is built on each of them by "Try an update".
 */
const same = RegExp(
  [
    '^(apps|packages|tests|evals|docs)/',
    '^engines/(app/contracts|tools/tools)\\.json$',
    '^scripts/(contracts|cover|notes|notes-look|notices|picture|prepare-notes|publish|release|release-check|tools|ui|version|try-\\w+)\\.mjs$',
    '^scripts/source-control\\.sh$',
    '^tsconfig\\.json$',
  ].join('|'),
)
/** What the tests of a program read outside of its folder. */
const reads = { app: /^engines\/freehand\/|^packages\/i18n\/locales\/\w+\/result\.ts$/ }

/** The systems and the Rust programs to check after a change of these files. Without files, all. */
export function plan(files) {
  const changed = files?.filter(counts)
  if (!changed || changed.some((file) => itself.test(file))) return { systems, crates }
  const touches = (name) => {
    const own = [...folders(`engines/${name}`)].map((dir) => dir + '/')
    return changed.some((file) => own.some((dir) => file.startsWith(dir)) || reads[name]?.test(file))
  }
  const few = changed.length ? [linux] : []
  return {
    systems: changed.every((file) => same.test(file)) ? few : systems,
    crates: crates.filter(touches),
  }
}

/** The newest commit of a branch that passed. */
async function passed(branch) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env
  const workflow = branch === 'main' ? 'release.yml' : 'check.yml'
  const list = `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/actions/workflows/${workflow}/runs`
  const answer = await fetch(`${list}?status=success&per_page=50&branch=${encodeURIComponent(branch)}`, {
    headers: { authorization: `Bearer ${GITHUB_TOKEN}` },
  })
  if (!answer.ok) throw Error(`GitHub does not say what passed: ${answer.status}`)
  const { workflow_runs: runs } = await answer.json()
  // The branch of a fork can have the same name.
  return runs.find((run) => run.event !== 'pull_request')?.head_sha
}
/**
 * What is different from the last state that passed. The last push is not enough: its check may have
 * failed, or the next push has stopped it.
 */
async function changes() {
  const { GITHUB_EVENT_NAME, GITHUB_EVENT_PATH, GITHUB_REF_NAME } = process.env
  if (process.env.FULL_CHECK === 'true') return { why: 'Checking the release on all systems.' }
  if (GITHUB_EVENT_NAME === 'workflow_dispatch') return { why: 'Somebody asked for everything.' }
  try {
    const { pull_request: pull, repository } = JSON.parse(readFileSync(GITHUB_EVENT_PATH, 'utf8'))
    const base = pull
      ? pull.base.sha
      : ((await passed(GITHUB_REF_NAME)) ?? (await passed(repository.default_branch)))
    if (!base) return { why: 'Nothing has passed yet.' }
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 })
    git('fetch', '--quiet', '--depth=1', 'origin', base)
    // With the old name of a file too, when it has moved.
    const files = git('diff', '--name-only', '--no-renames', '-z', base, 'HEAD').split('\0')
    return { why: `Compared with ${base}.`, files: files.filter(Boolean) }
  } catch (error) {
    return { why: `Everything, because the changes are not known. ${error.message}` }
  }
}

const sum = (...parts) => createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 20)
const read = (file) => readFileSync(file, 'utf8')
/** The libraries that a program asks for. Our own version is in the same files and changes often. */
const wanted = (dir) =>
  read(`${dir}/Cargo.toml`).replace(/^version = .*$/m, '') +
  read(`${dir}/Cargo.lock`).replace(/(name = "fledgent[\w-]*"\r?\nversion = ).*/g, '$1')

/** Libraries without our own programs, which are compiled again anyway: a checkout has new dates. */
function libraries(name, target, dirs) {
  const start = `libraries-${name}-${sum(compiler())}-`
  const parts = ['.fingerprint', 'build', 'deps'].map((part) => `${target}/${part}`)
  return {
    path: [
      '~/.cargo/registry/index',
      '~/.cargo/registry/cache',
      ...parts.flatMap((part) => [`${part}/*`, `!${part}/fledgent*`, `!${part}/libfledgent*`]),
    ].join('\n'),
    key: start + sum(...dirs.map(wanted)),
    // With another compiler, nothing of it could be used, and it would only grow.
    start,
  }
}
/**
 * What is kept between two runs, for `actions/cache`. Finished programs are small and change with each
 * line of Rust. Libraries are large and change rarely, so they have a place of their own.
 */
export function caches(name) {
  const own = crates.map((crate) => `engines/${crate}`),
    shared = 'engines/scan/target'
  const made = ['python/parts.json', 'bash/parts.json', 'bash/profile'].map((file) => `engines/${file}`)
  const makers = ['python.mjs', 'bash.mjs', 'parts.mjs', 'library.py'].map((file) => `scripts/${file}`)
  return {
    // Only what was made of the downloads. They are needed again when that is out of date.
    parts: {
      path: 'engines/python/target/*-*\nengines/bash/target/*-*',
      key: `parts-${process.platform}-${process.arch}-${sum(...[...made, ...makers].map(read))}`,
    },
    programs: {
      path: `${shared}/release/built.json\n${shared}/release/fledgent-*`,
      key: `programs-${name}-${sum(...crates.filter(has('src/main.rs')).map(fingerprint))}`,
      start: `programs-${name}-`,
    },
    libraries: libraries(name, `${shared}/release`, own),
    tests: libraries(name, `${shared}/debug`, own),
    window: libraries(`window-${name}`, 'apps/desktop/src-tauri/target/release', [
      'apps/desktop/src-tauri',
    ]),
  }
}

/** Runs the Rust tests of these programs, or only compiles them with `--no-run`. */
function rust(args) {
  const named = args.filter((arg) => !arg.startsWith('-')),
    more = args.filter((arg) => arg.startsWith('-'))
  const cargo = (name, ...what) => {
    const place = ['--locked', '--manifest-path', `engines/${name}/Cargo.toml`]
    return spawnSync('cargo', [...what, ...place], { stdio: 'inherit' }).status === 0
  }
  const failed = (named.length ? named : crates).filter((name) => {
    console.log(`::group::${name}`)
    // The tests of the app use a small stand-in for a client.
    const good = (name !== 'app' || cargo(name, 'build', '--examples')) && cargo(name, 'test', ...more)
    console.log('::endgroup::')
    return !good
  })
  if (failed.length) throw Error(`Failed: ${failed.join(', ')}`)
}

const work = {
  async plan() {
    const { why, files } = await changes()
    const { systems, crates } = plan(files)
    const said = [
      why,
      `- **Systems:** ${systems.join(', ') || 'none, nothing that changed is checked'}`,
      `- **Rust tests:** ${crates.join(', ') || 'none'}`,
    ].join('\n')
    console.error(said)
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, said + '\n')
    console.log(`systems=${JSON.stringify(systems)}\ncrates=${crates.join(' ')}`)
  },
  caches([name]) {
    for (const [kind, cache] of Object.entries(caches(name)))
      console.log(`${kind}=${JSON.stringify(cache)}`)
  },
  rust,
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [what, ...args] = process.argv.slice(2)
  try {
    if (!work[what]) throw Error('plan, caches or rust')
    await work[what](args)
  } catch (error) {
    console.error('\n' + error.message)
    process.exitCode = 1
  }
}
