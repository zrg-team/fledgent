// What a project is connected to and what is no part of it. Only a connection says so.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { test } from 'node:test'
import { home, until } from './home.mjs'

const server = `require('net').createServer((s) => s.on('error', () => {}))
  .listen(0, '127.0.0.1', function () { console.log(this.address().port) })`
const client = `for (const port of process.argv.slice(2)) require('net').connect(+port, '127.0.0.1')
setInterval(() => {}, 1e6)`

test('A service is listed while a program of the project uses it, and says who does', async (t) => {
  const started = []
  // Before the folder they are in is deleted.
  t.after(() => started.forEach((x) => x.kill()))
  const w = await home(t)
  const run = (folder, file, ...args) => {
    const child = spawn(process.execPath, [file, ...args], {
      ...{ cwd: path.join(w.base, folder), env: w.env, windowsHide: true },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    started.push(child)
    return child
  }
  /** Resolves with the port that it was given. */
  const serve = (folder, file) =>
    new Promise((done) => run(folder, file).stdout.once('data', (text) => done(Number(text))))
  for (const name of ['shop/site.js', 'elsewhere/store.js', 'elsewhere/alone.js']) w.put(name, server)
  w.put('shop/work.js', client)
  const id = w.init('shop')
  w.start()
  const store = await serve('elsewhere', 'store.js')
  const site = await serve('shop', 'site.js')
  // Nobody of the project is connected to this one.
  await serve('elsewhere', 'alone.js')
  const work = run('shop', 'work.js', store, site)

  const look = async () => (await w.ask({ op: 'live', id })).services
  const found = await until(async () => {
    const services = await look()
    return services.length > 0 && services
  }, 'the service')
  // The server of the project itself is in the list of its programs.
  assert.deepEqual(
    found.map((s) => [s.id, s.host, s.port, s.program]),
    [[`localhost:${store}`, null, store, 'node store.js']],
  )
  assert.deepEqual(
    found[0].by.map((u) => [u.label.split(' ').slice(0, 2).join(' '), u.open, u.session]),
    [['node work.js', true, null]],
  )
  // It is still named for a moment, as tests open a connection and close it again.
  work.kill()
  await until(async () => (await look())[0]?.by[0].open === false, 'the end of the connection')
})
