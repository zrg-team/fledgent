// Loaded only in the child running publish.mjs. Git uses a real local origin, and this pretends to be
// GitHub. TRIAL says how its checks end.
import child from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import timers from 'node:timers/promises'

const { spawnSync } = child
const { TRIAL, QUIET } = process.env
const reply = (stdout) => ({ status: 0, stdout, stderr: '' })
const json = (value) => reply(JSON.stringify(value))
const files = {
  'try-update.yml': 'Try an update',
  'check.yml': 'Check Fledgent',
  'release.yml': 'Release',
}
const names = Object.values(files)
const listed = (name) => ({ workflowName: name, databaseId: names.indexOf(name) + 1, url: name })
/** Those that somebody has started by hand. */
const started = new Set()
/** How often each run was looked at, and which attempt it is. */
const looks = {},
  attempts = {}
let lists = 0

function view(name) {
  looks[name] = (looks[name] ?? 0) + 1
  const attempt = attempts[name] ?? 1
  const said = (conclusion, steps = [{}]) =>
    json({
      ...{ status: 'completed', attempt, conclusion },
      jobs: [
        { name: 'one', conclusion: 'success', steps: [{}] },
        { name: 'two', conclusion, steps },
      ],
    })
  if (TRIAL === 'offline' && looks[name] === 2) return { status: 1, stdout: '', stderr: 'No network' }
  // It was over before the command began.
  if (name === 'Try an update' && TRIAL === 'failed-before' && attempt === 1) return said('failure')
  if (looks[name] < 3) return json({ status: 'in_progress', conclusion: '', attempt, jobs: [] })
  if (name === 'Check Fledgent') {
    if (TRIAL === 'fail') return said('failure')
    if (TRIAL === 'cancelled') return said('cancelled')
    if (TRIAL === 'no-machine' && attempt < 3) return said('cancelled', [])
  }
  return said('success')
}
child.spawnSync = (program, args, options) => {
  if (program === 'git' && args[0] === 'remote' && args[1] === 'get-url')
    return reply('https://github.com/zrg-team/fledgent.git')
  if (program !== 'gh') return spawnSync(program, args, options)
  const [group, action, what] = args
  const git = (...args) => spawnSync('git', args, { encoding: 'utf8' }).stdout.trim()
  if (group === 'release' && action === 'view') return json({ assets: [{ name: 'app', size: 1e6 }] })
  if (group === 'release' && action === 'list') {
    if (!args.includes('--exclude-drafts')) throw Error('A draft is not online')
    // The version is online as soon as its build has passed.
    const online = looks.Release || TRIAL === 'online'
    return json(online ? [{ tagName: 'v1.1.0' }] : [{ tagName: 'v1.0.0' }])
  }
  if (group === 'workflow' && action === 'run') {
    if (!args.join(' ').includes('--ref main')) throw Error(args.join(' '))
    if (TRIAL !== 'missing') started.add(files[what])
    return reply('')
  }
  if (group === 'run' && action === 'view') return view(names[what - 1])
  if (group === 'run' && action === 'rerun') {
    if (!args.includes('--failed')) throw Error('Jobs that passed need no other try')
    const name = names[what - 1]
    attempts[name] = (attempts[name] ?? 1) + 1
    looks[name] = 0
    return reply('')
  }
  if (group !== 'run' || action !== 'list') throw Error(args.join(' '))
  const workflow = files[args[args.indexOf('--workflow') + 1]]
  if (workflow === 'Release') return json([listed(workflow)])
  if (workflow) return json(started.has(workflow) ? [listed(workflow)] : [])
  if (args[args.indexOf('--commit') + 1] !== git('rev-parse', 'origin/main')) throw Error('Wrong commit')
  if (TRIAL === 'moved') git('commit', '--allow-empty', '-m', 'A later change')
  // Only the notes have changed, and GitHub starts nothing for them.
  if (QUIET) return json([...started].map(listed))
  // The second one appears a moment later.
  const both = lists++ && TRIAL !== 'missing'
  return json([listed('Check Fledgent'), ...(both ? [listed('Try an update')] : [])])
}
timers.setTimeout = async () => {}
syncBuiltinESMExports()
