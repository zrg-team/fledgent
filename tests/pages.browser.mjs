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
const planets = ['sync', 'memory', 'tasks', 'running', 'credits', 'grow', 'skills', 'nest']
const chapters = ['top', ...planets, 'center', 'see', 'film', 'faq', 'get']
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
  async function visit(t, use, { live = true, from = browser, first, route, ...options } = {}) {
    const context = await from.newContext({ viewport: { width: 1366, height: 768 }, ...options }),
      page = await context.newPage(),
      errors = []
    page.setDefaultTimeout(20_000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`))
    try {
      if (first) await page.addInitScript(first)
      if (route) await page.route(...route)
      await page.goto(home, { waitUntil: live ? 'load' : 'commit' })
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
  /** Whatever one can press or fill in says what it is, also where a small screen leaves only a sign of it. */
  async function named(page, where) {
    const lines = (await page.locator('body').ariaSnapshot()).split('\n')
    assert.ok(lines.length > 5, `there is something to check: ${where}`)
    const mute = lines.filter((l) => /^\s*- (button|link|textbox|searchbox|checkbox|switch|combobox|slider|tab|radio)(:| \[|$)/.test(l))
    assert.deepEqual(mute, [], `has no name: ${where}`)
  }
  /** Through the simulated window with a new project. */
  async function create(page, name, idea) {
    await button(page, 'Start a new one').click()
    await page.locator('dialog.win .obBig').fill(name)
    await named(page, 'what it is called')
    await button(page, 'Continue').click()
    if (idea) {
      await page.locator('dialog.win .obTell textarea').fill(idea)
      await named(page, 'what they should know')
      await button(page, 'Tell them').click()
    } else await button(page, 'Skip').click()
    await button(page, 'Continue').click()
    await button(page, 'Finish setup').waitFor()
    await named(page, 'the last step')
    await button(page, 'Finish setup').click()
    await page.locator('#hud').waitFor()
  }

  test('has no link that leads nowhere, and nothing left over', async () => {
    for (const name of ['index.html', '404.html']) {
      const html = await readFile(new URL(name, root), 'utf8'),
        ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]))
      for (const [, id] of html.matchAll(/ href="#([^"]+)"/g)) assert.ok(ids.has(id), `#${id} in ${name}`)
      const files = [...html.matchAll(/ (?:src|href)="(?!https?:|#|\/)([^"]+)"/g)].map((m) => m[1])
      // The web version is there only after npm run web:build, see apps/web/test/hosted.browser.mjs.
      for (const file of files) if (file !== 'app/') await access(new URL(file, root))
      if (name !== 'index.html') continue
      const there = []
      for (const folder of ['engine', 'world', 'planets', 'window', 'page'])
        for (const file of await readdir(new URL(folder + '/', root))) if (file.endsWith('.js')) there.push(`${folder}/${file}`)
      assert.deepEqual(files.filter((f) => f.endsWith('.js')).sort(), there.sort())
    }
  })

  // The words, navigation and sky are usable before any external resource arrives.
  for (const [name, options] of [['a desk', {}], ['a phone', phone]])
    test(`needs nothing but the page itself for the first picture on ${name}`, (t) => {
      let go
      const waits = new Promise((ok) => (go = ok))
      return visit(
        t,
        async (page) => {
          const buttons = page.locator('.hero .cta[href="#sync"]')
          await buttons.waitFor()
          const { covers, letters } = await page.evaluate(() => {
            const b = document.querySelector('#sky img').getBoundingClientRect()
            return {
              covers: b.left <= 0 && b.top <= 0 && b.right >= innerWidth && b.bottom >= innerHeight,
              letters: [...document.querySelectorAll('.pixel svg')].filter((s) => s.getBoundingClientRect().height > 20).length,
            }
          })
          assert.ok(covers, 'the sky is as big as the window')
          assert.ok(await page.locator('#sky img').isHidden(), 'no partial frame while loading')
          assert.equal(await page.locator('#sky svg, .hero [data-create], .top [href="#skills"]').count(), 0)
          assert.equal(await page.locator('#spots .spot').count(), planets.length)
          assert.equal(letters, 'needsasun.'.length)
          assert.ok(await page.locator('h1').isVisible())
          // Everything has its place and its colors already.
          assert.equal(await buttons.evaluate((e) => getComputedStyle(e).backgroundColor), 'rgb(209, 254, 105)')
          const { x, y, height } = await buttons.boundingBox()
          const places = () => page.evaluate(() => ['h1', '.hero p', '.hero .acts', '.top .cta'].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().top)))
          assert.ok(x > 0 && y > 200 && y + height < 600)
          const before = await places()
          go()
          await page.locator('#sky img').waitFor()
          const poster = await page.locator('#sky img').evaluate(async (img) => {
            await img.decode()
            const style = getComputedStyle(img)
            return [img.currentSrc.split('/').pop(), img.naturalWidth, img.naturalHeight, style.opacity, style.visibility]
          })
          assert.deepEqual(poster, [...(options.isMobile ? ['sky-tall.webp', 1536, 4080] : ['sky.webp', 4096, 1952]), '1', 'visible'])
          await page.waitForFunction(() => document.fonts.status === 'loaded' && [...document.styleSheets].some((s) => /page\.css/.test(s.href)))
          // And nothing jumps when the rest of it arrives.
          for (const [i, top] of (await places()).entries()) assert.ok(Math.abs(top - before[i]) <= 3, `${top} and ${before[i]}`)
        },
        { live: false, route: [/\/fledgent\/.+/, async (r) => r.request().url().endsWith('.js') || (await waits, r.continue())], ...options },
      )
    })

  for (const [name, options] of [['a desk', {}], ['a small window', { viewport: { width: 1000, height: 800 } }], ['a phone', phone], ['a tablet', { viewport: { width: 768, height: 1024 } }]])
    test(`comes alive in the same place on ${name} where its picture was`, (t) =>
      visit(
        t,
        async (page) => {
          // The center and scale of the actual poster must match the live camera on both axes.
          const offset = await page.evaluate(() => {
            const { stage } = Fl.page,
              image = document.querySelector('#sky img'),
              b = image.getBoundingClientRect(),
              tall = image.currentSrc.endsWith('sky-tall.webp'),
              [sx, sy, units] = tall ? [0.5, 0.72, 180] : [0.636, 0.505, 504],
              [x, y, depth] = stage.where([0, 0, 0])
            return Math.max(Math.abs(b.left + b.width * sx - x), Math.abs(b.top + b.height * sy - y), Math.abs(b.width - stage.sizeOf(units, depth)))
          })
          assert.ok(offset <= 2, 'the camera moved ' + offset + ' pixels')
        },
        options,
      ))

  test('answers a click that was faster than the scripts', (t) => {
    let go
    const waits = new Promise((ok) => (go = ok))
    return visit(
      t,
      async (page) => {
        await page.locator('#center [data-create]').click()
        assert.equal(await page.locator('dialog.win').count(), 0)
        go()
        await page.locator('dialog.win', { hasText: 'Start a new one' }).waitFor()
      },
      { live: false, route: [/main\.js$/, async (r) => (await waits, r.continue())] },
    )
  })

  test('starts with the problems and offers a demo after all eight', (t) =>
    visit(t, async (page) => {
      await page.locator('.hero .cta[href="#sync"]').click()
      await at(page, 'sync')
      assert.equal(await page.locator('dialog[open]').count(), 0)
      assert.equal(await page.locator('#skills .eyebrow').textContent(), 'Problem 7 of 8')
      assert.match(await page.locator('#skills p[data-after]').textContent(), /MCP/)
      for (const [i, id] of planets.entries()) {
        assert.equal(await page.locator('#' + id + ' .next').getAttribute('href'), '#' + (planets[i + 1] ?? 'center'))
      }
      assert.equal(await page.locator('.planet a[href="#center"]').count(), 8)
      await page.locator('#sync .problem-nav a').click()
      await at(page, 'center')
      await to(page, 'nest')
      await page.locator('#nest .next').click()
      await at(page, 'center')
      await page.locator('#center .start').click()
      await button(page, 'Choose folder').waitFor()
      await page.keyboard.press('Escape')
      await page.locator('dialog.win').waitFor({ state: 'hidden' })
      assert.equal(await page.locator('.start:visible').count(), 2)
    }))

  for (const [name, options] of [['desktop', {}], ['phone', phone]])
    test('shows how one decision changes the next task on ' + name, (t) =>
      visit(t, async (page) => {
        await to(page, 'center')
        await at(page, 'center')
        const project = page.locator('#center')
        assert.equal(await project.locator('.eyebrow').textContent(), 'A new era of project management')
        assert.equal(await project.locator('h2').textContent(), 'You lead the project. It grows with you.')
        const steps = project.locator('.journey button')
        const story = project.locator('.progress-story > div:visible')
        const y = (await project.locator('.start').boundingBox()).y
        for (const [i, text] of ['Stop duplicate orders', 'Write a failing test', 'before fixing refunds'].entries()) {
          await steps.nth(i).click()
          assert.equal(await steps.nth(i).getAttribute('aria-pressed'), 'true')
          assert.equal(await story.count(), 1)
          assert.ok((await story.textContent()).includes(text))
          assert.equal((await project.locator('.start').boundingBox()).y, y)
        }
        assert.equal(await page.locator('dialog[open]').count(), 0)
      }, options))

  for (const [name, options] of [['desktop', {}], ['phone', phone]])
    test('snaps to each problem and solution on ' + name, (t) =>
      visit(t, async (page) => {
        for (const id of [...planets, 'center', 'see']) {
          const error = await page.evaluate((id) => {
            const c = Fl.page.story.named(id)
            scrollTo({ top: c.start - 42, behavior: 'instant' })
            return Math.abs(scrollY - c.start)
          }, id)
          assert.ok(error < 2, id + ' stopped ' + error + 'px away')
          await at(page, id)
        }
        // A reader can still stop between the questions.
        const offset = await page.evaluate(() => {
          const y = Fl.page.story.named('faq').start + 80
          scrollTo({ top: y, behavior: 'instant' })
          return Math.abs(scrollY - y)
        })
        assert.ok(offset < 2)
      }, options))

  test('a short wheel gesture advances one planet in either direction', (t) =>
    visit(t, async (page) => {
      for (const [direction, id] of [[1, 'sync'], [1, 'memory'], [-1, 'sync']]) {
        await page.mouse.wheel(0, direction * 100)
        await page.waitForFunction((id) => Math.abs(scrollY - Fl.page.story.named(id).start) < 2, id)
        await at(page, id)
      }
    }))

  test('fits every window', (t) =>
    visit(t, async (page) => {
      for (const [width, height] of [[320, 640], [390, 844], [844, 390], [768, 1024], [1366, 650], [1920, 1080]]) {
        await page.setViewportSize({ width, height })
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width} wide`)
        // Not the copies that the page draws at the start where nobody sees them.
        const wide = await page.evaluate(() => [...document.querySelectorAll(':is(.tool, .journey, .progress-story, .summary, .issues, .chapter .acts):not(.early *)')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className))
        assert.deepEqual(wide, [], `wider than its place, ${width} wide`)
        await page.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' }))
        for (const selector of ['#get .start', '#get [data-get]']) {
          const last = await page.locator(selector).boundingBox()
          assert.ok(last.y > 0 && last.y + last.height < height, selector + ' is in view at ' + width)
        }
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
        assert.ok(await page.locator('.hero .cta[href="#sync"]').isVisible())
      }
    }))

  test('keeps the star system on the screen while one scrolls', (t) =>
    visit(t, async (page) => {
      const seen = new Set()
      const high = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)
      await page.mouse.move(900, 400)
      // A wheel gesture can travel less than its delta while a snap is settling. Read the actual position.
      let y = 0
      for (let i = 0; y < high - 1 && i < Math.ceil(high / 260) * 2; i++) {
        await page.mouse.wheel(0, 260)
        await page.waitForTimeout(50)
        // Between two chapters, too: the camera knows where it is, and the picture is not black.
        const { id, light, lost, position } = await page.evaluate(() => {
          const { stage, story } = Fl.page,
            { gl } = stage.R.kit,
            pixel = new Uint8Array(4)
          stage.frame(0.001)
          let light = 0
          for (let i = 1; i < 6; i++) {
            gl.readPixels((gl.drawingBufferWidth * i) / 6, gl.drawingBufferHeight / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
            light += pixel[0] + pixel[1] + pixel[2]
          }
          return { id: story.now.id, position: scrollY, light, lost: Object.values(stage.camera.now).flat().some((v) => Number.isNaN(v)) }
        })
        y = position
        seen.add(id)
        assert.equal(lost, false, `the camera got lost at ${y}, near ${id}`)
        assert.ok(light > 40, `it is dark at ${y}, near ${id}`)
      }
      assert.ok(y >= high - 1, 'the wheel reaches the footer')
      assert.deepEqual([...seen], chapters)
    }))

  test('each planet and the sun have continuous indexed surfaces with smooth normals', (t) =>
    visit(t, async (page) => {
      const bodies = await page.evaluate(() => {
        const { R, planets, center } = Fl.page.stage, { gl } = R.kit
        const inspect = (body) => {
          const part = body.parts[0]
          gl.bindVertexArray(part.vao)
          gl.bindBuffer(gl.ARRAY_BUFFER, gl.getVertexAttrib(0, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING))
          const data = new Float32Array(gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE) / 4)
          gl.getBufferSubData(gl.ARRAY_BUFFER, 0, data)
          const indices = gl.getBufferParameter(gl.ELEMENT_ARRAY_BUFFER, gl.BUFFER_SIZE) / 2
          gl.bindVertexArray(null)
          let bad = 0
          for (let i = 0; i < data.length; i += 6) {
            const radius = Math.hypot(data[i], data[i + 1], data[i + 2])
            const normal = Math.hypot(data[i + 3], data[i + 4], data[i + 5])
            if (!(radius <= part.radius + .001 && Math.abs(normal - 1) < .001)) bad++
          }
          return { vertices: data.length / 6, triangles: indices / 3, bad }
        }
        return [...planets.map((p) => p.globes[0]), center.world.batches.find((b) => b.bright)].map(inspect)
      })
      assert.equal(bodies.length, planets.length + 1)
      for (const { vertices, triangles, bad } of bodies) {
        assert.ok(vertices >= 3000)
        assert.equal(triangles, 2 * vertices - 4, 'closed triangulated sphere')
        assert.equal(bad, 0)
      }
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
      await page.waitForFunction((least) => document.querySelectorAll('#spots:not(.off) .spot:not(.off, .shy)').length >= least, width < 700 ? 4 : 5)
      await page.waitForTimeout(400)
      assert.deepEqual(await covered('#spots .spot:not(.off, .shy) span'), [], `the names of the planets, ${width} wide`)
      // They talk about their problems, and never in front of the words of the page.
      for (let i = 0; i < 3; i++) {
        await page.locator('#air .say:not(.gone) span').first().waitFor()
        assert.deepEqual(await covered('#air .say:not(.gone) span'), [], `what they say, ${width} wide`)
        await page.waitForTimeout(700)
      }
      // A name without room is hidden from the eye only. A screen reader still says where each link leads.
      await page.evaluate(() => document.querySelectorAll('.spot').forEach((s) => s.classList.add('shy')))
      assert.equal(await page.locator('#spots').getByRole('link', { name: /\w/ }).count(), 8, `planets with a name, ${width} wide`)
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
      await page.locator('#map a[href="#skills"]').click()
      await at(page, 'skills')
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
      await to(page, 'nest')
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
      await to(page, 'get')
      await page.locator('#get .start').click()
      await create(page, 'corner-bakery', 'A bakery that takes orders for Fridays.')
      assert.equal(await page.locator('.start:visible').count(), 0)
      assert.ok(await page.locator('#get [data-get]:not(.glass)').isVisible())
      assert.ok(await page.locator('#get [data-create].glass').isVisible())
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
      assert.equal(await page.locator('#solved .eyebrow').textContent(), 'Fledgent helps corner-bakery')
      assert.equal(await page.locator('#solved .checks li').count(), 3)
      await button(page, 'Next planet', '#solved').click()
      await solved(page, 2, 'Told once. Known by all.')
      await page.locator('#solved .x').click()
      await button(page, 'Solve all', '#hud').click()
      await page.locator('#ready').waitFor({ timeout: 2000 })
      await good(page, 8)
      assert.equal(await page.locator('#ready .victory strong').textContent(), '8 of 8 solved')
      assert.equal(await page.locator('#ready .crew canvas:visible').count(), 3)
      assert.deepEqual(await page.locator('#ready .fixes b').allTextContents(), ['Rules', 'Memory', 'Tasks', 'Sessions', 'Limits', 'Lessons', 'Skills & MCP', 'Growth'])
      assert.equal(await page.evaluate(() => Fl.page.stage.camera.goal.on == null), true)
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
      await button(page, 'Why try Fledgent?', '#ready').click()
      await at(page, 'see')
      assert.ok(await page.locator('#see [data-get]').isVisible())
    }))

  test('has Fledgent in the middle, and a world for the project', (t) =>
    visit(t, async (page) => {
      await page.locator('#center [data-create]').click()
      await create(page, 'corner-bakery', 'A bakery that takes orders for Fridays.')
      // The project gets a world beside the sun. Its name is below it, like the ones of the planets.
      await page.waitForFunction(() => {
        const { center, project } = window.eval('Fl.page.stage')
        return center.state.lit > 0.95 && center.state.here > 0.95 && project.state.there > 0.95
      })
      assert.equal(await page.locator('.spot.mine').textContent(), 'corner-bakery')
      const [x, y] = await page.evaluate(() => Fl.page.stage.where(Fl.page.stage.project.at))
      await page.mouse.click(x, y)
      await page.locator('#hud b', { hasText: 'It grows with every planet' }).waitFor()
      // Whoever is close to something else sees Fledgent there and not in the middle.
      await page.waitForFunction(() => window.eval('Fl.page.stage').center.state.here < 0.05)
      await page.keyboard.press('Escape')
      await page.locator('#hud li button').nth(7).click()
      await solved(page, 1, 'It learned to fly.')
      await page.waitForFunction(() => window.eval('Fl.page.stage').planets[7].helps > 0.95)
      // The middle hears about it, and the project has one more part.
      await page.waitForFunction(() => window.eval('Fl.page.stage').project.state.parts >= 1)
      assert.equal(await page.evaluate(() => Math.round(window.eval('Fl.page.stage').center.state.parts)), 1)
    }))

  test('skips setup on a problem and finishes from the detail in one click', (t) =>
    visit(t, async (page) => {
      await to(page, 'skills')
      await page.locator('#skills [data-solve]').click()
      await button(page, 'Skip setup').click()
      await page.locator('#solved').waitFor({ timeout: 2000 })
      await button(page, 'Skip to end', '#solved').click()
      await page.locator('#ready').waitFor({ timeout: 2000 })
      assert.equal(await page.locator('#ready .fixes li').count(), 8)
      await good(page, 8)
      await page.waitForTimeout(2100)
      assert.ok(await page.locator('#ready').isVisible())
      assert.equal(await page.evaluate(() => Fl.page.stage.camera.goal.on == null), true)
      await page.locator('#ready .x').click()
      await to(page, 'center')
      await at(page, 'center')
      assert.ok(await page.locator('#center .start').isVisible())
      assert.ok(await page.locator('#get .start').isVisible())
      assert.match(await page.locator('#center .progress-story > div:visible').textContent(), /orbit-shop.*Write a failing test/)
      await page.locator('#center .journey button').first().click()
      assert.match(await page.locator('#center .progress-story > div:visible').textContent(), /Stop duplicate orders at checkout/)
    }))

  test('can read and close the recap on a short phone', (t) =>
    visit(t, async (page) => {
      await to(page, 'memory')
      await page.locator('#memory [data-solve]').tap()
      await button(page, 'Skip setup').tap()
      await button(page, 'Skip to end', '#solved').tap()
      await page.locator('#ready').waitFor()
      assert.equal(await page.locator('#ready .fixes li:visible').count(), 8)
      assert.ok(await page.locator('#ready').evaluate((el) => el.scrollWidth <= el.clientWidth))
      const next = await button(page, 'Why try Fledgent?', '#ready').boundingBox()
      assert.ok(next.y + next.height < page.viewportSize().height)
      await page.locator('#ready .x').tap({ timeout: 2500 })
      await page.locator('#ready').waitFor({ state: 'hidden' })
    }, { ...phone, viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' }))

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

  for (const [name, options] of [['desktop', {}], ['phone', phone]])
    test('summarizes the project before the film on ' + name, (t) =>
      visit(t, async (page) => {
        await to(page, 'see')
        await at(page, 'see')
        const summary = page.locator('#see')
        assert.equal(await summary.locator('h2').textContent(), 'Why try Fledgent?')
        assert.deepEqual(await summary.locator('li b').allTextContents(), ['Switch tools freely', 'Your project learns', 'No extra API key'])
        assert.equal(await summary.locator('.clients canvas:visible').count(), 3)
        assert.match(await summary.locator('li').first().textContent(), /Claude Code, Codex and OpenCode/)
        assert.equal(await summary.locator('[data-get]').getAttribute('href'), await page.locator('#get [data-get]').getAttribute('href'))
        assert.equal(await page.locator('#center + #see + #film').count(), 1)
        const bounds = await summary.locator('.words').boundingBox()
        assert.ok(bounds.y >= 54 && bounds.y + bounds.height < page.viewportSize().height)
        await summary.getByRole('link', { name: /Watch demo/ }).click()
        await at(page, 'film')
        await page.waitForFunction(() => document.querySelector('#video').currentTime > 0)
      }, options))

  for (const [name, options] of [['desktop', {}], ['phone', phone]])
    test('offers the next chapter on ' + name, (t) =>
      visit(t, async (page) => {
        const guide = page.locator('#advance')
        await guide.click()
        await at(page, 'sync')
        assert.equal(await guide.getAttribute('href'), '#memory')
        await page.locator('#sync .problem-nav a').click()
        await at(page, 'center')
        await guide.click()
        await at(page, 'see')
        await to(page, 'film')
        await at(page, 'film')
        assert.equal(await guide.getAttribute('href'), '#faq')
        await guide.click()
        await at(page, 'faq')
        assert.equal(await guide.getAttribute('href'), '#get')
        await guide.click()
        await at(page, 'get')
        await page.locator('#advance[href="#top"]').waitFor()
        assert.ok(await guide.getByText('Back to top').isVisible())
        await guide.click()
        await at(page, 'top')
      }, options))

  test('continues from the demo without solving the next problem', (t) =>
    visit(t, async (page) => {
      await to(page, 'sync')
      await page.locator('#sync [data-solve]').click()
      await button(page, 'Skip setup').click()
      await page.locator('#solved').waitFor()
      await page.locator('#advance[href="#memory"]').waitFor()
      await page.mouse.wheel(0, 100)
      await at(page, 'memory')
      await page.locator('#solved').waitFor({ state: 'hidden' })
      assert.equal(await page.evaluate(() => Fl.page.stage.planets.filter((p) => p.solved).length), 1)
    }, { reducedMotion: 'reduce' }))

  test('scrolling in a long recap reads the panel before continuing', (t) =>
    visit(t, async (page) => {
      await to(page, 'tasks')
      await page.locator('#tasks [data-solve]').tap()
      await button(page, 'Skip setup').tap()
      await button(page, 'Skip to end', '#solved').tap()
      await page.locator('#advance[href="#ready"]').tap()
      assert.ok(await page.locator('#ready').evaluate((el) => el.scrollTop > 0))
      assert.ok(await page.locator('#ready').isVisible())
      await page.locator('#advance[href="#see"]').tap()
      await at(page, 'see')
    }, { ...phone, viewport: { width: 844, height: 390 }, reducedMotion: 'reduce' }))

  test('setup offers a scroll hint only when more of the form is below', (t) =>
    visit(t, async (page) => {
      await to(page, 'center')
      await page.locator('#center .start').tap()
      const hint = page.locator('dialog.win .scroll-more')
      await hint.tap()
      assert.ok(await page.locator('dialog.win .obMain').evaluate((el) => el.scrollTop > 0))
      await page.locator('dialog.win .obMain').evaluate((el) => el.scrollTop = el.scrollHeight)
      await hint.waitFor({ state: 'hidden' })
      await page.locator('dialog.win .winEnds button').tap()
      await at(page, 'center')
    }, { ...phone, viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' }))

  test('a playable example has its own scroll cue when it overflows', (t) =>
    visit(t, async (page) => {
      await page.locator('#center .start').tap()
      await create(page, 'corner-bakery')
      await button(page, 'Solve all', '#hud').tap()
      await button(page, 'Try it', '#ready').tap()
      await page.setViewportSize({ width: 680, height: 300 })
      await page.locator('#try .scroll-more').tap()
      assert.ok(await page.locator('#try .try-page').evaluate((el) => el.scrollTop > 0))
      await page.locator('#try .x').tap()
      assert.ok(await page.locator('#ready').isVisible())
    }, { ...phone, reducedMotion: 'reduce' }))

  test('plays the film from any of its parts', (t) =>
    visit(t, async (page) => {
      await to(page, 'film')
      await page.locator('#cuts button', { hasText: 'Results' }).click()
      await page.waitForFunction(() => document.querySelector('#video').currentTime > 43)
      const movie = await page.locator('#video').evaluate((v) => [v.videoWidth, v.videoHeight, Math.round(v.duration)])
      assert.deepEqual(movie, [1920, 1080, 60])
      await page.locator('#cuts button', { hasText: 'Save a rule' }).click()
      await page.waitForFunction(() => Math.abs(document.querySelector('#video').currentTime - 28) < 1)
      await to(page, 'faq')
      await page.waitForFunction(() => document.querySelector('#video').paused)
    }))

  test('works on a phone', (t) =>
    visit(
      t,
      async (page) => {
        await page.locator('#center [data-create]').tap()
        await create(page, 'pocket-shop', 'A shop for very small things.')
        await page.locator('#hud li button').nth(5).tap()
        await page.locator('#solved h2', { hasText: 'Say it once. It stays.' }).waitFor()
        // The card has the lower part for itself.
        assert.equal(await page.locator('#hud').isVisible(), false)
        await button(page, 'Skip to end', '#solved').tap()
        await page.locator('#ready').waitFor({ timeout: 2000 })
        await good(page, 8)
        assert.equal(await page.locator('#ready .fixes li:visible').count(), 8)
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      },
      phone,
    ))

  test('says on a phone what everything is that one can press', (t) =>
    visit(
      t,
      async (page) => {
        await named(page, 'the first picture')
        await page.locator('#center [data-create]').tap()
        await button(page, 'Choose folder').waitFor()
        await named(page, 'the first step')
        await button(page, 'Choose folder').tap()
        await page.locator('dialog.win .osItem', { hasText: 'support-bot' }).tap()
        await named(page, 'the folders')
        await button(page, 'Select Folder').tap()
        await button(page, /^Fix/).waitFor()
        await named(page, 'what was found')
        await button(page, /^Fix/).tap()
        await button(page, 'Continue').tap()
        await button(page, 'Finish setup').tap()
        await page.locator('#hud').waitFor()
        await named(page, 'the ship')
        await page.locator('#hud li button').first().tap()
        await page.locator('#solved h2').waitFor()
        await named(page, 'a solved planet')
        await page.locator('#solved .x').tap()
        await button(page, 'Solve all', '#hud').tap()
        await page.locator('#ready').waitFor()
        await named(page, 'the project is ready')
        await button(page, 'Why try Fledgent?', '#ready').tap()
        await at(page, 'see')
        await named(page, 'the project summary')
        assert.ok(await page.locator('#see .to-film').isVisible())
      },
      phone,
    ))

  test('works without movement', (t) =>
    visit(
      t,
      async (page) => {
        await page.locator('#center [data-create]').click()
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
          await page.locator('#center [data-create]').click()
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
      await page.locator('#center [data-create]').click()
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
        assert.equal(await page.locator('[data-create]:visible, [data-solve]:visible, .corner:visible').count(), 0)
        assert.equal(await page.locator('.spot:visible').count(), 8)
        assert.equal(await page.locator('.issue:visible').count(), 24)
        assert.equal(await page.locator('#center .progress-story > div:visible').count(), 3)
        assert.equal(await page.locator('#center .journey button:disabled').count(), 3)
        assert.equal(await page.locator('#see li:visible').count(), 3)
        assert.ok(await page.locator('#video[controls]').isVisible())
        assert.match(await page.locator('#names').textContent(), /\w+ and \w+/)
      },
      { ...phone, javaScriptEnabled: false, live: false },
    ))
})
