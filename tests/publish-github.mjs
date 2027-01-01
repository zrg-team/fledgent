// Loaded only in the child running publish.mjs. Git uses a real local origin.
// Pretend to be GitHub while the two checks appear at different times.
import child from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import timers from 'node:timers/promises'

const { spawnSync, execFileSync } = child
const reply = (stdout) => ({ status: 0, stdout, stderr: '' })
const check = (workflowName, conclusion = 'success') => ({
  workflowName,
  conclusion,
  status: 'completed',
  url: workflowName,
})
let seen = false,
  watched = false,
  dispatched = false,
  checked = false
child.spawnSync = (program, args, options) => {
  if (program === 'git' && args[0] === 'remote' && args[1] === 'get-url')
    return reply('https://github.com/zrg-team/fledgent.git')
  if (program !== 'gh') return spawnSync(program, args, options)
  const json = (value) => reply(JSON.stringify(value))
  if (args[0] === 'release' && args[1] === 'list') return json([])
  if (args.slice(0, 5).join(' ') === 'workflow run try-update.yml --ref main') {
    dispatched = true
    return reply('')
  }
  if (args.slice(0, 5).join(' ') === 'workflow run check.yml --ref main') {
    checked = true
    return reply('')
  }
  if (args[0] !== 'run' || args[1] !== 'list') throw Error(args.join(' '))
  if (args.includes('try-update.yml'))
    return json(dispatched ? [{ ...check('Try an update'), databaseId: 24 }] : [])
  if (args.includes('--workflow')) return json([check('Release')])
  if (!args.includes('--commit')) return json([])
  const head = execFileSync('git', ['rev-parse', 'origin/main'], { encoding: 'utf8' }).trim()
  if (args[args.indexOf('--commit') + 1] !== head) throw Error('Wrong commit')
  // Only the notes have changed, and GitHub starts nothing for them.
  if (process.env.QUIET && !checked) return json([])
  const first = watched
    ? check('Check Fledgent')
    : { ...check('Check Fledgent'), status: 'queued', databaseId: 14 }
  if (!seen) {
    seen = true
    return json([first])
  }
  if (process.env.TRIAL === 'missing') return json([first])
  if (process.env.TRIAL === 'moved')
    execFileSync('git', ['commit', '--allow-empty', '-m', 'A later change'])
  return json([first, check('Try an update', process.env.TRIAL === 'fail' ? 'failure' : 'success')])
}
child.execFileSync = (program, args, options) => {
  if (program !== 'gh') return execFileSync(program, args, options)
  if (args.slice(0, 3).join(' ') !== 'run watch 14' || !args.includes('--exit-status'))
    throw Error(args.join(' '))
  watched = true
}
timers.setTimeout = async () => {}
syncBuiltinESMExports()
