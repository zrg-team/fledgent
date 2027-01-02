// The release shortcut uses a real file-only Git remote and must never call gh.
// Only the readiness check on GitHub and the separate manual update trial use it.
import child from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import timers from 'node:timers/promises'

const { spawnSync, execFileSync } = child
const { TRIAL } = process.env
const reply = (stdout) => ({ status: 0, stdout, stderr: '' })
const json = (value) => reply(JSON.stringify(value))

child.execFileSync = (program, args, options) => {
  if (program !== 'gh') return execFileSync(program, args, options)
  if (
    TRIAL !== 'gate' ||
    args[0] !== 'release' ||
    args[1] !== 'list' ||
    !args.includes('--exclude-drafts') ||
    !args.includes('--exclude-pre-releases')
  )
    throw Error('Unexpected gh command: ' + args.join(' '))
  return JSON.stringify(process.env.LATEST ? [{ tagName: process.env.LATEST }] : [])
}

let started = false
child.spawnSync = (program, args, options) => {
  if (program === 'git' && args[0] === 'remote' && args[1] === 'get-url')
    return reply('https://github.com/zrg-team/fledgent.git')
  if (program !== 'gh') return spawnSync(program, args, options)
  if (TRIAL !== 'try') throw Error('The release shortcut must not call gh')
  const [group, action, what] = args
  if (group === 'workflow' && action === 'run' && what === 'try-update.yml') {
    if (!args.join(' ').includes('--ref main')) throw Error(args.join(' '))
    started = true
    return reply('')
  }
  if (group === 'run' && action === 'list')
    return json(started ? [{ workflowName: 'Try an update', databaseId: 1, url: 'trial' }] : [])
  if (group === 'run' && action === 'view')
    return json({
      status: 'completed',
      conclusion: 'success',
      attempt: 1,
      jobs: [{ name: 'trial', conclusion: 'success' }],
    })
  throw Error(args.join(' '))
}
timers.setTimeout = async () => {}
syncBuiltinESMExports()
