// Optional, like tasks.browser.mjs. Build the app first and provide Playwright with Chromium.
// The page of the desktop app from its start to its first answer. The window around it is made up here.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { program, remove } from './program.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0'

/** What the real program says about these projects. */
function answer(t, names) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fledgent start '))
  t.after(() => remove(home))
  const env = { ...process.env, FLEDGENT_HOME: path.join(home, 'state') }
  const run = (args, more) => spawnSync(program, args, { env, encoding: 'utf8', ...more })
  for (const name of names) {
    const cwd = path.join(home, name)
    fs.mkdirSync(cwd)
    const { status, stderr } = run(['init', '--name', name, '--client', 'claude'], { cwd })
    assert.equal(status, 0, stderr)
  }
  const { ok, data, error } = JSON.parse(run(['_ask'], { input: '{"op":"list"}' }).stdout)
  assert.ok(ok, error)
  return data
}

/** One browser with its storage. Each `start` is one start of the app. */
async function computer(t) {
  const server = http.createServer((q, a) => {
    const file = path.join('dist/ui', q.url === '/' ? 'index.html' : decodeURI(q.url))
    const type = { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(file)]
    if (!fs.existsSync(file)) return a.writeHead(404).end()
    a.writeHead(200, type && { 'Content-Type': type }).end(fs.readFileSync(file))
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const context = await browser.newContext({
    ...{ userAgent, locale: 'en-US', viewport: { width: 1260, height: 852 } },
  })
  const origin = `http://127.0.0.1:${server.address().port}/`
  return {
    /** `painted`: the window shows what was there last. `clicked`: somebody clicked on that. */
    async start({ painted = false, clicked = null } = {}) {
      const page = await context.newPage()
      page.setDefaultTimeout(4500)
      await page.addInitScript(
        ([painted, clicked]) => {
          const said = (window.said = [])
          const list = new Promise((done) => (window.answer = done))
          const own = {
            ...{ painted: () => painted, drawn: () => clicked },
            async request({ message }) {
              if (message.op !== 'list') return { ok: false, error: 'not here' }
              return { ok: true, data: await list }
            },
          }
          window.__TAURI_INTERNALS__ = {
            transformCallback: () => 0,
            metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
            async invoke(name, more) {
              said.push([name, more])
              if (own[name]) return own[name](more)
              if (name.startsWith('terminal')) return []
              return null
            },
          }
        },
        [painted, clicked],
      )
      await page.goto(origin)
      const all = (which) => page.locator(which).count()
      return {
        page,
        said: (name) =>
          page.evaluate((n) => window.said.filter((x) => x[0] === n).map((x) => x[1]), name),
        answer: (data) => page.evaluate((x) => window.answer(x), data),
        /** How many projects, and how many places for some. */
        seen: async () => ({
          menu: await all('.sideAgents .sideItem:not(.noItem)'),
          cards: await all('.project:not(.noCard)'),
          noItems: await all('.noItem'),
          noCards: await all('.noCard'),
        }),
      }
    },
  }
}
const until = (page, run) => page.waitForFunction(run)

test('the first start shows places for projects, and the next one the projects', async (t) => {
  const data = answer(t, ['shop', 'blog'])
  const { start } = await computer(t)
  const first = await start()
  await until(first.page, () => document.querySelector('.noCard'))
  assert.deepEqual(await first.seen(), { menu: 0, cards: 0, noItems: 3, noCards: 3 })
  assert.equal(await first.page.locator('.welcome').count(), 0)
  // Nothing was known, so there is nothing to begin with the next time.
  await until(first.page, () => !('opening' in document.documentElement.dataset))
  assert.deepEqual(await first.said('keep'), [])
  await first.answer(data)
  await first.page.locator('.projectOpen').first().waitFor()
  assert.deepEqual(await first.seen(), { menu: 2, cards: 2, noItems: 0, noCards: 0 })
  await until(first.page, () => localStorage.getItem('fledgent-projects'))
  await first.page.close()

  const next = await start()
  await next.page.locator('.project').first().waitFor()
  assert.deepEqual(await next.seen(), { menu: 2, cards: 2, noItems: 0, noCards: 0 })
  assert.deepEqual(await next.page.locator('.projectHead b').allInnerTexts(), ['shop', 'blog'])
  // What runs right now is never from the last time.
  assert.equal(await next.page.locator('.project .projectNow[aria-busy] .bone').count(), 2)
  await until(next.page, () => window.said.some((x) => x[0] === 'keep'))
  const [{ page: kept }] = await next.said('keep')
  assert.deepEqual(kept.size, [1260, 852])
  assert.ok(
    kept.bones.length > 30 && kept.bones.every((b) => b.length === 6 && b.every(Number.isInteger)),
  )
  for (const [x, y, width, height] of kept.bones)
    assert.ok(x >= 0 && y >= 0 && x + width <= 1260 && y + height <= 852)
})

test('a click that came before the page opens its project when the answer is there', async (t) => {
  const data = answer(t, ['shop', 'blog'])
  const { start } = await computer(t)
  const first = await start()
  await first.answer(data)
  await until(first.page, () => localStorage.getItem('fledgent-projects'))
  const box = await first.page.locator('.project').nth(1).boundingBox()
  await first.page.close()

  const next = await start({ painted: true, clicked: [box.x + box.width / 2, box.y + 84] })
  await next.page.locator('.sideItem[aria-current][aria-label="blog"]').waitFor()
  // The window had shown these projects already, so the page does not come out of an empty frame.
  assert.equal(await next.page.locator('.curtain').count(), 0)
  await next.answer(data)
  await next.page.locator('.agentPick', { hasText: 'blog' }).waitFor()
})

test('another list makes the picture for the next start wrong', async (t) => {
  const data = answer(t, ['shop', 'blog'])
  const { start } = await computer(t)
  const first = await start()
  await first.answer(data)
  await until(first.page, () => localStorage.getItem('fledgent-projects'))
  await first.page.close()

  const same = await start({ painted: true })
  await same.answer(data)
  await same.page.locator('.project .iconBtn').first().waitFor({ state: 'attached' })
  await same.page.waitForTimeout(300)
  assert.deepEqual(await same.said('outdated'), [])
  await same.page.close()

  const other = await start({ painted: true })
  await until(other.page, () => window.said.some((x) => x[0] === 'keep'))
  await other.answer({ ...data, agents: data.agents.slice(1) })
  await until(other.page, () => window.said.some((x) => x[0] === 'outdated'))
  assert.deepEqual(await other.page.locator('.projectHead b').allInnerTexts(), ['blog'])
  await until(other.page, () => JSON.parse(localStorage.getItem('fledgent-projects')).length === 1)
})

test('without a project the first answer leads to the welcome', async (t) => {
  const { start } = await computer(t)
  const { page, answer: say, seen } = await start()
  await say(answer(t, []))
  await page.locator('.welcome h1').waitFor()
  assert.deepEqual(await seen(), { menu: 0, cards: 0, noItems: 0, noCards: 0 })
})
