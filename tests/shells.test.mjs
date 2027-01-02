// The terminals of Files: a real shell of this computer, in the folder of a project.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { home, until } from './home.mjs'

const windows = process.platform === 'win32'

test('a shell runs in the folder of its project until somebody ends it', async (t) => {
  const w = await home(t)
  const agent = w.init('shop')
  const other = w.init('blog')
  const root = fs.realpathSync(path.join(w.base, 'shop'))
  let window = w.start()
  const ask = (q) => window.ask(q)
  const shells = (agent) => ask({ op: 'terminalShells', agent })
  const size = { cols: 200, rows: 12 }
  const open = (shell, folder) => ask({ op: 'terminalShellStart', agent, shell, size, folder })
  const type = (id, text) => ask({ op: 'terminalWrite', id, text: text + '\r' })
  /** The screen starts again from its first row at any time, so only the newest words count. */
  const says = (id, what) =>
    until(async () => {
      const { text } = await ask({ op: 'terminalRead', id, from: 0, now: true })
      return stripVTControlCharacters(text).includes(what)
    }, what)

  const kinds = await ask({ op: 'terminalShellKinds' })
  for (const kind of kinds) assert.deepEqual(Object.keys(kind), ['id', 'name'])
  const names = windows ? ['cmd'] : ['bash', 'zsh', 'sh']
  const kind = kinds.find((x) => names.includes(x.id))
  assert.ok(kind, JSON.stringify(kinds))

  // Only what was found here can run, and never a program that the page names.
  const gone = await w.reply({ op: 'terminalShellStart', agent, shell: 'tcsh-9' })
  assert.equal(gone.message.code, 'shellNotFound')
  for (const shell of [process.execPath, 'cmd /c calc', ''])
    assert.equal((await w.reply({ op: 'terminalShellStart', agent, shell })).ok, false)

  const sub = w.dir('shop', '.test folder')
  await assert.rejects(open(kind.id, '../blog'))
  const started = [await open(kind.id), await open(kind.id, '.test folder')]
  try {
    const [first, second] = started
    const list = await shells(agent)
    assert.deepEqual(
      list.map(({ id, shell, name }) => ({ id, shell, name })),
      [
        { id: first, shell: kind.id, name: kind.name },
        { id: second, shell: kind.id, name: kind.name + ' 2' },
      ],
    )
    // It is no session of an agent, and no other project has it.
    assert.deepEqual(await ask({ op: 'terminalList' }), [])
    assert.deepEqual(await shells(other), [])

    // The answer is not what was typed, so an echo alone does not count.
    const variable = (name) => (windows ? `%${name}%` : `$${name}`)
    await type(first, `echo at:${windows ? '%CD%' : '$PWD'}:`)
    await says(first, `at:${root}:`)
    await type(second, `echo at:${windows ? '%CD%' : '$PWD'}:`)
    await says(second, `at:${sub}:`)
    // What runs in it must not take itself for an agent of the app.
    await type(first, `echo in:${variable('FLEDGENT_TERMINAL')}:`)
    await says(first, windows ? 'in:%FLEDGENT_TERMINAL%:' : 'in::')

    // It goes on without the app.
    window.child.stdin.end()
    await new Promise((done) => window.child.once('close', done))
    window = w.start()
    assert.equal((await shells(agent)).length, 2)
    await says(first, `at:${root}:`)

    await type(first, 'exit')
    await until(async () => (await shells(agent)).length === 1, 'the end of the first one')
    await ask({ op: 'terminalClose', id: second })
    assert.deepEqual(await shells(agent), [])
  } finally {
    for (const id of started) await w.reply({ op: 'terminalClose', id })
  }
})

test('a shell that cannot start stays in the list with what it says', async (t) => {
  const w = await home(t)
  const agent = w.init('shop')
  // On Windows this is Node under the name of PowerShell. It does not know how that is started.
  if (windows) fs.copyFileSync(process.execPath, path.join(w.dir('bin'), 'pwsh.exe'))
  else w.env.SHELL = w.put('bin/pwsh', '#!/bin/sh\necho "bad option"\nexit 9\n', 0o755)
  const { ask } = w.start()
  const id = await ask({ op: 'terminalShellStart', agent, shell: 'pwsh' })
  const [shell] = await until(async () => {
    const all = await ask({ op: 'terminalShells', agent })
    return all[0]?.ended && all
  }, 'its end')
  assert.deepEqual([shell.id, shell.ended.code], [id, 9])
  const { text } = await ask({ op: 'terminalRead', id, from: 0, now: true })
  assert.match(stripVTControlCharacters(text), /bad option/)
  await ask({ op: 'terminalClose', id })
  assert.deepEqual(await ask({ op: 'terminalShells', agent }), [])
})
