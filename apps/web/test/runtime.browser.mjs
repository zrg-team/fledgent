import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { server } from '../serve.mjs'

async function workspace(t) {
  const site = server().listen(0, '127.0.0.1')
  t.after(() => site.close())
  await once(site, 'listening')
  const browser = await chromium.launch({ executablePath: process.env.CHROME })
  t.after(() => browser.close())
  const page = await browser.newPage()
  const script = await build({
    entryPoints: ['apps/web/src/runtime/guest.ts'],
    bundle: true,
    format: 'esm',
    write: false,
    define: { WEB_WISP: '""' },
  })
  await page.route('**/app.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: script.outputFiles[0].text }),
  )
  await page.goto('http://127.0.0.1:' + site.address().port + '/')
  return page
}

test(
  'OpenCode receives a streamed Browser Fetch response with no relay or credentials',
  { timeout: 600000 },
  async (t) => {
    const page = await workspace(t)
    const requests = []
    // Never send a test prompt outside the browser.
    await page.route('https://provider.test/**', (route) => {
      const request = route.request()
      if (request.method() === 'POST') requests.push(request)
      return route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' },
        contentType: 'text/event-stream',
        body: 'data: {"id":"reply","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"role":"assistant","content":"browser-response"},"finish_reason":null}]}\n\ndata: {"id":"reply","object":"chat.completion.chunk","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
      })
    })
    const result = await page.evaluate(async () => {
      const { boot } = await import('./app.js')
      localStorage.setItem(
        'fledgent-web-v1.opencode',
        JSON.stringify({ base: 'https://provider.test/v1', model: 'tiny' }),
      )
      const { vm, env } = await boot(() => {}, true, console.error)
      return vm.exec('/bin/sh', ['-ec', 'opencode run --standalone hello'], { env })
    })
    assert.equal(result.exitCode, 0, result.stderr)
    assert.match(result.stdout, /browser-response/)
    assert.ok(requests.length)
    for (const request of requests) {
      assert.equal(request.url(), 'https://provider.test/v1/chat/completions')
      assert.equal(request.postDataJSON().model, 'tiny')
      assert.equal(request.headers().authorization, undefined)
    }
  },
)

test('Default Linux commands, first use and cleanup', { timeout: 1800000 }, async (t) => {
  const page = await workspace(t)
  const downloads = []
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname
    if (path.endsWith('.tgz')) downloads.push(path.split('/').at(-1))
  })
  await page.evaluate(async () => {
    const { boot } = await import('./app.js')
    window.workspace = await boot(() => {}, false, console.error)
  })
  assert.deepEqual(downloads, ['engines.tgz', 'python.tgz', 'browser.tgz'])
  const run = async (command, expected) => {
    const result = await page.evaluate(async (script) => {
      const { vm, env } = window.workspace
      return vm.exec('/bin/sh', ['-ec', script], { env })
    }, command)
    assert.equal(result.exitCode, 0, result.stderr)
    assert.match(result.stdout, expected)
  }
  await run("python -c 'print(6 * 7)'", /42/)
  await run("echo '<h1>Linux page</h1>' >/tmp/page.html; browser -dump /tmp/page.html", /Linux page/)
  await run("node -e 'console.log(21+21)'", /42/)
  await run("echo 'let x:number=42; console.log(x)' >/tmp/a.ts; node /tmp/a.ts", /42/)
  await run(
    'echo \'fn main() { println!("compiled-rust"); }\' >/tmp/a.rs; rustc /tmp/a.rs -o /tmp/example; /tmp/example',
    /compiled-rust/,
  )
  await run('cargo -V', /cargo 1\./)
  await run(
    'echo \'package main;func main(){println("compiled-go")}\' >/tmp/a.go; go run /tmp/a.go 2>&1',
    /compiled-go/,
  )
  assert.deepEqual(downloads.slice(3), ['node.tgz', 'rust.tgz', 'go.tgz'])
  await run(
    'cd /home/user/.local/share/fledgent-runtime; mkdir node-0123456789abcdef; touch node-0123456789abcdef/.ready; ln -s /home/user/projects node-fedcba9876543210; echo ok',
    /ok/,
  )
  assert.equal(await page.evaluate(() => window.workspace.cleanup()), 1)
  await run(
    'test -L /home/user/.local/share/fledgent-runtime/node-fedcba9876543210; node --version',
    /v24\./,
  )
  assert.equal(downloads.length, 6)
})
