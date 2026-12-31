// Results: what an agent made is listed and shown on a server that only this computer reaches.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { get, request } from 'node:http'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'
import { program, remove } from './program.mjs'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)
/** The app with an empty home folder and one agent. `files` are in its project. */
async function setup(t, files) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'ra-preview-')))
  const dir = (name) => {
    fs.mkdirSync(path.join(base, name), { recursive: true })
    return path.join(base, name)
  }
  const root = dir('project')
  const put = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), text)
  }
  for (const [name, text] of Object.entries(files)) put(name, text)
  const env = {
    ...process.env,
    HOME: dir('home'),
    USERPROFILE: dir('home'),
    FLEDGENT_HOME: dir('db'),
    CLAUDE_CONFIG_DIR: dir('home/.claude'),
    CODEX_HOME: dir('home/.codex'),
    XDG_CONFIG_HOME: dir('home/.config'),
    OPENCODE_DB: path.join(base, 'opencode.db'),
    npm_config_update_notifier: 'false',
    NODE_NO_WARNINGS: '1',
  }
  const app = spawn(program, ['--session'], { env })
  const waiting = new Map()
  createInterface({ input: app.stdout }).on('line', (line) => {
    const { call, reply } = JSON.parse(line)
    waiting.get(call)(reply)
  })
  t.after(async () => {
    app.stdin.end()
    await new Promise((resolve) => (app.exitCode === null ? app.on('exit', resolve) : resolve()))
    remove(base)
  })
  let calls = 0
  const rpc = (message) =>
    new Promise((resolve) => {
      const call = calls++
      waiting.set(call, resolve)
      app.stdin.write(JSON.stringify({ call, message }) + '\n')
    })
  const made = await rpc({ op: 'create', name: 'pages', root, client: 'claude' })
  assert.ok(made.ok, JSON.stringify(made))
  const { id } = made.data.agents[0]
  const ask = async (op, more = {}) => {
    const reply = await rpc({ op, id, ...more })
    return reply.ok ? reply.data : { failed: reply.message?.code ?? reply.error }
  }
  return { ask, put, root, base, app, open: (path) => ask('previewOpen', { path }) }
}
/** One answer, with its text. `fetch` can not set the host. */
function load(url, headers = {}, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = request(url, { headers, method }, (res) => {
      const parts = []
      res.on('data', (x) => parts.push(x))
      res.on('end', () => {
        const body = Buffer.concat(parts)
        resolve({ code: res.statusCode, headers: res.headers, body, text: body.toString() })
      })
    })
    req.on('error', reject)
    req.end()
  })
}
const page = (title, more = '') =>
  `<!doctype html><html><head><title>${title}</title>${more}</head><body><h1>${title}</h1></body></html>`

test('results are listed by age, and a page is shown with its files', async (t) => {
  const { ask, open, put, root } = await setup(t, {
    'site/index.html': page('Bakery &amp; Co', '<link rel="stylesheet" href="/style.css">'),
    'site/style.css': 'h1 { color: teal }',
    'site/photo.png': png,
    'notes/plan.md': '# Plan\n\nBake **bread**.',
    '.env': 'SECRET=1',
    'node_modules/x/index.html': page('Not mine'),
    'data.sqlite': 'secret',
  })
  const old = new Date(Date.now() - 9e6)
  fs.utimesSync(path.join(root, 'notes/plan.md'), old, old)
  const list = await ask('previewList')
  assert.equal(list.files.at(-1).path, 'notes/plan.md')
  assert.deepEqual(list.files.map((x) => x.path).sort(), [
    'notes/plan.md',
    'site/index.html',
    'site/photo.png',
  ])
  assert.equal(list.files.find((x) => x.kind === 'page').title, 'Bakery & Co')
  assert.equal(list.site, null)

  const url = await open('site/index.html')
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/site\/index\.html$/)
  const { origin } = new URL(url)
  const shown = await load(url)
  assert.equal(shown.code, 200)
  assert.match(shown.text, /<head><script src="\/__fledgent\/review\.js"><\/script>/)
  assert.match(shown.headers['content-security-policy'], /^frame-ancestors http:\/\/127\.0\.0\.1:\*/)
  // The file itself has no trace of it.
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'site/index.html'), 'utf8'), /fledgent/)
  // The page counts from its own folder, as it does on the web later.
  assert.match((await load(origin + '/style.css')).text, /teal/)
  assert.match((await load(origin + '/__fledgent/review.js')).text, /EventSource/)
  assert.equal((await load(origin + '/site')).headers.location, '/site/')
  assert.equal((await load(origin + '/site/')).code, 200)

  // What is hidden or no part of a page is never given out.
  for (const name of [
    '/.env',
    '/data.sqlite',
    '/../db/fledgent.db',
    '/site/%2e%2e/.env',
    '/%zz',
    '/site/index.html::$DATA',
  ])
    assert.ok((await load(origin + name)).code >= 400, name)
  // Another website that points its name at this computer gets nothing.
  assert.equal((await load(url, { host: 'evil.example' })).code, 403)
  assert.equal((await load(url, {}, 'POST')).code, 405)
  assert.deepEqual(await open('.env'), { failed: 'resultGone' })
  assert.deepEqual(await open('data.sqlite'), { failed: 'resultGone' })
  assert.deepEqual(await open('../db'), { failed: 'resultGone' })
  assert.deepEqual(await ask('previewShow', { path: 'data.sqlite', where: 'program' }), {
    failed: 'resultGone',
  })

  // Other kinds have a page of Fledgent around them.
  const plan = await load(await open('notes/plan.md'))
  assert.match(plan.text, /<h1 id="plan">Plan<\/h1>/)
  assert.match(plan.text, /<strong>bread<\/strong>/)
  put('notes/bad.md', '# <img src=x onerror=alert(1)>')
  assert.doesNotMatch((await load(await open('notes/bad.md'))).text, /onerror|alert\(1\)/)

  // A 3D file is drawn by a script that no other page loads. For some formats there is no view.
  put('models/cup.stl', 'solid cup\nendsolid cup')
  put('models/cup.step', 'ISO-10303-21;')
  const cup = await load(await open('models/cup.stl'))
  // A STEP model is readable text but still needs an external model viewer.
  const linked = await ask('filesOpen', { path: 'models/cup.step' })
  assert.equal(linked.kind, 'file')
  assert.equal(linked.external, true)
  assert.match(
    cup.text,
    /<canvas[^>]* data-src="\/models\/cup\.stl" data-end="stl" data-empty="[^"]+" data-unreadable="[^"]+">/,
  )
  assert.match(cup.text, /<script src="\/__fledgent\/model\.js">/)
  assert.doesNotMatch(plan.text, /model\.js/)
  const script = await load(origin + '/__fledgent/model.js')
  assert.match(script.headers['content-type'], /javascript/)
  assert.ok(script.body.length > 1e5)
  assert.equal((await load(origin + '/models/cup.stl')).code, 200)
  assert.deepEqual(await open('models/cup.step'), { failed: 'resultGone' })
})

test('Markdown links and images start at the document folder in both preview routes', async (t) => {
  const { ask, open } = await setup(t, {
    'docs/start/readme.md': [
      '<div align="center">',
      '',
      '<img src="../logo.png" width="88">',
      '',
      '[**Guide**](../User%20Guide.md#quick-start) · [Code](../../src/code.ts)',
      '',
      '</div>',
    ].join('\n'),
    'docs/User Guide.md': '## Quick start\n\n![Logo](./logo.png)\n\n[Home](/index.html)',
    'docs/logo.png': png,
    'src/code.ts': 'private',
    'index.html': page('Home'),
  })
  const url = await open('docs/start/readme.md')
  const still = await ask('previewStill', { path: 'docs/start/readme.md' })
  for (const address of [url, still]) {
    const { text } = await load(address)
    assert.match(text, /<div align="center">/)
    assert.match(text, /src="\/docs\/logo.png"/)
    assert.match(text, /<strong>Guide<\/strong><\/a>/)
    const guide = new URL(text.match(/href="([^"]+\.md#quick-start)"/)[1], address)
    const next = await load(guide)
    assert.match(next.text, /<h2 id="quick-start">Quick start<\/h2>/)
    assert.match(next.text, /href="\/index.html"/)
    const logo = new URL(next.text.match(/<img src="([^"]+)"/)[1], guide)
    assert.deepEqual((await load(logo)).body, png)
    // Only Files can read the source of the project.
    const code = new URL(text.match(/href="([^"]+code\.ts)"/)[1], address)
    assert.equal((await load(code)).code, 404)
  }
})

test('a project folder that is gone is not opened', async (t) => {
  const { ask, root } = await setup(t, { 'index.html': page('Home') })
  fs.rmSync(root, { recursive: true })
  assert.deepEqual(await ask('previewShow', { path: '', where: 'folder' }), {
    failed: 'folderUnavailable',
  })
})

test('a session has only its own files, and their code can be read', async (t) => {
  const { ask, put, base, open } = await setup(t, { 'videos/tilda/old.png': png, 'src/theirs.ts': '1' })
  const { origin } = new URL(await open('videos/tilda/old.png'))
  const now = Date.now()
  const line = (seconds, type, part) =>
    JSON.stringify({
      ...{ type, timestamp: new Date(now + seconds * 1000).toISOString() },
      message: { content: [part] },
    })
  const call = (seconds, id, name, input) =>
    line(seconds, 'assistant', { type: 'tool_use', id, name, input })
  const answer = (seconds, id) =>
    line(seconds, 'user', { type: 'tool_result', tool_use_id: id, content: '' })
  for (const [name, text] of [
    ['src/basket.ts', 'export const free = 25\r\n'],
    ['src/theirs.ts', '2'],
    ['videos/tilda/tilda.mp4', 'film'],
    ['videos/other/other.mp4', 'film'],
    ['.env', 'SECRET=1'],
    ['src/raw.py', Buffer.from([1, 0, 2])],
  ])
    put(name, text)
  const log = path.join(base, 'home/.claude/projects/x/s-1.jsonl')
  fs.mkdirSync(path.dirname(log), { recursive: true })
  fs.writeFileSync(
    log,
    [
      line(-2, 'user', { type: 'text', text: 'Make a film' }),
      call(-1, 'a', 'Write', { file_path: 'src/basket.ts' }),
      answer(1, 'a'),
      call(1, 'b', 'Read', { file_path: 'src/theirs.ts' }),
      answer(2, 'b'),
      line(3, 'assistant', { type: 'text', text: 'It is in `videos/tilda`.' }),
      '',
    ].join('\n'),
  )
  const session = { client: 'claude', key: 's-1' }
  const list = await ask('previewList', { session })
  // The picture was there before the session, but it has the time of this test.
  const made = list.files.filter((x) => !x.path.endsWith('.png')).map((x) => [x.kind, x.path])
  assert.deepEqual(made, [
    ['video', 'videos/tilda/tilda.mp4'],
    ['code', 'src/basket.ts'],
  ])
  assert.deepEqual((await ask('previewList', { session: { client: 'codex', key: 's-1' } })).files, [])
  assert.ok((await ask('previewList', { session: { client: 'claude', key: '../s-1' } })).failed)
  // The whole project is still listed without its code.
  assert.ok((await ask('previewList')).files.every((x) => x.kind !== 'code'))

  const read = (path) => ask('previewRead', { path })
  assert.deepEqual(await read('src/basket.ts'), { text: 'export const free = 25\r\n', cut: false })
  put('long.ts', 'ế'.repeat(300_000))
  const long = await read('long.ts')
  assert.equal(long.cut, true)
  assert.match(long.text, /^ế+$/)
  for (const path of ['.env', '../db/fledgent.db', 'src', 'src/raw.py', 'gone.ts'])
    assert.deepEqual(await read(path), { failed: 'resultGone' }, path)
  // A shown page can ask the server for files. It must not get the code of the project.
  for (const name of ['/src/basket.ts', '/__fledgent/view/src/basket.ts'])
    assert.equal((await load(origin + name)).code, 404, name)
  assert.deepEqual(await open('src/basket.ts'), { failed: 'resultGone' })
})

test('session files keep their exact paths and default-app permissions', async (t) => {
  const mock = 'docs/ui concepts/header.html'
  const { ask, root, base } = await setup(t, {
    [mock]: page('Header'),
    'other/ui concepts/header.html': page('Elsewhere'),
    'dist/index.html': page('Old'),
    'bin/make.cmd': '@echo example',
    README: 'Start here',
  })
  const log = path.join(base, 'home/.claude/projects/x/header.jsonl')
  const content = [
    ...[path.join(root, mock), 'bin/../bin/make.cmd', 'README'].map((file_path, i) => ({
      type: 'tool_use',
      id: String(i),
      name: 'Write',
      input: { file_path },
    })),
    { type: 'tool_use', id: 'r', name: 'Bash', input: { command: 'cat dist/index.html' } },
    { type: 'text', text: 'I checked dist/index.html' },
  ]
  fs.mkdirSync(path.dirname(log), { recursive: true })
  const timestamp = new Date(Date.now() - 5000).toISOString()
  fs.writeFileSync(log, JSON.stringify({ type: 'assistant', timestamp, message: { content } }) + '\n')
  const session = { client: 'claude', key: 'header' }
  const { files } = await ask('previewList', { session })
  assert.deepEqual(files.map((x) => x.path).sort(), ['README', 'bin/make.cmd', mock])
  assert.deepEqual(
    files.filter((x) => x.external).map((x) => x.path),
    [mock],
  )
  assert.equal((await ask('previewRead', { path: 'README' })).text, 'Start here')
  assert.deepEqual(await ask('previewShow', { path: 'bin/make.cmd', where: 'program' }), {
    failed: 'resultGone',
  })
  assert.deepEqual((await ask('previewList', { session: { ...session, key: 'other' } })).files, [])
})

test('generated pictures are scoped to one session and only the opened image is served', async (t) => {
  const { ask, base, open } = await setup(t, { 'index.html': page('Project') })
  const session = { client: 'codex', key: 'thread-1' }
  const dir = path.join(base, 'home/.codex/generated_images')
  const put = (rel, data) => {
    const file = path.join(dir, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, data)
    return file.replaceAll('\\', '/')
  }
  const first = put('thread-1/exec-first.png', png)
  fs.utimesSync(first, 1, 1)
  const second = put('thread-1/another picture.png', png)
  const other = put('thread-2/other.png', png)
  fs.symlinkSync(path.join(dir, 'thread-2'), path.join(dir, 'redirect'), 'junction')
  const redirect = { ...session, key: 'redirect' }
  assert.deepEqual((await ask('previewList', { session: redirect })).files, [])
  assert.deepEqual(
    await ask('previewOpen', { path: other.replace('thread-2', 'redirect'), generated: redirect }),
    { failed: 'resultGone' },
  )
  const blocked = [
    put('thread-1/.hidden.png', png),
    put('thread-1/nested/deep.png', png),
    put('thread-1/file.svg', '<svg/>'),
    put('thread-1/file.cmd', 'echo test'),
    put('thread-1/secret.txt', 'private'),
  ]
  const list = () => ask('previewList', { session })
  const { files } = await list()
  assert.deepEqual(
    files.map((x) => x.path),
    [second, first],
  )
  for (const x of files) {
    assert.equal(x.kind, 'picture')
    assert.deepEqual(x.generated, session)
    assert.equal(x.external, true)
    assert.equal(x.size, png.length)
  }
  assert.deepEqual(
    (await ask('previewList')).files.map((x) => x.path),
    ['index.html'],
  )
  assert.deepEqual((await ask('previewList', { session: { ...session, client: 'claude' } })).files, [])
  const show = (path) => ask('previewOpen', { path, generated: session })
  const gone = { failed: 'resultGone' }
  for (const path of [other, ...blocked, second.replace('thread-1/', 'thread-1/../thread-1/')]) {
    assert.deepEqual(await show(path), gone, path)
    assert.deepEqual(await ask('previewShow', { path, generated: session, where: 'program' }), gone)
  }
  assert.deepEqual(await open(second), gone)
  assert.deepEqual(await ask('previewRead', { path: second }), gone)
  const url = await show(second)
  const viewer = await load(url)
  assert.equal(viewer.code, 200)
  assert.doesNotMatch(viewer.text, /generated_images|thread-1/)
  const src = new URL(viewer.text.match(/<img src="([^"]+)"/)[1], url)
  const image = await load(src)
  assert.equal(image.headers['content-type'], 'image/png')
  assert.deepEqual(image.body, png)
  assert.equal((await load(new URL('exec-first.png', src))).code, 404)
  assert.equal((await load(new URL('/__fledgent/image/thread-1/exec-first.png', src))).code, 404)
  fs.unlinkSync(second)
  assert.equal((await load(src)).code, 404)
  assert.deepEqual(await show(second), gone)
  assert.deepEqual(
    (await list()).files.map((x) => x.path),
    [first],
  )
})

test('an open page hears of changes, and a video is sent in parts', async (t) => {
  const { open, put } = await setup(t, {
    'index.html': page('One'),
    'style.css': 'h1 { color: teal }',
    'film.mp4': '0123456789',
  })
  const url = await open('index.html')
  await load(url)
  await load(new URL('/style.css', url))
  const heard = []
  const stream = get(new URL('/__fledgent/changes', url), (res) => {
    res.setEncoding('utf8')
    res.on('data', (x) => heard.push(x))
  })
  const next = async (part) => {
    for (let i = 0; i < 60 && !heard.join('').includes(part); i++) await sleep(100)
    assert.ok(heard.join('').includes(part), part)
  }
  await next(':')
  put('style.css', 'h1 { color: rebeccapurple }')
  await next('data: ["/style.css"]')
  put('index.html', page('Second'))
  await next('data: ["/index.html"]')
  stream.destroy()

  const film = new URL('/film.mp4', url)
  const part = await load(film, { range: 'bytes=2-4' })
  assert.equal(part.code, 206)
  assert.equal(part.text, '234')
  assert.equal(part.headers['content-range'], 'bytes 2-4/10')
  assert.equal((await load(film, { range: 'bytes=-3' })).text, '789')
  assert.equal((await load(film, { range: 'bytes=20-' })).code, 416)
})

test('the website of a project is started, shown and stopped', async (t) => {
  // A stand-in for a program such as Vite. It says its address in colours.
  const serve = `const http = require('http')
const s = http.createServer((req, res) => {
  if (req.url === '/broken') { res.writeHead(500); return res.end() }
  if (req.url === '/away') { res.writeHead(302, { Location: 'http://localhost:' + s.address().port + '/' }); return res.end() }
  res.writeHead(200, { 'Content-Type': 'text/html', 'X-Frame-Options': 'DENY' })
  res.end('<!doctype html><html><head><title>Shop</title></head><body>' + req.headers.host + '</body></html>')
})
s.on('upgrade', (req, socket, first) => { socket.write('HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\n\\r\\n'); socket.write(first); socket.pipe(socket) })
s.listen(0, 'localhost', () => console.log('  \\x1b[32m➜\\x1b[39m  Local: \\x1b[36mhttp://localhost:\\x1b[1m' + s.address().port + '\\x1b[22m/\\x1b[39m'))`
  const { ask, root } = await setup(t, {
    'shop/package.json': JSON.stringify({ name: 'shop', scripts: { dev: 'serve' } }),
    'shop/node_modules/serve.js': serve,
    'shop/node_modules/.bin/serve.cmd': '@node "%~dp0..\\serve.js"\r\n',
    'shop/node_modules/.bin/serve': '#!/bin/sh\nexec node "$(dirname "$0")/../serve.js"\n',
  })
  const first = await ask('previewList')
  assert.deepEqual(first.site, { folder: 'shop', script: 'dev', manager: 'npm', installed: true })
  assert.equal(first.run, undefined)
  if (process.platform !== 'win32') fs.chmodSync(path.join(root, 'shop/node_modules/.bin/serve'), 0o755)
  assert.equal(await ask('previewRun'), null)
  let run
  for (let i = 0; i < 200 && run?.state !== 'ready'; i++) {
    run = (await ask('previewList')).run
    assert.notEqual(run.state, 'failed')
    await sleep(100)
  }
  assert.equal(run.state, 'ready')
  assert.match(run.own, /^http:\/\/localhost:\d+$/)
  const shown = await load(run.url + '/')
  assert.match(shown.text, /<head><script src="\/__fledgent\/review\.js">/)
  // The website sees its own name, and may be shown inside Fledgent.
  assert.ok(shown.text.includes(new URL(run.own).host))
  assert.equal(shown.headers['x-frame-options'], undefined)
  assert.equal((await load(run.url + '/away')).headers.location, '/')
  assert.equal((await load(run.url + '/broken')).code, 500)
  assert.equal((await load(run.url + '/', { host: 'evil.example' })).code, 403)
  // Programs such as Vite send their changes over a socket.
  const { host, hostname, port } = new URL(run.url)
  const said = await new Promise((resolve, reject) => {
    const socket = connect(Number(port), hostname, () =>
      socket.write(
        `GET /hot HTTP/1.1\r\nHost: ${host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\nping`,
      ),
    )
    let text = ''
    socket.on('data', (x) => {
      text += x
      if (!text.endsWith('ping')) return
      socket.destroy()
      resolve(text)
    })
    socket.on('error', reject)
    socket.setTimeout(5000, () => reject(new Error('no answer: ' + text)))
  })
  assert.match(said, /^HTTP\/1\.1 101/)
  await ask('previewStop')
  assert.equal((await ask('previewList')).run, undefined)
  await assert.rejects(load(run.url + '/'))
  // The program itself ends as well, not only the way to it.
  let gone = false
  for (let i = 0; i < 50 && !gone; i++) {
    gone = await load(run.own + '/').then(() => false, () => true) // prettier-ignore
    await sleep(100)
  }
  assert.ok(gone)
})
