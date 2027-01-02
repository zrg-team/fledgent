// Optional, like start.browser.mjs. Build the app first and provide Playwright with Chromium.
// What the page knows from the last time, and how the new answers take its place. The app is the real one
// in a made-up home. Only the window around the page is made up here, and it can hold an answer back.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'
import { home, until } from './home.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')

/** One computer with two projects, and the browser inside of its window. */
async function computer(t) {
  const h = await home(t)
  const shop = h.init('shop'),
    blog = h.init('blog')
  h.talk('s1', h.dir('shop'), ['Add a discount'], 3)
  h.talk('s2', h.dir('shop'), ['Sort the orders'], 2)
  const folder = h.dir('shop').replace(/[^a-zA-Z0-9]/g, '-')
  const note = (name, title) =>
    h.put(
      `claude/projects/${folder}/memory/${name}.md`,
      `---\nname: ${name}\ndescription: ${title}\nmetadata:\n  type: project\n---\n\n${title}.\n`,
    )
  note('prices', 'Prices are in cents')
  /** A page that the agent has made so many seconds from now. */
  const made = (name, seconds = 0) => {
    const title = name[0].toUpperCase() + name.slice(1)
    const text = `<!doctype html><title>${title}</title><h1>${title}</h1>`
    const time = Date.now() / 1000 + seconds
    fs.utimesSync(h.put(`shop/site/${name}.html`, text), time, time)
  }
  made('report')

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
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1260, height: 852 } })
  const w = h.start()
  const origin = `http://127.0.0.1:${server.address().port}/`
  return {
    ...{ h, w, shop, blog, note, made },
    /** One start of the app. It does not answer these questions before `release`. */
    async start(...held) {
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      t.after(() => assert.deepEqual(errors, []))
      page.setDefaultTimeout(9000)
      const waits = Object.fromEntries(
        held.map((op) => {
          let go
          return [op, { free: new Promise((done) => (go = done)), go }]
        }),
      )
      /** Lets these questions through, or all. */
      const release = (...ops) => (ops.length ? ops : held).forEach((op) => waits[op].go())
      await page.exposeFunction('askApp', async (message) => {
        await waits[message.op]?.free
        return w.reply(message)
      })
      await page.addInitScript(() => {
        const own = { request: ({ message }) => window.askApp(message) }
        window.__TAURI_INTERNALS__ = {
          transformCallback: () => 0,
          metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
          invoke: async (name, more) => own[name]?.(more) ?? null,
        }
        // What comes in softly, and what makes room for it.
        const animate = Element.prototype.animate
        window.soft = []
        Element.prototype.animate = function (frames, how) {
          const kind = frames.opacity ? 'new' : frames.translate ? 'moved' : undefined
          if (kind && how?.duration === 220) window.soft.push([kind, this.textContent])
          return animate.call(this, frames, how)
        }
      })
      await page.goto(origin)
      await page.locator('.project').first().waitFor()
      const menu = (name) => page.locator('.sideList .sideItem', { hasText: name })
      return {
        ...{ page, menu, release },
        soft: () => page.evaluate(() => window.soft.splice(0)),
        tab: (id) => page.locator('#agentTab-' + id),
        close: () => page.close(),
        /**
         * What the next start will have: the project or '', the name of the answer, its part, and the
         * answer. `more` is written over each of them.
         */
        stored: (more) =>
          page.evaluate(
            (more) =>
              new Promise((done) => {
                const open = indexedDB.open('fledgent')
                open.onsuccess = () => {
                  const db = open.result
                  const store = db.transaction('answers', 'readwrite').objectStore('answers')
                  const all = store.getAll()
                  all.onsuccess = () => {
                    if (more) for (const row of all.result) store.put({ ...row, ...more })
                    store.transaction.oncomplete = () => {
                      db.close()
                      done(all.result.map(({ key, text }) => [...key.split('\n'), text]))
                    }
                  }
                }
              }),
            more,
          ),
      }
    },
  }
}
const names = (rows, about) => rows.filter((r) => r[0] === about).map((r) => r[1])

test('a page begins with the last answer, and only what is new comes in softly', async (t) => {
  const c = await computer(t)
  const first = await c.start()
  await first.menu('Storage').click()
  await first.page.locator('.sessionTable tbody tr').nth(1).waitFor()
  await until(async () => names(await first.stored(), '').includes('largest'), 'the kept answers')
  await first.close()

  c.h.talk('s3', c.h.dir('shop'), ['Print a bill', 'And a second page'], 1)
  const next = await c.start('storageTotals', 'storageParts', 'storageSessions')
  const { page } = next
  await next.menu('Storage').click()
  const rows = page.locator('.sessionTable tbody tr'),
    size = page
      .locator('.report')
      .getByText(/^\d+ sessions?$/)
      .first()
  await rows.nth(1).waitFor()
  assert.equal(await rows.count(), 2)
  assert.equal(await size.textContent(), '2 sessions')
  // What can go is only offered after the new look.
  const clean = page.getByRole('button', { name: /^Clean up/ })
  assert.equal(await clean.isDisabled(), true)
  assert.deepEqual(await next.soft(), [])

  next.release()
  await rows.nth(2).waitFor()
  await page.waitForFunction(() => !document.querySelector('.headActions [aria-busy=true]'))
  assert.equal(await size.textContent(), '3 sessions')
  const soft = await next.soft()
  const fresh = soft.filter(([kind]) => kind === 'new').map(([, text]) => text)
  assert.ok(
    fresh.some((text) => text.includes('Print a bill')),
    JSON.stringify(soft),
  )
  assert.ok(fresh.includes('3 sessions'), JSON.stringify(soft))
  // What says the same as before stays as it is.
  assert.ok(!fresh.some((text) => text.includes('Add a discount')), JSON.stringify(soft))
})

test('a project is there with its first picture, and a newer result is the one that opens', async (t) => {
  const c = await computer(t)
  const first = await c.start()
  await first.menu('shop').click()
  await first.page.locator('.summaryProject').waitFor()
  await first.tab('results').click()
  await first.page.locator('.pvList [aria-current=true]', { hasText: 'Report' }).waitFor()
  await first.tab('memory').click()
  await first.page.getByText('Prices are in cents').first().waitFor()
  await first.tab('running').click()
  const wanted = ['results', 'place', 'tidy', 'sync', 'usual']
  const rows = await until(async () => {
    const all = await first.stored()
    return wanted.every((name) => names(all, c.shop).includes(name)) && all
  }, 'the kept answers')
  // What runs, and what the app says is only in memory, is never there.
  for (const name of ['live', 'source', 'builds', 'guides'])
    assert.ok(!rows.some((r) => r[1] === name), name)
  assert.deepEqual(names(rows, c.blog), [])
  await first.close()

  c.made('newer', 5)
  c.note('taxes', 'Taxes are added at the end')
  const next = await c.start('previewList', 'memoryPlace')
  const { page } = next
  await next.menu('shop').click()
  await next.tab('results').click()
  const list = page.locator('.pvList'),
    chosen = list.locator('[aria-current=true]')
  await chosen.filter({ hasText: 'Report' }).waitFor()
  assert.equal(await list.getByText('Newer').count(), 0)
  await next.tab('memory').click()
  await page.getByText('Prices are in cents').first().waitFor()
  assert.equal(await page.getByText('Taxes are added at the end').count(), 0)
  await next.tab('results').click()
  await chosen.filter({ hasText: 'Report' }).waitFor()
  next.release()
  await chosen.filter({ hasText: 'Newer' }).waitFor()
  await next.tab('memory').click()
  await page.getByText('Taxes are added at the end').first().waitFor()
})

test('a result that somebody has chosen stays when the new list arrives', async (t) => {
  const c = await computer(t)
  c.made('second', -60)
  const first = await c.start()
  await first.menu('shop').click()
  await first.tab('results').click()
  await first.page.locator('.pvList').getByText('Report', { exact: true }).waitFor()
  await until(async () => names(await first.stored(), c.shop).includes('results'), 'the kept list')
  await first.close()

  c.made('newer', 5)
  const next = await c.start('previewList')
  await next.menu('shop').click()
  await next.tab('results').click()
  const list = next.page.locator('.pvList'),
    other = list.locator('button[title]:not([aria-current=true])').first()
  const title = await other.getAttribute('title')
  await other.click()
  next.release()
  await list.getByText('Newer', { exact: true }).waitFor()
  assert.equal(await list.locator('[aria-current=true]').getAttribute('title'), title)
})

test('what somebody deletes is not kept either', async (t) => {
  const c = await computer(t)
  const { page, menu, tab, stored } = await c.start()
  await menu('Storage').click()
  await page.locator('.sessionTable tbody tr').nth(1).waitFor()
  await menu('shop').click()
  await tab('memory').click()
  await page.getByText('Prices are in cents').first().waitFor()
  await menu('Memory').click()
  await page.getByText('Prices are in cents').first().waitFor()
  const holds = async (words) => (await stored()).filter((r) => r[3].includes(words)).map((r) => r[1])
  await until(async () => {
    const [notes, talks] = [await holds('Prices are in cents'), await holds('Add a discount')]
    return notes.filter((x) => x === 'place').length === 2 && talks.includes('largest')
  }, 'the kept answers')

  await page.getByText('Prices are in cents').first().click()
  await page.locator('.detailsPlace').getByRole('button', { name: 'Delete', exact: true }).click()
  await until(async () => !(await holds('Prices are in cents')).length, 'the memory to go')

  await menu('Storage').click()
  const row = page.locator('.sessionTable tbody tr', { hasText: 'Add a discount' })
  await row.getByRole('button', { name: 'Delete session' }).click()
  await page.locator('dialog').getByRole('button', { name: 'Delete for good' }).click()
  await row.waitFor({ state: 'detached' })
  await until(async () => !(await holds('Add a discount')).length, 'the session to go')

  assert.ok(names(await stored(), c.shop).length > 0)
  await menu('Projects').click()
  await page.getByRole('button', { name: /shop/ }).and(page.locator('[aria-haspopup=menu]')).click()
  await page.getByRole('menuitem', { name: 'Delete project' }).click()
  await page.locator('dialog').getByRole('button', { name: 'Delete project' }).click()
  await page.locator('.project').nth(1).waitFor({ state: 'detached' })
  await until(async () => !names(await stored(), c.shop).length, 'the project to go')
})

test('a session that can be at work again is not listed as over', async (t) => {
  const c = await computer(t)
  const first = await c.start()
  await first.menu('shop').click()
  await first.tab('agentTerminals').click()
  const row = (s) => s.page.getByText('About Add a discount')
  await row(first).first().waitFor()
  await until(async () => names(await first.stored(), c.shop).includes('sessions'), 'the kept list')
  await first.close()

  const next = await c.start('storageSessions', 'terminalElsewhere')
  await next.menu('shop').click()
  await next.tab('agentTerminals').click()
  await next.page.waitForTimeout(700)
  assert.equal(await row(next).count(), 0)
  // Who works elsewhere is known now, so the rest of the list does not have to wait.
  next.release('terminalElsewhere')
  await row(next).first().waitFor()
  next.release()
})

test('answers of another version, old ones and those about a project that is gone are not used', async (t) => {
  const c = await computer(t)
  const open = async (...held) => {
    const s = await c.start(...held)
    await s.menu('Storage').click()
    return s
  }
  const rows = (s) => s.page.locator('.sessionTable tbody tr')
  const first = await open()
  await rows(first).nth(1).waitFor()
  await until(async () => names(await first.stored(), '').includes('largest'), 'the kept answers')
  await first.stored({ form: 'another' })
  await first.close()

  const second = await open('storageSessions')
  await second.page.waitForTimeout(700)
  assert.equal(await rows(second).count(), 0)
  second.release()
  await rows(second).nth(1).waitFor()
  await until(
    async () => names(await second.stored({ at: Date.now() - 31 * 86400000 }), '').includes('largest'),
    'the kept answers',
  )
  await second.close()

  const third = await c.start()
  await third.menu('shop').click()
  await until(async () => {
    const all = await third.stored()
    return !names(all, '').includes('largest') && names(all, c.shop).length > 0
  }, 'the old answers to go')
  await third.close()

  const { agents } = await c.w.ask({ op: 'list' })
  const { version } = agents.find((a) => a.id === c.shop)
  await c.w.ask({ op: 'removeAgent', id: c.shop, version })
  const last = await c.start()
  await until(async () => !names(await last.stored(), c.shop).length, 'the project to go')
})
