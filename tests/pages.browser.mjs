// Optional end-to-end coverage of the landing page. With Playwright and Chromium available, run
// node scripts/pages.mjs and then node --test tests/pages.browser.mjs.
// PAGES_CHANNEL=chrome takes the Chrome that is installed.
import assert from 'node:assert/strict'
import { access, readdir, readFile } from 'node:fs/promises'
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
const planets = ['sync', 'memory', 'tasks', 'running', 'credits', 'grow', 'skills', 'tools']
const chapters = ['top', ...planets, 'center', 'see', 'home', 'film', 'faq', 'get']
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }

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
   * there is a still picture instead of the star system, and nothing to check in it.
   */
  async function visit(t, use, { live = true, from = browser, first, ...options } = {}) {
    const context = await from.newContext({ viewport: { width: 1366, height: 768 }, ...options }),
      page = await context.newPage(),
      errors = []
    page.setDefaultTimeout(20_000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`))
    try {
      if (first) await page.addInitScript(first)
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
  const to = (page, id) => page.evaluate((id) => scrollTo({ top: Fl.page.story.named(id).middle, behavior: 'instant' }), id)
  const at = (page, id) => page.locator(`html[data-at="${id}"]`).waitFor()
  const good = (page, count) => page.waitForFunction((count) => document.querySelectorAll('.planet.solved').length === count, count)
  /** The card of a planet that the ship has just solved. */
  async function solved(page, count, heading) {
    await page.locator('#solved h2', { hasText: heading }).waitFor()
    assert.equal(await page.locator('#hud .bar span').textContent(), `${count} of 8`)
  }
  /** Through the simulated window with a new project. */
  async function create(page, name, idea) {
    await button(page, 'Start a new one').click()
    await page.locator('dialog.win .obBig').fill(name)
    await button(page, 'Continue').click()
    if (idea) {
      await page.locator('dialog.win .obTell textarea').fill(idea)
      await button(page, 'Tell them').click()
    } else await button(page, 'Skip').click()
    await button(page, 'Continue').click()
    await button(page, 'Finish setup').click()
    await page.locator('#hud').waitFor()
  }

  test('has no link that leads nowhere, and nothing left over', async () => {
    for (const name of ['index.html', '404.html']) {
      const html = await readFile(new URL(name, root), 'utf8'),
        ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]))
      for (const [, id] of html.matchAll(/ href="#([^"]+)"/g)) assert.ok(ids.has(id), `#${id} in ${name}`)
      const files = [...html.matchAll(/ (?:src|href)="(?!https?:|#|\/)([^"]+)"/g)].map((m) => m[1])
      for (const file of files) await access(new URL(file, root))
      if (name !== 'index.html') continue
      const there = []
      for (const folder of ['engine', 'world', 'planets', 'window', 'page'])
        for (const file of await readdir(new URL(folder + '/', root))) if (file.endsWith('.js')) there.push(`${folder}/${file}`)
      assert.deepEqual(files.filter((f) => f.endsWith('.js')).sort(), there.sort())
    }
  })

  test('fits every window', (t) =>
    visit(t, async (page) => {
      for (const [width, height] of [[320, 640], [390, 844], [844, 390], [768, 1024], [1366, 650], [1920, 1080]]) {
        await page.setViewportSize({ width, height })
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width} wide`)
        const wide = await page.evaluate(() => [...document.querySelectorAll('.tool, .same, .tabs, .issues, .chapter .acts')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className))
        assert.deepEqual(wide, [], `wider than its place, ${width} wide`)
        await page.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' }))
        const last = await page.locator('#get .cta').first().boundingBox()
        assert.ok(last.y > 0 && last.y + last.height < height, `the download is there at the very end, ${width} wide`)
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
        assert.ok(await page.locator('.hero [data-create]').isVisible())
      }
    }))

  test('keeps the star system on the screen while one scrolls', (t) =>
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
          return { id: story.now.id, light, lost: Object.values(stage.camera.now).flat().some((v) => Number.isNaN(v)) }
        })
        seen.add(id)
        assert.equal(lost, false, `the camera got lost at ${y}, near ${id}`)
        assert.ok(light > 40, `it is dark at ${y}, near ${id}`)
      }
      assert.deepEqual([...seen], chapters)
    }))

  test('is a solar system: the planets go around the sun, the closer the faster', (t) =>
    visit(t, async (page) => {
      const where = () => page.evaluate(() => Fl.page.stage.planets.map(({ at }) => ({ far: Math.hypot(...at), angle: Math.atan2(at[0], at[2]) })))
      const before = await where()
      await page.waitForTimeout(2500)
      const after = await where(),
        way = after.map((p, i) => (p.angle - before[i].angle + 3 * Math.PI) % (2 * Math.PI) - Math.PI)
      after.forEach((p, i) => assert.ok(Math.abs(p.far - before[i].far) < 0.01, `${planets[i]} stays on its way around the sun`))
      const order = planets.map((_, i) => i).sort((a, b) => after[a].far - after[b].far)
      for (let k = 1; k < order.length; k++) assert.ok(after[order[k]].far - after[order[k - 1]].far > 8, 'each of them has a way of its own')
      for (const [k, i] of order.entries()) assert.ok(way[i] > 0 && (!k || way[i] < way[order[k - 1]]), `${planets[i]} is slower than who is closer to the sun`)
      // Whoever reads about a planet always has it in the same place of the picture, while it goes on.
      await to(page, 'running')
      await page.waitForTimeout(2500)
      const look = () => page.evaluate(() => [Fl.page.stage.where(Fl.page.stage.planets[3].at), Fl.page.stage.planets[3].at])
      const [a, from] = await look()
      await page.waitForTimeout(1500)
      const [b, goal] = await look()
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 4, `it stays in the picture: ${a} ${b}`)
      assert.ok(Math.hypot(...from.map((v, i) => v - goal[i])) > 0.5, 'and it moves')
    }))

  test('lets one read everything in the first picture', async (t) => {
    async function read(page) {
      const { width } = page.viewportSize()
      /** What is on top of something else, or cut off. */
      const covered = (what) =>
        page.evaluate((what) => {
          const box = (e) => e.getBoundingClientRect(),
            hit = (a, b) => box(a).left + 2 < box(b).right && box(a).right - 2 > box(b).left && box(a).top + 2 < box(b).bottom && box(a).bottom - 2 > box(b).top,
            words = [...document.querySelectorAll('.hero h1 > span, .hero .words > p, .hero .cta, .top, .corner button')],
            all = [...document.querySelectorAll(what)].filter((e) => e.offsetWidth),
            name = (e) => `“${(e.getAttribute('aria-label') ?? e.textContent).trim()}” ${['left', 'top', 'right', 'bottom'].map((k) => Math.round(box(e)[k]))}`
          return all.flatMap((a, i) => [
            ...(box(a).left < 0 || box(a).right > innerWidth ? [`${name(a)} is cut off`] : []),
            ...[...words, ...all.slice(i + 1)].filter((b) => hit(a, b)).map((b) => `${name(a)} is on ${name(b)}`),
          ])
        }, what)
      // The planets move, so now and then one of the names has to make room.
      await page.waitForFunction((least) => document.querySelectorAll('#spots:not(.off) .spot:not(.off, .quiet)').length >= least, width < 700 ? 4 : 5)
      await page.waitForTimeout(400)
      assert.deepEqual(await covered('#spots .spot:not(.off, .quiet) span'), [], `the names of the planets, ${width} wide`)
      // They talk about their problems, and never in front of the words of the page.
      for (let i = 0; i < 3; i++) {
        await page.locator('#air .say:not(.gone) span').first().waitFor()
        assert.deepEqual(await covered('#air .say:not(.gone) span'), [], `what they say, ${width} wide`)
        await page.waitForTimeout(700)
      }
    }
    await visit(t, read)
    await visit(t, read, { viewport: { width: 1024, height: 768 } })
    await visit(t, read, phone)
  })

  test('flies from planet to planet', (t) =>
    visit(t, async (page) => {
      // A planet in the first picture is a link, and its name belongs to it.
      await page.locator('#spots:not(.off)').waitFor()
      await page.locator('.spot', { hasText: 'Why did you forget?' }).focus()
      await page.locator('.spot span', { hasText: 'Why did you forget?' }).click({ force: true })
      await at(page, 'memory')
      assert.equal(new URL(page.url()).hash, '#memory')
      // One problem from close by: somebody has it, and says so.
      const issue = page.locator('#memory .issue').nth(1)
      await issue.click()
      assert.equal(await issue.getAttribute('aria-pressed'), 'true')
      await page.locator('#air .say span', { hasText: 'Hi! What is this project about?' }).waitFor()
      await page.locator('#memory .next').click()
      await at(page, 'tasks')
      await page.goBack()
      await at(page, 'memory')
      await page.locator('#map a').nth(8).click()
      await at(page, 'center')
      // From what all of them share one gets to the planet about it.
      await page.locator('.same a', { hasText: 'MCP servers' }).click()
      await at(page, 'tools')
      // With the keyboard one goes on reading there.
      await to(page, 'top')
      await page.locator('#spots:not(.off)').waitFor()
      await page.locator('.spot[href="#running"]').focus()
      await page.keyboard.press('Enter')
      await at(page, 'running')
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'How many are working in here?')
      // Whoever gets a link to a chapter begins there.
      await page.reload()
      await at(page, 'running')
    }))

  test('brings order as far as one has scrolled, and takes it back on the way up', (t) =>
    visit(t, async (page) => {
      const heading = page.locator('#sync h2')
      await to(page, 'tools')
      await good(page, 0)
      await to(page, 'center')
      await good(page, 8)
      assert.equal(await heading.textContent(), 'One set of rules.')
      await to(page, 'sync')
      await good(page, 0)
      assert.equal(await heading.textContent(), 'Who is right?')
    }))

  test('starts a new project, and the ship solves every planet', (t) =>
    visit(t, async (page) => {
      await page.locator('.hero [data-create]').click()
      await create(page, 'corner-bakery', 'A bakery that takes orders for Fridays.')
      assert.equal(await page.locator('#hud .bar span').textContent(), '0 of 8')
      // The ship is where the pointer is, and never behind the row of planets.
      const row = await page.locator('#hud').boundingBox()
      await page.mouse.move(row.x + 200, row.y + 60, { steps: 4 })
      await page.waitForFunction((top) => {
        const { ship, where } = window.eval('Fl.page.stage')
        return ship.state.on > 0.9 && where(ship.state.at)?.[1] < top
      }, row.y)
      // A click on the picture itself: this planet is the one.
      const [x, y] = await page.evaluate(() => Fl.page.stage.where(Fl.page.stage.planets[0].at))
      await page.mouse.click(x, y)
      await solved(page, 1, 'One set of rules.')
      assert.equal(await page.locator('#solved .checks li').count(), 3)
      await button(page, 'Next planet', '#solved').click()
      await solved(page, 2, 'Told once. Known by all.')
      await button(page, 'All planets', '#solved').click()
      await button(page, 'Solve all', '#hud').click()
      await page.locator('#ready').waitFor()
      assert.equal(await page.locator('#ready h2').textContent(), 'corner-bakery is ready')
      await button(page, 'What are we building?', '#ready').click()
      assert.equal(await page.locator('#ready .said').textContent(), 'All eight planets: A bakery that takes orders for Fridays.')
      // What one has made can be used.
      await button(page, 'Try it', '#ready').click()
      await page.locator('.dates button', { hasText: 'Saturday' }).click()
      await page.locator('.loaves button').first().click()
      assert.equal(await page.locator('.bakery p').textContent(), 'Saturday pickup · 1 loaf')
      await page.keyboard.press('Escape')
      await page.locator('#try').waitFor({ state: 'hidden' })
      await button(page, 'Show me the window', '#ready').click()
      await at(page, 'see')
      assert.equal(await page.locator('#panel .bar b').textContent(), 'corner-bakery')
    }))

  test('opens a folder, begins where one clicked and goes on in the chapters', (t) =>
    visit(t, async (page) => {
      await to(page, 'tasks')
      await page.locator('#tasks [data-solve]').click()
      await button(page, 'Choose folder').click()
      await page.locator('dialog.win .osItem', { hasText: 'support-bot' }).click()
      await button(page, 'Select Folder').click()
      await button(page, /^Fix/).click()
      await button(page, 'Continue').click()
      await button(page, 'Finish setup').click()
      await solved(page, 1, 'They are on the board.')
      // Back to the page. What is not solved yet can be solved there, by the same ship.
      await page.keyboard.press('Escape')
      await page.locator('#solved').waitFor({ state: 'hidden' })
      await page.keyboard.press('Escape')
      await page.locator('#hud').waitFor({ state: 'hidden' })
      await to(page, 'credits')
      await button(page, 'Send your ship', '#credits').click()
      await page.locator('#credits h2', { hasText: 'Somebody else takes over.' }).waitFor()
      await page.waitForFunction(() => document.querySelectorAll('#credits .issue.done').length === 3)
      // Further below one sees how all of it will be. On the way up, what the ship has solved stays solved.
      await to(page, 'center')
      await good(page, 8)
      await to(page, 'sync')
      await good(page, 2)
    }))

  test('runs the system from the small window', (t) =>
    visit(t, async (page) => {
      await to(page, 'see')
      await button(page, 'Call the comet', '#panel').click()
      await page.locator('#panel .lane:last-child .card', { hasText: 'Call the comet' }).waitFor()
      await button(page, 'Running', '#panel').click()
      await button(page, 'Violet', '#panel').click()
      assert.match(await page.locator('#panel .asks p span').textContent(), /^Very royal\./)
      await button(page, 'Memory', '#panel').click()
      await button(page, 'The port is 3000.', '#panel').click()
      await page.locator('#air .say span', { hasText: 'The port is 3000. It was always 3000.' }).first().waitFor()
      await button(page, 'Skills', '#panel').click()
      await button(page, 'Test it', '#panel').click()
      await button(page, 'Publish', '#panel').click()
      assert.equal(await page.locator('#panel .row em.good').count(), 2)
      // One switch, and the server is there for all of them.
      await button(page, /^MCP$/, '#panel').click()
      const plug = page.getByRole('switch', { name: 'Telescope for the whole project' })
      assert.equal(await plug.getAttribute('aria-checked'), 'false')
      await plug.click()
      assert.equal(await plug.getAttribute('aria-checked'), 'true')
      await page.locator('#air .say span', { hasText: 'I can see a comet!' }).first().waitFor()
    }))

  test('plays the film from any of its parts', (t) =>
    visit(t, async (page) => {
      await to(page, 'film')
      await page.locator('#cuts button', { hasText: 'Results' }).click()
      await page.waitForFunction(() => document.querySelector('#video').currentTime > 42)
      await to(page, 'faq')
      await page.waitForFunction(() => document.querySelector('#video').paused)
    }))

  test('works on a phone', (t) =>
    visit(
      t,
      async (page) => {
        await page.locator('.hero [data-create]').tap()
        await create(page, 'pocket-shop', 'A shop for very small things.')
        await page.locator('#hud li button').nth(5).tap()
        await page.locator('#solved h2', { hasText: 'Say it once. It stays.' }).waitFor()
        // The card has the lower part for itself.
        assert.equal(await page.locator('#hud').isVisible(), false)
        await button(page, 'All planets', '#solved').tap()
        await button(page, 'Solve all', '#hud').tap()
        await page.locator('#ready').waitFor()
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      },
      phone,
    ))

  test('works without movement', (t) =>
    visit(
      t,
      async (page) => {
        await page.locator('.hero [data-create]').click()
        await create(page, 'quiet-clock')
        await page.locator('#hud li button').nth(1).click()
        await solved(page, 1, 'Told once. Known by all.')
        await button(page, 'Solve all', '#hud').click()
        await page.locator('#ready').waitFor()
      },
      { reducedMotion: 'reduce' },
    ))

  test('works without a graphics card', async (t) => {
    const plain = await chromium.launch({ channel: process.env.PAGES_CHANNEL, args: ['--disable-gpu', '--disable-3d-apis'] })
    try {
      await visit(
        t,
        async (page) => {
          await page.locator('html.still').waitFor()
          await page.locator('.spot', { hasText: 'Out of credits' }).click()
          assert.ok((await page.locator('#credits h2').boundingBox()).y < 400)
          await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
          await page.locator('.hero [data-create]').click()
          await create(page, 'paper-plane')
          await page.locator('#hud li button').first().click()
          await solved(page, 1, 'One set of rules.')
          await button(page, 'Solve all', '#hud').click()
          await page.locator('#ready').waitFor()
          await good(page, 8)
        },
        { live: false, from: plain },
      )
    } finally {
      await plain.close()
    }
  })

  test('goes on with a picture when the graphics card gives up', (t) =>
    visit(t, async (page) => {
      await to(page, 'tasks')
      await at(page, 'tasks')
      await page.evaluate(() => Fl.page.stage.tire())
      assert.ok(await page.locator('#tasks h2').isVisible())
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
      // The planets are a list now, and all of them are in the window.
      for (const spot of await page.locator('.spot span').all()) {
        const { x, y, width, height } = await spot.boundingBox()
        assert.ok(x > 0 && y > 0 && x + width < 1366 && y + height < 768, await spot.textContent())
      }
      await page.locator('.hero [data-create]').click()
      await create(page, 'paper-plane')
      await button(page, 'Solve all', '#hud').click()
      await page.locator('#ready').waitFor()
    }))

  test('calculates the light itself when it gets no help', (t) =>
    visit(
      t,
      async (page) => {
        await to(page, 'center')
        await good(page, 8)
      },
      { first: () => delete window.Worker },
    ))

  test('can be read without a script', (t) =>
    visit(
      t,
      async (page) => {
        assert.ok(await page.locator('h1').isVisible())
        assert.equal(await page.locator('[data-create]:visible, [data-solve]:visible, .tool:not(.open):visible, .corner:visible').count(), 0)
        assert.equal(await page.locator('.spot:visible').count(), 8)
        assert.equal(await page.locator('.issue:visible').count(), 24)
        // What all of them share: five things, and each one for every client of today.
        assert.equal(await page.locator('.same tbody tr:visible').count(), 5)
        assert.equal(await page.locator('.same tbody .yes:visible').count(), 15)
        assert.match(await page.locator('#names').textContent(), /\w+ and \w+/)
      },
      { ...phone, javaScriptEnabled: false, live: false },
    ))
})
