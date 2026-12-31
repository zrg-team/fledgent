// Optional end-to-end coverage of the landing page. With Playwright and Chromium available, run
// node scripts/pages.mjs and then node --test tests/pages.browser.mjs.
// PAGES_CHANNEL=chrome takes the Chrome that is installed.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname } from 'node:path'
import { after, before, describe, test } from 'node:test'

const { chromium } = createRequire(import.meta.url)('playwright')
const root = new URL('../public/', import.meta.url)
const types = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mp4': 'video/mp4',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
}

describe('The landing page', { concurrency: 3 }, () => {
  let server, browser, home
  before(async () => {
    // Like GitHub Pages: below the name of the repository.
    server = createServer(async (req, res) => {
      const path = new URL(req.url, 'http://x').pathname
      const file = path === '/fledgent/' ? 'index.html' : path.match(/^\/fledgent\/((?:\w+\/)?[\w.-]+)$/)?.[1]
      try {
        const data = await readFile(new URL(file ?? 'missing', root)),
          type = { 'Content-Type': types[extname(file)] ?? 'text/plain', 'Accept-Ranges': 'bytes' }
        // One can only jump to a chapter of the film when the server gives out parts of it.
        const part = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
        if (part) {
          const from = +part[1],
            to = part[2] ? +part[2] : data.length - 1
          res.writeHead(206, { ...type, 'Content-Range': `bytes ${from}-${to}/${data.length}`, 'Content-Length': to - from + 1 })
          res.end(data.subarray(from, to + 1))
        } else res.writeHead(200, { ...type, 'Content-Length': data.length }).end(data)
      } catch {
        res.writeHead(404).end()
      }
    })
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
    home = `http://127.0.0.1:${server.address().port}/fledgent/`
    browser = await chromium.launch({ channel: process.env.PAGES_CHANNEL })
  })
  after(async () => {
    await browser?.close()
    server?.close()
  })

  /**
   * The page in a window of its own. Every mistake and every missing file counts at the end. Without a graphics card
   * there is a still picture instead of the village, and nothing to check in it.
   */
  async function visit(t, use, { live = true, ...options } = {}) {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, ...options }),
      page = await context.newPage(),
      errors = []
    page.setDefaultTimeout(20_000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`))
    try {
      await page.goto(home)
      if (live) await page.locator('html:is(.live, .still)').waitFor()
      if (live && (await page.locator('html.still').count())) return t.skip('needs a graphics card')
      await use(page)
    } finally {
      await context.close()
    }
    assert.deepEqual(errors, [])
  }
  const button = (page, name, inside = 'dialog.win') => page.locator(`${inside} button`, { hasText: name }).first()
  const to = (page, id) => page.evaluate((id) => scrollTo({ top: Fl.page.story.chapters.find((c) => c.id === id).middle, behavior: 'instant' }), id)
  const at = (page, id) => page.locator(`html[data-at="${id}"]`).waitFor()
  /** From the last step of the window to the card with the questions, without waiting for every brick. */
  async function built(page, name) {
    await page.locator('#hud button').click()
    await page.locator('#ready').waitFor()
    assert.equal(await page.locator('#ready h2').textContent(), `${name} is ready`)
  }

  test('fits every window', (t) =>
    visit(t, async (page) => {
      for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1366, 768], [1920, 1080]]) {
        await page.setViewportSize({ width, height })
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width} wide`)
        await page.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' }))
        const last = await page.locator('#get .cta').first().boundingBox()
        assert.ok(last.y > 0 && last.y + last.height < height, `the download is there at the very end, ${width} wide`)
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
        assert.ok(await page.locator('.hero [data-create]').isVisible())
      }
    }))

  test('keeps the village on the screen while one scrolls', (t) =>
    visit(t, async (page) => {
      const seen = new Set()
      const high = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)
      await page.mouse.move(900, 400)
      for (let y = 0; y < high; y += 260) {
        await page.mouse.wheel(0, 260)
        await page.waitForTimeout(50)
        // Between two chapters, too: the camera knows where it is, and the picture is not black.
        const { id, light, lost } = await page.evaluate(() => {
          const { stage, story } = Fl.page,
            { gl } = stage.R.kit,
            pixel = new Uint8Array(4)
          stage.frame(0.001)
          let light = 0
          for (let i = 1; i < 6; i++) {
            gl.readPixels((gl.drawingBufferWidth * i) / 6, gl.drawingBufferHeight / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
            light += pixel[0] + pixel[1] + pixel[2]
          }
          return { id: story.now.id, light, lost: Object.values(stage.camera.now).flat().some((v) => !Number.isFinite(v)) }
        })
        seen.add(id)
        assert.equal(lost, false, `the camera got lost at ${y}, near ${id}`)
        assert.ok(light > 60, `it is dark at ${y}, near ${id}`)
      }
      assert.deepEqual([...seen], ['top', 'apart', 'together', 'see', 'grow', 'team', 'look', 'home', 'film', 'faq', 'sky', 'get'])
    }))

  test('leads the army with the mouse', (t) =>
    visit(t, async (page) => {
      const led = () => page.evaluate(() => Fl.page.stage.flag.crowd)
      const before = await led()
      await page.mouse.move(420, 560, { steps: 8 })
      await page.waitForFunction((before) => window.eval('Fl.page.stage.flag.crowd') > before + 100, before)
      // Behind words the flag waits. One cannot see it there.
      const button = await page.locator('.hero [data-create]').boundingBox()
      await page.mouse.move(button.x + 20, button.y + 20, { steps: 8 })
      assert.equal(await page.evaluate(() => Fl.page.stage.pointer.at), null)
    }))

  test('argues in the field, and agrees with a project', async (t) => {
    const listen = async (page) => {
      const voices = (what) => page.waitForFunction((what) => window.eval(what)([...document.querySelectorAll('#air .ask ~ .say:not(.gone) span')].map((s) => s.textContent)), what)
      // Somebody starts, and somebody else has another opinion. Nobody talks over the words of the page.
      await page.waitForFunction(() => document.querySelectorAll('#air .say:not(.gone, .good)').length > 1)
      const covered = await page.evaluate(() => {
        const box = (e) => e.getBoundingClientRect(),
          words = [...document.querySelectorAll('.hero h1, .hero p, .hero .cta')].map(box)
        return [...document.querySelectorAll('#air .say:not(.gone) span')].filter((s) => words.some((w) => box(s).left < w.right && box(s).right > w.left && box(s).top < w.bottom && box(s).bottom > w.top)).map((s) => s.textContent)
      })
      assert.deepEqual(covered, [])
      // One question, before and after.
      await to(page, 'apart')
      await voices('(said) => new Set(said).size > 1')
      await to(page, 'together')
      await voices('(said) => said.length > 1 && new Set(said).size === 1')
      // At the end they talk about the word in the sky, and not in front of it.
      await to(page, 'sky')
      await page.waitForFunction(() => window.eval('Fl.page.stage.air.part') > 0.98 && document.querySelector('#air .say:not(.gone)'))
      const { word, said } = await page.evaluate(() => {
        const { air, where, head } = Fl.page.stage
        return {
          word: Math.max(...air.up.map((b) => where(head(b))[1])),
          said: Math.min(...[...document.querySelectorAll('#air .say:not(.gone) span')].map((s) => s.getBoundingClientRect().top)),
        }
      })
      assert.ok(said > word - 6, `somebody talks in front of the word: ${said}, ${word}`)
    }
    await visit(t, listen)
    await visit(t, listen, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  })

  test('brings order when one scrolls down, and takes it back on the way up', (t) =>
    visit(t, async (page) => {
      const field = () => page.waitForFunction(() => window.eval('Fl.page.stage.wave.far < 12 && !Fl.page.stage.state.project'))
      await field()
      await to(page, 'together')
      await page.waitForFunction(() => window.eval('Fl.page.stage.wave.far > 90 && Fl.page.stage.state.project'))
      await to(page, 'apart')
      await field()
    }))

  test('opens a folder, settles what does not fit and builds it', (t) =>
    visit(t, async (page) => {
      await page.locator('.hero [data-create]').click()
      await button(page, 'Choose folder').click()
      await page.locator('dialog.win .osItem', { hasText: 'support-bot' }).click()
      await button(page, 'Select Folder').click()
      await button(page, /^Fix/).click()
      await button(page, 'Continue').click()
      await button(page, 'Finish setup').click()
      await built(page, 'support-bot')
      await page.locator('#ready .chips button').last().click()
      assert.match(await page.locator('#ready .said').textContent(), /^(\d+) of \1: You are\.$/)
      await button(page, 'Show me around', '#ready').click()
      await at(page, 'see')
      assert.equal(await page.locator('#panel .bar b').textContent(), 'support-bot')
      // Everybody works for it now, also in the first picture.
      await to(page, 'top')
      await page.waitForFunction(() => document.querySelector('#count').textContent === document.querySelector('#all').textContent)
    }))

  test('runs the village from the small window', (t) =>
    visit(t, async (page) => {
      await to(page, 'see')
      await page.waitForFunction(() => window.eval('Fl.page.stage.state.project?.done'))
      const color = () => page.evaluate(() => Fl.page.stage.state.project.work.list[0].hex),
        before = await color()
      await button(page, 'Build it in gold', '#panel').click()
      await page.waitForFunction((before) => window.eval('Fl.page.stage.state.project.work.list[0].hex') !== before, before)
      await page.locator('#panel .lane:last-child .card', { hasText: 'Build it in gold' }).waitFor()
      await button(page, 'Skills', '#panel').click()
      await button(page, 'Test it', '#panel').click()
      await button(page, 'Publish', '#panel').click()
      assert.equal(await page.locator('#panel .row em.good').count(), 2)
    }))

  test('starts a new project, and its result can be used', (t) =>
    visit(t, async (page) => {
      await page.locator('.hero [data-create]').click()
      await button(page, 'Start a new one').click()
      await page.locator('dialog.win .obBig').fill('corner-bakery')
      await button(page, 'Continue').click()
      await page.locator('dialog.win .obTell textarea').fill('A bakery that takes orders for Fridays.')
      await button(page, 'Tell them').click()
      await page.locator('dialog.win .obChip').first().click()
      await button(page, 'Continue').click()
      await button(page, 'Finish setup').click()
      await built(page, 'corner-bakery')
      await button(page, 'Try it', '#ready').click()
      await page.locator('.dates button', { hasText: 'Saturday' }).click()
      await page.locator('.loaves button').first().click()
      assert.equal(await page.locator('.bakery p').textContent(), 'Saturday pickup · 1 loaf')
      await page.keyboard.press('Escape')
      await page.locator('#try').waitFor({ state: 'hidden' })
      assert.ok(await page.locator('#ready').isVisible())
    }))

  test('answers in every chapter', (t) =>
    visit(t, async (page) => {
      await to(page, 'grow')
      await page.locator('#rule').fill('Tests come first')
      await page.locator('#tell button').click()
      assert.match(await page.locator('#told').textContent(), /“Tests come first\.”$/)
      await to(page, 'team')
      await page.locator('#faces button').nth(5).click()
      assert.equal(await page.locator('#faces [aria-pressed="true"]').count(), 1)
      await to(page, 'look')
      await page.waitForFunction(() => window.eval('Fl.page.stage.state.project?.done'))
      const color = () => page.evaluate(() => Fl.page.stage.state.project.work.list[0].hex)
      const before = await color()
      await button(page, 'Pink', '#paint').click()
      await page.waitForFunction((before) => window.eval('Fl.page.stage.state.project.work.list[0].hex') !== before, before)
      // A second wish does not have to wait for the first one.
      await button(page, 'As it was', '#paint').click()
      await page.waitForFunction((before) => window.eval('Fl.page.stage.state.project.work.list[0].hex') === before, before)
      await to(page, 'film')
      await page.locator('#cuts button', { hasText: 'Results' }).click()
      await page.waitForFunction(() => document.querySelector('#video').currentTime > 42)
      await to(page, 'faq')
      await page.waitForFunction(() => document.querySelector('#video').paused)
    }))

  test('writes a word in the sky', (t) =>
    visit(t, async (page) => {
      const there = (word) => page.waitForFunction((word) => window.eval('Fl.page.stage.air.word') === word && window.eval('Fl.page.stage.air.part') > 0.98, word)
      /** How far somebody is away from their place in a letter. */
      const apart = () => page.evaluate(() => Math.max(...Fl.page.stage.air.up.map((b) => Math.hypot(...b.fly.off))))
      await to(page, 'sky')
      await there('YOU')
      await page.locator('#word').fill('hello')
      await there('hello')
      assert.match(await page.locator('#wrote').textContent(), /^\d+ Bits wrote “HELLO”\./)
      // The mouse makes room, and a click scatters them.
      await page.mouse.move(520, 120)
      await page.mouse.move(640, 190, { steps: 12 })
      const pushed = await apart()
      assert.ok(pushed > 1, `nobody makes room: ${pushed}`)
      await page.mouse.down()
      await page.mouse.up()
      await page.waitForTimeout(200)
      const flown = await apart()
      assert.ok(flown > pushed * 2, `nobody flies away: ${pushed}, ${flown}`)
      // Later they come down again, all of them, and stand on the ground.
      await to(page, 'get')
      await page.waitForFunction(() => window.eval('Fl.page.stage.army.list').every((b) => !b.fly && !b.air))
      const low = await page.evaluate(() => Math.min(...Fl.page.stage.army.list.filter((b) => !b.squad.islet).map((b) => b.y)))
      assert.ok(low > -3, `somebody has fallen from the island: ${low}`)
      // A link brings its word with it.
      await page.evaluate(() => (location.hash = '#say=ahoy'))
      await there('ahoy')
      await page.reload()
      await there('ahoy')
      await at(page, 'sky')
    }))

  test('works without movement', (t) =>
    visit(
      t,
      async (page) => {
        await page.locator('.hero [data-create]').click()
        await button(page, 'Start a new one').click()
        await page.locator('dialog.win .obBig').fill('quiet-clock')
        await button(page, 'Continue').click()
        await button(page, 'Skip').click()
        await button(page, 'Continue').click()
        await button(page, 'Finish setup').click()
        await page.locator('#ready').waitFor()
      },
      { reducedMotion: 'reduce' },
    ))

  test('can be read without a script', (t) =>
    visit(
      t,
      async (page) => {
        assert.ok(await page.locator('h1').isVisible())
        assert.equal(await page.locator('[data-create]:visible, .tool:visible, #sky:visible, .corner:visible').count(), 0)
        assert.match(await page.locator('#names').textContent(), /\w+ and \w+/)
      },
      { javaScriptEnabled: false, live: false },
    ))
})
