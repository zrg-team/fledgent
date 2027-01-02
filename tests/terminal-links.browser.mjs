// Exercise real xterm cells, including OSC 8 labels. No OS application should start in a test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { build } from 'esbuild'

const { chromium } = createRequire(import.meta.url)('playwright')
const osc = (address, label) => `\x1b]8;;${address}\x1b\\${label}\x1b]8;;\x1b\\`
const first = 'C:/Client Home/generated_images/thread-1/first.png'
const second = 'C:/Client Home/generated_images/thread-1/second.png'
const text = [
  '  ' + osc('file:///' + encodeURI(first), 'Generated image'),
  '  Generated image',
  '  ' + osc('./docs/page.html', 'Open page'),
  '  C:\\work\\src\\first.ts:2:1',
  '  ./notes/report.docx',
  '  src/tool.js',
  '  ' + osc('javascript:alert(1)', 'Unsafe'),
  '  [Read](<src/another file.ts>)',
  '  Generated image',
].join('\r\n')

test('terminal clicks preview generated images and project files, and hand safe files to the OS', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1440, height: 780 } })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const { outputFiles } = await build({
    stdin: {
      loader: 'tsx',
      resolveDir: 'apps/ui/src',
      contents: `
        import { use, useState } from 'react'
        import { createRoot } from 'react-dom/client'
        import { I18nProvider, firstTexts } from './i18n/I18nProvider'
        import { TerminalScreen } from './components/TerminalScreen'
        import { Files } from './features/terminals/files'
        import { Markdown } from './features/terminals/Markdown'
        import { Beside, useBeside } from './features/terminals/useMade'
        import { files, preview, terminal } from './services/api'
        const session = { client: 'codex', key: 'thread-1' }
        const ctx = { db: { agents: [{ id: 'a', root: 'C:/work' }] }, fail(e) { throw e } }
        const file = (path, kind) => ({ path, kind, at: 1, size: 4, external: !path.endsWith('.js') })
        terminal.read = async (_, from) => from ? new Promise(() => {}) : ({
          text: ${JSON.stringify(text)}, size: { cols: 70, rows: 20 }, from: 0, to: 1
        })
        terminal.write = terminal.resize = async () => null
        files.open = async (_, path) =>
          file(path, path.endsWith('.html') ? 'page' : path.endsWith('.docx') ? 'file' : 'code')
        preview.list = async () => ({
          files: ${JSON.stringify([second, first])}.map(path => ({ ...file(path, 'picture'), generated: session })),
          more: 0, site: null
        })
        window.opened = []
        preview.show = async (...args) => window.opened.push(args)
        preview.open = async (_, path, locale, generated) => {
          if (path.endsWith('.png') && generated?.key !== session.key) throw Error('Missing image session')
          return { url: location.href, page: '<p>' + path + '</p>' }
        }
        preview.read = async () => ({ text: 'one\\ntwo', cut: false })
        function Screen() {
          return <div style={{flex: 1}}>
            <Markdown text="[**Open document**](<docs/another page.html>)" />
            <TerminalScreen id="t" client="codex" label="Test" files={use(Files)} />
          </div>
        }
        function Test() {
          const [grid, setGrid] = useState(true)
          return <Beside ctx={ctx} of={{ agent: 'a', session }} state={useBeside()}
            enlarge={grid ? () => setGrid(false) : undefined}>{() => <Screen />}</Beside>
        }
        firstTexts().then(() => createRoot(document.body).render(<I18nProvider><Test /></I18nProvider>))
      `,
    },
    jsx: 'automatic',
    bundle: true,
    write: false,
  })
  await page.route('http://127.0.0.1/', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }),
  )
  await page.goto('http://127.0.0.1/')
  await page.addStyleTag({ path: 'dist/ui/app.css' })
  await page.addStyleTag({
    content: '.tmBeside, .terminalBox {height: 700px} .terminalBox {flex: 1}',
  })
  await page.addScriptTag({ content: outputFiles[0].text })
  const click = async (row, ctrl = false) => {
    const screen = page.locator('[data-ready=true] .xterm-screen')
    const { width, height } = await screen.boundingBox()
    const position = { x: (width * 5) / 70, y: (height * (row + 0.5)) / 20 }
    await screen.hover({ position })
    await screen.click({ position, modifiers: ctrl ? ['Control'] : [] })
  }
  const shown = async (path) => {
    await page
      .frameLocator('.pvView iframe')
      .getByText(path, { exact: true })
      .waitFor()
      .catch((error) => {
        assert.deepEqual(errors, [])
        throw error
      })
  }
  // There are three labels but only two pictures. The first link has an explicit destination.
  await click(0)
  await shown(first)
  await click(8)
  await shown(second)
  await click(1)
  await shown(first)
  await click(2)
  await shown('docs/page.html')
  await click(3)
  await page.locator('.pvCode[aria-label="src/first.ts"] i').waitFor()
  await click(4)
  await click(0, true)
  await page.mouse.move(0, 0)
  await click(0)
  await shown(first)
  await click(5, true)
  await page.locator('.pvCode[aria-label="src/tool.js"]').waitFor()
  await click(6)
  await click(7)
  await page.locator('.pvCode[aria-label="src/another file.ts"]').waitFor()
  await page.getByRole('button', { name: 'Open document' }).click()
  await shown('docs/another page.html')
  const calls = await page.evaluate(() => window.opened)
  assert.deepEqual(
    calls.map((x) => x.slice(0, 3)),
    [
      ['a', 'notes/report.docx', 'program'],
      ['a', first, 'program'],
    ],
  )
  assert.deepEqual(calls[1][4], { client: 'codex', key: 'thread-1' })
  assert.deepEqual(errors, [])
})

test('a relative HTML link in a running session opens beside the terminal on a single click', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1880, height: 1120 } })
  page.setDefaultTimeout(4000)
  const path = 'docs/ui-concepts/tool-optimization-mock.html'
  const line = '• Đã sửa Mock HTML (\x1b[32;4m' + path + '\x1b[0m).'
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const { outputFiles } = await build({
    stdin: {
      loader: 'tsx',
      resolveDir: 'apps/ui/src',
      contents: `
        import { clients } from '@fledgent/contracts'
        import { createRoot } from 'react-dom/client'
        import { I18nProvider, firstTexts } from './i18n/I18nProvider'
        import { Terminals } from './features/terminals/Terminals'
        import { files, preview, terminal } from './services/api'
        const profiles = Object.fromEntries(clients.map((name) => [name, { state: 'ready' }]))
        const agent = { id: 'a', name: 'Test', root: 'C:/work', settings: {}, profiles }
        const session = { id: 't', agent: 'a', client: 'codex', resume: 'thread-1', since: 0,
          look: { state: 'idle', title: 'Mock HTML', tasks: [], past: [] } }
        const ctx = { db: { agents: [agent] }, a: agent, fail(e) { throw e },
          terminals: { chosen: 't', ready: true, list: [session], view: 'one', fresh: new Set() },
          outside: { list: [], ready: true } }
        const file = { path: ${JSON.stringify(path)}, kind: 'page', size: 1357320, at: 1, external: true }
        const text = ${JSON.stringify(line)}
        terminal.read = async (_, from) => from ? new Promise(resolve => {
          window.readFrom = from
          window.write = text => resolve({ text, size: { cols: 190, rows: 42 }, from, to: from + 1 })
        }) : { text, size: { cols: 190, rows: 42 }, from: 0, to: 1 }
        terminal.write = terminal.resize = async () => null
        files.open = async (_, path) => ({ ...file, path })
        preview.list = async () => ({ files: [file], more: 0, site: null })
        window.opened = []
        preview.show = async (...args) => window.opened.push(args)
        preview.open = async (_, path) => ({ url: 'http://127.0.0.1:5500/' + path })
        firstTexts().then(() => createRoot(document.body).render(<I18nProvider>
          <div className="app"><main className="stage">
            <Terminals ctx={ctx} agent="a" embedded />
          </main></div>
        </I18nProvider>))
      `,
    },
    jsx: 'automatic',
    bundle: true,
    write: false,
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  await page.route('http://127.0.0.1/', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }),
  )
  await page.route('http://127.0.0.1:5500/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<h1>' + new URL(route.request().url()).pathname.slice(1) + '</h1>',
    }),
  )
  await page.goto('http://127.0.0.1/')
  await page.addStyleTag({ path: 'dist/ui/app.css' })
  await page.addScriptTag({ content: outputFiles[0].text })
  try {
    const screen = page.locator('[data-ready=true] .xterm-screen')
    await page.locator('.tmTools button[aria-expanded=false] em').waitFor()
    const { x, y, width, height } = await screen.boundingBox()
    const left = x + (width * 36.5) / 190
    const top = y + height / 84
    await page.keyboard.down('Control')
    await page.mouse.click(left, top)
    await page.keyboard.up('Control')
    assert.deepEqual(await page.evaluate(() => window.opened.map((x) => x.slice(0, 3))), [
      ['a', path, 'program'],
    ])
    // The pointer leaves the terminal for the browser, then returns to the same cell.
    await page.mouse.move(0, 0)
    await page.mouse.click(left, top)
    const frame = page.frameLocator('.pvView iframe')
    await frame.getByText(path, { exact: true }).waitFor()
    // A new result arrives on a previously empty row while the pointer stays still.
    const next = 'docs/ui-concepts/another-mock.html'
    await page.mouse.move(left, top + height / 42)
    await page.evaluate((text) => window.write(text), '\r\n' + line.replace(path, next))
    await page.waitForFunction(() => window.readFrom === 2)
    await page.mouse.down()
    await page.mouse.up()
    await frame.getByText(next, { exact: true }).waitFor()
    // Dragging across part of a link is text selection.
    await page.mouse.move(left, top)
    await page.mouse.down()
    await page.mouse.move(left + 32, top, { steps: 5 })
    await page.mouse.up()
    assert.equal(await frame.locator('h1').innerText(), next)
    assert.equal(await page.evaluate(() => window.opened.length), 1)
  } finally {
    assert.deepEqual(errors, [])
  }
})
