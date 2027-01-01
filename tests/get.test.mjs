// A computer without any client: one is installed the way its maker says, and somebody signs in with it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { home } from './home.mjs'
import { maker } from './maker.mjs'

test('the first client is installed, and somebody signs in with it', async (t) => {
  const w = await home(t)
  const connect = maker(w)
  await w.start()
  const ask = async (q) => {
    const said = await w.reply(q)
    assert.equal(said.ok, true, JSON.stringify(said))
    return said.data
  }
  /** What a terminal says until its end, or until this. */
  async function read(id, until) {
    let text = '',
      from = 0
    for (;;) {
      const part = await ask({ op: 'terminalRead', id, from })
      text += part.text
      from = part.to
      if (part.ended || (until && text.includes(until))) return text
    }
  }
  const size = { cols: 100, rows: 20 },
    get = { op: 'terminalGet', client: 'opencode', size }
  const before = await ask({ op: 'machine' })
  assert.equal(before.client, undefined)
  assert.ok(Object.values(before.clients).every((here) => !here))

  // Nothing is there yet that could be asked.
  const early = await w.reply({ op: 'signedIn', client: 'opencode' })
  assert.equal(early.message.code, 'clientNotFound')

  const failed = await ask(get)
  assert.match(await read(failed), /No network/)
  assert.equal((await ask({ op: 'machine' })).clients.opencode, false)
  await ask({ op: 'terminalClose', id: failed })

  connect()
  const installed = await ask(get)
  assert.match(await read(installed), /It is installed/)
  // The app was started before there was such a folder.
  const after = await ask({ op: 'machine' })
  assert.deepEqual([after.client, after.clients.opencode], ['opencode', true])
  assert.equal(await ask({ op: 'signedIn', client: 'opencode' }), false)

  // The same for a terminal of the user, which does not know the new folder.
  const line = await ask({ op: 'signInLine', client: 'opencode', service: 'other' })
  assert.match(line, /^\S+[\\/]\.opencode[\\/]bin[\\/]opencode(\.cmd)? auth login$/)

  const login = await ask({ ...get, service: 'other' })
  await read(login, 'Press Enter')
  // It belongs to no project, so no list of sessions has it.
  assert.deepEqual(await ask({ op: 'terminalList' }), [])
  await ask({ op: 'terminalWrite', id: login, text: '\r' })
  assert.match(await read(login), /Signed in/)
  // Only yes or no, and nothing about the account.
  assert.equal(await ask({ op: 'signedIn', client: 'opencode' }), true)
  for (const id of [installed, login]) await ask({ op: 'terminalClose', id })
})

test('each account says more about itself in every language, and its page belongs to the maker', async () => {
  const contents =
    "export * from '@fledgent/contracts/get'; export { catalogs } from './packages/i18n/catalogs.ts'"
  const { outputFiles } = await build({
    stdin: { contents, resolveDir: '.', loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
  })
  const code = Buffer.from(outputFiles[0].contents).toString('base64')
  const { getFacts, catalogs } = await import('data:text/javascript;base64,' + code)
  for (const [client, get] of Object.entries(getFacts)) {
    for (const page of [get.page, get.site]) assert.match(page, /^https:\/\//)
    for (const command of Object.values(get.install)) assert.match(command, /https:\/\/\S+/)
    for (const dir of Object.values(get.folder)) assert.match(dir, /^\{(home|local)\}\/./)
    for (const { id } of get.services)
      for (const [locale, { messages }] of Object.entries(catalogs))
        assert.ok(messages[client]['get_' + id], [locale, client, id].join(' '))
  }
})

test('only what a client names itself can run', async (t) => {
  const w = await home(t)
  await w.start()
  const code = async (q) => (await w.reply(q)).message?.code
  assert.equal(await code({ op: 'terminalGet', client: 'opencode', service: '--help' }), 'invalidInput')
  assert.equal(await code({ op: 'terminalGet', client: 'nobody' }), 'invalidInput')
  assert.equal(await code({ op: 'terminalGet', client: 'opencode', command: 'whoami' }), 'invalidInput')
  assert.equal(await code({ op: 'signedIn', client: 'nobody' }), 'invalidInput')
  for (const service of ['--help', '; whoami', undefined])
    assert.equal(await code({ op: 'signInLine', client: 'opencode', service }), 'invalidInput')
})
