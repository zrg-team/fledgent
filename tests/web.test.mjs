import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'

async function load(path) {
  const result = await build({
    entryPoints: ['apps/web/src/' + path + '.ts'],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    define: { 'import.meta.url': JSON.stringify(import.meta.url) },
    write: false,
  })
  return import(
    'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
  )
}
const { selectDisk, rememberDisk } = await load('disk/select')
const { planCopy, frames, projectName } = await load('projects/transfer')
const { transport } = await load('runtime/http')

test('A new disk prefers OPFS. A saved disk never changes driver during an outage or upgrade', async () => {
  for (const [available, driver] of [
    [true, 'opfs'],
    [false, 'idb'],
  ]) {
    const data = new Map()
    const storage = { getItem: (key) => data.get(key) ?? null, setItem: (k, v) => data.set(k, v) }
    assert.equal(await selectDisk(storage, async () => available, assert.fail), driver)
    assert.equal(data.size, 0)
    rememberDisk(storage, driver)
    assert.equal(await selectDisk(storage, assert.fail, async (d) => d === driver), driver)
    await assert.rejects(
      selectDisk(storage, assert.fail, async () => false),
      /diskMissing/,
    )
    await assert.rejects(
      selectDisk(storage, assert.fail, async () => {
        throw Error('locked')
      }),
      /locked/,
    )
    assert.equal(await selectDisk(storage, assert.fail, async () => true), driver)
  }
})

function file(path, body = '') {
  const f = new File([body], path.split('/').at(-1))
  return Object.assign(f, { webkitRelativePath: path })
}
test('Files stream in relative order with exact lengths, an explicit commit and visible exclusions', async () => {
  const copy = planCopy([
    file('a/src/🍎.txt', 'café'),
    file('a/empty'),
    file('a/.env.local'),
    file('a/.git/config'),
    file('a/auth.json'),
  ])
  assert.deepEqual(copy.skipped, ['.env.local', '.git/config', 'auth.json'])
  const seen = []
  const bytes = Buffer.concat(
    await Array.fromAsync(frames(copy, new AbortController().signal, (n) => seen.push(n))),
  )
  let p = 0
  for (const [name, body] of [
    ['src/🍎.txt', 'café'],
    ['empty', ''],
  ]) {
    const n = bytes.readUInt32LE(p)
    assert.equal(bytes.readBigUInt64LE(p + 4), BigInt(Buffer.byteLength(body)))
    p += 12
    assert.equal(bytes.toString('utf8', p, p + n), name)
    p += n
    assert.equal(bytes.toString('utf8', p, p + Buffer.byteLength(body)), body)
    p += Buffer.byteLength(body)
  }
  assert.deepEqual(bytes.subarray(p), Buffer.alloc(4))
  assert.equal(seen.at(-1), 100)
})

test('Import cancellation or a short read never sends a commit', async () => {
  const job = new AbortController()
  const iterator = frames(planCopy([file('demo/a', 'test')]), job.signal, () => job.abort())
  assert.equal((await iterator.next()).value.length, 13)
  assert.equal((await iterator.next()).value.length, 4)
  await assert.rejects(iterator.next(), { name: 'AbortError' })
  const bad = { webkitRelativePath: 'demo/a', size: 5, stream: () => new Blob(['1']).stream() }
  await assert.rejects(
    Array.fromAsync(frames(planCopy([bad]), new AbortController().signal, () => {})),
    /changed/,
  )
})

test('Only one project can be imported or exported at a time and traversal is rejected', () => {
  for (const path of ['a', 'a/../outside', 'a/D:/win', 'a/a\\b', 'a//b', 'a/./b', '/home/secret']) {
    assert.throws(() => planCopy([file(path)]))
    assert.throws(() => projectName('/home/user/projects/' + path + '/..'))
  }
  assert.throws(() => planCopy([file('a/f'), file('b/f')]))
  assert.throws(() => planCopy([file('a/f'), file('a/f')]))
  assert.throws(() => planCopy([file('a/.ssh/key')]))
  assert.equal(projectName('/home/user/projects/cake'), 'cake')
  assert.throws(() => projectName('/home/user/.fledgent'))
})

test('Guest requests use loopback, the matching Origin, bearer and a byte-accurate body', async () => {
  let message = '',
    connected
  const vm = {
    async connect(port) {
      connected = port
      const decoder = new TextDecoder()
      const channel = new TransformStream()
      const w = channel.writable.getWriter()
      return {
        readable: channel.readable,
        writable: new WritableStream({
          async write(bytes) {
            message += decoder.decode(bytes, { stream: true })
            if (message.endsWith('{}'))
              await w.write(
                new TextEncoder().encode('HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n'),
              )
          },
          close: () => w.close().catch(() => {}),
        }),
      }
    },
  }
  const token = 'e'.repeat(64)
  for (const url of [
    'https://remote.invalid/#' + token,
    'http://localhost:80/#' + token,
    'http://127.0.0.1:1/#bad',
    'http://127.0.0.1:70000/#' + token,
  ]) {
    assert.throws(() => transport(vm, url))
  }
  const send = transport(vm, 'http://127.0.0.1:41532/#' + token)
  assert.equal((await send('/lock', '{}')).status, 204)
  assert.equal(connected, 41532)
  assert.match(
    message,
    /^POST \/lock HTTP\/1.1\r\nOrigin: http:\/\/127.0.0.1:41532\r\nHost: 127.0.0.1:41532\r\n/,
  )
  assert.match(message, /authorization: Bearer e{64}\r\n/i)
  assert.match(message, /Content-Length: 2\r\n/i)
})

test('The shared app and preview have no dependency on the web runtime or guest', async () => {
  const buildOptions = {
    entryPoints: ['apps/ui/src/main.tsx'],
    bundle: true,
    metafile: true,
    write: false,
    outdir: 'unused',
    define: { answersForm: '"test"' },
  }
  for (const format of ['esm', 'iife']) {
    const { metafile } = await build({ ...buildOptions, format, splitting: format === 'esm' })
    for (const input of Object.keys(metafile.inputs))
      assert.doesNotMatch(input, /apps\/web\/|node_modules\/unkernel\//)
  }
  assert.doesNotMatch(
    readFileSync('apps/ui/src/services/host.ts', 'utf8'),
    /unkernel|opencode|indexeddb|opfs/i,
  )
})
const { session, barriers } = await load('runtime/session')

test('Saves share a flush only when it started after the save. Failed disks can retry', async () => {
  const pending = []
  let failures = 0
  const flush = barriers(
    () => new Promise((done) => pending.push(done)),
    () => failures++,
    'disk full',
  )
  const first = flush()
  assert.equal(first, flush())
  await Promise.resolve()
  const later = flush()
  assert.notEqual(first, later)
  assert.equal(pending.length, 1)
  pending[0](true)
  await first
  await Promise.resolve()
  pending[1](false)
  await assert.rejects(later, /disk full/)
  assert.equal(failures, 1)
  const retry = flush()
  await Promise.resolve()
  pending[2](true)
  await retry
})

test('The files-only host rejects unavailable actions and persists writes and locks', async () => {
  const calls = []
  const guest = {
    vm: {
      async sync() {
        calls.push('sync')
        return true
      },
    },
    online: false,
    async request(path, body) {
      calls.push(JSON.parse(body).op ?? path)
      return Response.json({ ok: true })
    },
  }
  const host = session(guest, { offline: 'offline', preview: 'preview' }, assert.fail)
  for (const op of ['terminalStart', 'terminalGet'])
    await assert.rejects(host.request({ op }), /offline/)
  for (const op of ['previewOpen', 'previewShow', 'previewRun'])
    await assert.rejects(host.request({ op }), /preview/)
  assert.deepEqual(await (await host.request({ op: 'previewStill' })).json(), { ok: true, data: null })
  for (const op of ['list', 'filesSave', 'filesOpen', 'filesManage']) await host.request({ op })
  await host.lock()
  assert.deepEqual(calls, [
    'list',
    'filesSave',
    'sync',
    'filesOpen',
    'filesManage',
    'sync',
    '/lock',
    'sync',
  ])
})

test('Small files share writes and the copy is published only after successful exit and sync', async () => {
  const { transfers } = await load('projects/transfer')
  const sent = []
  let state = 0,
    syncs = 0
  const stream = (body) => new Response(body).body
  const copy = planCopy(Array.from({ length: 500 }, (_, i) => file('demo/file' + i, 'text')))
  const service = transfers({
    vm: {
      async spawn(path, args) {
        assert.deepEqual(args, ['import', 'demo'])
        return {
          stdin: new WritableStream({ write: (b) => sent.push(b) }),
          stdout: stream('/home/user/projects/demo-x\n'),
          stderr: stream('full'),
          ended: Promise.resolve({ type: 'exit', code: state }),
        }
      },
    },
    bin: '/bin',
    async sync() {
      syncs++
    },
  })
  const run = () => service.importCopy(copy, new AbortController().signal, () => {})
  assert.equal(await run(), '/home/user/projects/demo-x')
  assert.equal(sent.length, 1)
  assert.deepEqual(
    Buffer.from(sent[0]),
    Buffer.concat(await Array.fromAsync(frames(copy, new AbortController().signal, () => {}))),
  )
  state = 1
  await assert.rejects(run(), /full/)
  assert.equal(syncs, 1)
})
