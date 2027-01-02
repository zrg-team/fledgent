import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { build } from 'esbuild'
import { server } from '../serve.mjs'
import { chromium } from 'playwright-core'

test(
  'OpenCode starts in the Fledgent terminal on ARM64 Linux without provider credentials',
  { timeout: 600000 },
  async (t) => {
    const site = server().listen(0, '127.0.0.1')
    t.after(() => site.close())
    await once(site, 'listening')
    const browser = await chromium.launch({ executablePath: process.env.CHROME })
    t.after(() => browser.close())
    const page = await browser.newPage()
    const start = performance.now()
    page.on('console', (msg) =>
      console.log(Math.round(performance.now() - start), msg.text().slice(0, 400)),
    )
    page.on('pageerror', (e) => console.error(e.message))
    // A closed loopback endpoint exercises the client path without forwarding any traffic.
    const script = await build({
      stdin: {
        contents:
          "export {boot} from './apps/web/src/runtime/guest'; export {Terminal} from '@xterm/xterm'",
        resolveDir: process.cwd(),
      },
      bundle: true,
      format: 'esm',
      write: false,
      define: { WEB_WISP: JSON.stringify('ws://127.0.0.1:1/') },
    })
    await page.route('**/app.js', (route) =>
      route.fulfill({ contentType: 'text/javascript', body: script.outputFiles[0].text }),
    )
    await page.goto('http://127.0.0.1:' + site.address().port + '/')
    const result = await page.evaluate(async () => {
      const { boot, Terminal } = await import('./app.js')
      const { vm, request, online } = await boot(
        (stage, n) => {
          if (!n) console.log(stage)
        },
        true,
        console.error,
      )
      if (!online) throw Error('No client')
      const ask = async (message) => {
        const reply = await (await request('/rpc', JSON.stringify(message))).json()
        if (!reply.ok) throw Error(message.op + ' ' + JSON.stringify(reply))
        return reply.data
      }
      const root = '/home/user/projects/test'
      await vm.exec('/bin/mkdir', ['-p', root])
      const client = 'opencode'
      const { agents } = await ask({ op: 'create', root, name: 'test', client })
      const { id, version } = agents[0]
      await ask({ op: 'install', client, id, version })
      console.log('profile installed')
      const terminal = await ask({
        op: 'terminalStart',
        client,
        agent: id,
        size: { cols: 100, rows: 30 },
      })
      console.log('session started', terminal)
      const screen = new Terminal({ cols: 100, rows: 30, allowProposedApi: true })
      screen.open(document.getElementById('root'))
      const send = (text) => ask({ op: 'terminalWrite', id: terminal, text })
      screen.onData((text) => void send(text))
      const content = () =>
        Array.from(
          { length: screen.rows },
          (_, row) => screen.buffer.active.getLine(row)?.translateToString(true) ?? '',
        )
          .join(' ')
          .replace(/\s+/g, ' ')
      let from = 0,
        output = '',
        typed = 0,
        repeated = false,
        since = 0
      for (;;) {
        const part = await ask({ op: 'terminalRead', id: terminal, from })
        from = part.to
        output += part.text
        if (part.ended) throw Error('early exit ' + content())
        if (part.text) await new Promise((done) => screen.write(part.text, done))
        const text = content()
        if (text.length > 40 && !since) since = performance.now()
        if (since && performance.now() - since > 180000) throw Error('No active prompt ' + text)
        if (
          !typed &&
          !/Connection lost|Reconnecting/i.test(text) &&
          output.includes('state=idle:app=opencode') &&
          /ask anything|ctrl\+p|commands|send a message/i.test(text)
        ) {
          console.log('OpenCode ready')
          typed = performance.now()
          await send('fledgentcheck')
        }
        if (typed && text.includes(repeated ? 'fledgentcheck42' : 'fledgentcheck')) {
          console.log(
            repeated ? 'second input ms' : 'first input ms',
            Math.round(performance.now() - typed),
          )
          if (repeated) break
          repeated = true
          typed = performance.now()
          await send('42')
        }
        if (typed && performance.now() - typed > 30000) throw Error('Input was not displayed')
      }
      const memory = await vm.exec('/bin/sh', ['-c', 'head -3 /proc/meminfo'])
      console.log(memory.stdout)
      const sessions = await ask({ op: 'terminalList' })
      await ask({ op: 'terminalStop', id: terminal })
      return { tracked: sessions.some((s) => s.id === terminal), length: output.length }
    })
    assert.ok(result.tracked)
    assert.ok(result.length > 0)
  },
)
