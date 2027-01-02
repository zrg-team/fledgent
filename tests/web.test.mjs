import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { python } from './python.mjs'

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
const { selectDisk, rememberDisk, checkMount, waitForDisk, openWorkspace, indexedDBOnly } =
  await load('disk/select')
const { planCopy, frames, projectName } = await load('projects/transfer')
const { transport } = await load('runtime/http')
const { published } = await load('runtime/packages')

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

test('Unkernel temporary disks never reach project services, and only busy mounts retry', async (t) => {
  const busy = {
    persistent: false,
    notice: 'kwdisk:test is in use (open in another tab or worker); this tab uses memory',
  }
  const permanent = { persistent: true, backend: 'opfs' }
  assert.throws(() => checkMount([busy], 'opfs'), /diskLocked/)
  assert.throws(() => checkMount([{ ...permanent, detached: true }], 'opfs'), /diskMissing/)
  assert.throws(() => checkMount([permanent], 'idb'), /diskMissing/)
  assert.throws(
    () => checkMount([{ persistent: false, notice: 'permission denied' }], 'opfs'),
    /diskMissing/,
  )
  await assert.rejects(
    waitForDisk(async () => {
      throw Error('diskMissing')
    }, assert.fail),
    /diskMissing/,
  )
  let tries = 0,
    notices = 0
  await waitForDisk(
    async () => {
      checkMount([++tries === 1 ? busy : permanent], 'opfs')
    },
    () => notices++,
  )
  assert.equal(tries, 2)
  assert.equal(notices, 1)
  // Simulate a slow mount without waiting for the browser's timeout.
  const start = Date.now()
  t.mock.method(Date, 'now', () => start + 13000 * (tries - 2))
  await assert.rejects(
    waitForDisk(async () => {
      tries++
      throw Object.assign(Error('worker'), { name: 'DiskInUseError' })
    }, assert.fail),
    /diskLocked/,
  )
  assert.equal(tries, 3)
})

test('Explicit IndexedDB mode bypasses OPFS and preserves the original driver', async () => {
  const data = new Map()
  const storage = { getItem: (key) => data.get(key) ?? null, setItem: (k, v) => data.set(k, v) }
  rememberDisk(storage, 'opfs')
  const open = (info, mount) =>
    openWorkspace(
      storage,
      indexedDBOnly('?storage=idb'),
      assert.fail,
      info,
      mount,
      assert.fail,
      assert.fail,
    )
  const disk = await open(assert.fail, async (driver) => driver)
  assert.equal(disk.vm, 'idb')
  assert.equal(disk.separate, true)
  rememberDisk(storage, disk.backend, disk.separate)
  assert.equal(await selectDisk(storage, assert.fail, async () => true), 'opfs')
  await assert.rejects(
    open(async (driver) => {
      assert.equal(driver, 'idb')
      return { exists: false, complete: false }
    }, assert.fail),
    /diskMissing/,
  )
  assert.equal(indexedDBOnly('?storage=oops'), false)
})

test('A failed first mount only falls back for a new disk and a storage failure', async () => {
  const storage = { getItem: () => null, setItem: assert.fail }
  const open = (prior, error) =>
    openWorkspace(
      storage,
      false,
      async () => true,
      async () => prior,
      async (driver) => {
        if (driver === 'opfs') throw Error(error)
        return driver
      },
      assert.fail,
      () => {},
    )
  const fresh = { exists: false, complete: false }
  const disk = await open(fresh, 'diskLocked')
  assert.equal(disk.backend, 'idb')
  assert.equal(disk.separate, false)
  await assert.rejects(open(fresh, 'backend'), /backend/)
  await assert.rejects(open({ exists: true, complete: true }, 'diskMissing'), /diskMissing/)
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
  // What people keep in their project goes along, and the data of Fledgent itself does not.
  const own = ['instructions.md', 'rules.md', 'project.json', 'skills/tea/SKILL.md']
  const shared = planCopy(
    [...own, 'agents.db', 'learned.json', 'skills/tea/.env', 'projects/a/files/rules.md'].map((x) =>
      file('a/.fledgent/' + x),
    ),
  )
  assert.deepEqual(
    [...shared.items.keys()],
    own.map((x) => '.fledgent/' + x),
  )
  assert.equal(shared.skipped.length, 4)
  assert.deepEqual(planCopy([file('a/x'), file('a/b/.fledgent/rules.md')]).skipped, [
    'b/.fledgent/rules.md',
  ])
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

const { provider, forward, relay } = await load('runtime/provider')

test('OpenCode accounts use a credential-free Wisp address, with insecure connections limited to loopback', () => {
  for (const address of ['wss://relay.example/wisp/', 'ws://localhost:8080/', 'ws://[::1]:8080/'])
    assert.deepEqual(relay(address), { relay: address })
  for (const address of [
    'https://provider.example',
    'ws://relay.example',
    'ws://localhost.example',
    'wss://user:pwd@relay.example',
    'wss://relay.example/?token=x',
    'wss://relay.example/#x',
  ])
    assert.throws(() => relay(address))
})

test('Browser Fetch accepts only an explicit credential-free destination and model', () => {
  assert.deepEqual(provider('http://127.0.0.1:11434/v1/', 'qwen3:8b'), {
    base: 'http://127.0.0.1:11434/v1',
    model: 'qwen3:8b',
  })
  assert.equal(provider('https://provider.example/v1', 'org/model').model, 'org/model')
  for (const url of [
    'http://example.com',
    'https://secret@example.com',
    'https://example.com/?token=secret',
    'https://example.com/#fragment',
    'file:///etc',
    'http://localhost.example',
  ])
    assert.throws(() => provider(url, 'known'))
  for (const model of ['', 'a b', 'bad\nmodel', 'a'.repeat(201)])
    assert.throws(() => provider('https://example.org', model))
})

test('The bridge streams chat only, strips transport credentials and reports CORS failures', async (t) => {
  const target = provider('https://test.invalid/v1', 'tiny')
  const chat = { model: 'tiny', messages: [{ role: 'user', content: 'Tiếng Việt' }], stream: true }
  async function send(body) {
    const parts = []
    const bytes = new TextEncoder().encode(body)
    await forward(
      {
        closed: new Promise(() => {}),
        readable: new ReadableStream({
          start(c) {
            for (const byte of bytes) c.enqueue(Uint8Array.of(byte))
            c.close()
          },
        }),
        writable: new WritableStream({
          write(chunk) {
            parts.push(Buffer.from(chunk))
          },
        }),
      },
      target,
    )
    return Buffer.concat(parts).toString()
  }
  const request = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response('data: result\n\n', {
        headers: { 'content-type': 'text/event-stream; charset=utf-8' },
      }),
  )
  for (const invalid of ['{', '{"model":"other","messages":[]}', '{"url":"https://wrong/"}'])
    assert.match(await send(invalid), /^HTTP\/1.0 502/)
  assert.equal(request.mock.callCount(), 0)
  assert.match(await send(JSON.stringify(chat)), /Content-Type: text\/event-stream\r\n\r\ndata: result/)
  const [url, init] = request.mock.calls[0].arguments
  assert.equal(url, target.base + '/chat/completions')
  assert.deepEqual(JSON.parse(init.body), chat)
  assert.deepEqual(init.headers, { 'Content-Type': 'application/json' })
  assert.equal(init.credentials, 'omit')
  assert.equal(init.redirect, 'error')
  request.mock.mockImplementation(async () => {
    throw Error('blocked')
  })
  assert.match(await send(JSON.stringify(chat)), /^HTTP\/1.0 502/)
})

const { checkRelay, relayChoices } = await load('runtime/relays')

test('Hosted connections work without localhost and keep the demo local', () => {
  const hosted = new URL('https://app.example/')
  const local = new URL('http://127.0.0.1:4173/')
  const names = { builtIn: 'Preview', freeDemo: 'Demo', siteRelay: 'Site', customRelay: 'Saved' }
  const choices = relayChoices(hosted, '', undefined, names)
  assert.ok(choices.length >= 4)
  assert.ok(choices.every((c) => c.address.startsWith('wss://') && c.name !== 'Demo'))
  const current = 'wss://saved.example/'
  const options = relayChoices(hosted, choices[0].address, current, names)
  assert.equal(options.length, choices.length + 1)
  assert.equal(options.filter((c) => c.address === current).length, 1)
  const preview = relayChoices(local, '', undefined, names)
  assert.ok(preview.some((c) => c.name === 'Demo'))
  assert.ok(preview.some((c) => c.address === 'ws://127.0.0.1:4173/wisp/'))
})

test('Relay checks close their sockets on failure, timeout, and cancellation', async (t) => {
  const original = globalThis.WebSocket
  t.after(() => {
    globalThis.WebSocket = original
  })
  const sockets = []
  globalThis.WebSocket = class {
    constructor() {
      sockets.push(this)
    }
    close() {
      this.closed = true
    }
  }
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const controller = new AbortController()
  const check = () => checkRelay('wss://relay.example/', controller.signal)
  const first = check()
  sockets[0].onerror()
  assert.equal(await first, null)
  const second = check()
  t.mock.timers.tick(10001)
  assert.equal(await second, null)
  const third = check()
  controller.abort()
  assert.equal(await third, null)
  assert.equal(await check(), null)
  assert.equal(sockets.length, 3)
  assert.ok(sockets.every((s) => s.closed && s.onmessage === null))
})

test('Visitors only download again what has changed', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'web-pack-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const build = (name, text, time) => {
    const dir = path.join(root, name)
    mkdirSync(dir + '/lib', { recursive: true })
    for (const file of ['run', 'lib/b', 'lib/a']) {
      writeFileSync(path.join(dir, file), text + file)
      utimesSync(path.join(dir, file), time, time)
    }
    chmodSync(dir + '/run', time % 2 ? 0o755 : 0o644)
    const file = path.join(dir, 'tools.tgz')
    execFileSync(python, ['-IB', 'engines/web/pack.py', file, dir, 'run', 'lib'])
    return readFileSync(file)
  }
  const first = build('first', 'same', 1e9 + 1)
  assert.deepEqual(build('second', 'same', 1.5e9), first)
  assert.notDeepEqual(build('third', 'new', 1e9 + 1), first)
})

test('A download has the address of its content, below the folder of the site', (t) => {
  globalThis.location = { href: 'https://example.github.io/fledgent/app/?storage=idb' }
  t.after(() => delete globalThis.location)
  assert.equal(
    published('go.tgz', 'ab'.repeat(32)),
    'https://example.github.io/fledgent/app/files/' + 'ab'.repeat(8) + '/go.tgz',
  )
  for (const hash of [undefined, '', '../'.repeat(22)]) assert.throws(() => published('go.tgz', hash))
})
