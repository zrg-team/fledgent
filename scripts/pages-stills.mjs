// The still pictures of the landing page, taken from its own solar system. Run it again after changes to what one sees of
// the system, with Playwright and Chrome or Chromium: node scripts/pages-stills.mjs [sky] [sky-tall] [system] [cover]
//
//   sky, sky-tall   what is there before the system itself, for wide and for upright windows. index.html also gets a
//                   drawing of both with soft clouds, a sun, its orbits and its planets, so that the first bytes bring that.
//   system          for browsers without a graphics card, and behind the film
//   cover           for links to the page
//
// PAGES_CHANNEL=chrome takes the Chrome that is installed.
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { extname } from 'node:path'

const { chromium } = createRequire(import.meta.url)('playwright')
const root = new URL('../public/', import.meta.url)
const types = { '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' }

/**
 * The first picture shows more than any window does. `sun` is where the sun is in it, `units` how wide it is, and the
 * camera is the one of the first chapter in page/story.js. index.html places it with the same numbers.
 */
const pictures = {
  sky: { width: 1720, height: 820, scale: 1.25, sun: [0.636, 0.505], units: 504, far: 345, pitch: 0.33 },
  'sky-tall': { width: 640, height: 1700, scale: 1.25, sun: [0.5, 0.72], units: 180, far: 476, pitch: 0.55 },
  system: { width: 1600, height: 900, solved: true },
  cover: { width: 1200, height: 630, solved: true, words: true },
}
/** Runs in the page: the sun, the orbits and the planets as a drawing, in the places where the camera sees them. */
function draw() {
  const { stage } = Fl.page,
    n = (v) => String(Math.round(v * 10) / 10)
  // The world of the project comes only when there is a project.
  const lines = stage.space.orbits.filter((o) => o.id !== 'project').map((o) => {
    // A circle that one sees from the side is an ellipse. Its five numbers come from many points on it.
    const points = Array.from({ length: 60 }, (_, i) => stage.where(stage.space.place(o, (i / 60) * 2 * Math.PI)))
      .filter(Boolean)
      .map(([x, y]) => [x / 1000, y / 1000])
    const m = Array.from({ length: 5 }, () => Array(6).fill(0))
    for (const [x, y] of points) {
      const row = [x * x, x * y, y * y, x, y]
      for (let i = 0; i < 5; i++) {
        for (let k = 0; k < 5; k++) m[i][k] += row[i] * row[k]
        m[i][5] += row[i]
      }
    }
    for (let i = 0; i < 5; i++) {
      const best = m.slice(i).reduce((b, r, k) => (Math.abs(r[i]) > Math.abs(m[b][i]) ? i + k : b), i)
      ;[m[i], m[best]] = [m[best], m[i]]
      for (let k = 0; k < 5; k++) {
        if (k === i) continue
        const f = m[k][i] / m[i][i]
        for (let j = i; j < 6; j++) m[k][j] -= f * m[i][j]
      }
    }
    const [A, B, C, D, E] = m.map((r, i) => r[5] / r[i]),
      d = 4 * A * C - B * B,
      x = (B * E - 2 * C * D) / d,
      y = (B * D - 2 * A * E) / d,
      g = A * x * x + B * x * y + C * y * y + 1,
      root = Math.hypot(A - C, B),
      turn = Math.abs(B) < 1e-9 && A < C ? 0 : Math.atan2(-B, C - A) / 2,
      long = Math.sqrt((2 * g) / (A + C - root)),
      short = Math.sqrt((2 * g) / (A + C + root))
    return `<ellipse cx="${n(x * 1000)}" cy="${n(y * 1000)}" rx="${n(long * 1000)}" ry="${n(short * 1000)}" transform="rotate(${[(turn * 180) / Math.PI, x * 1000, y * 1000].map(n).join()})"/>`
  })
  const [x, y, far] = stage.where(stage.center.plus),
    u = stage.sizeOf(1.6 * Fl.orbits.SUN, far)
  // What is further away comes first. The sun is a ball of ten steps, see world/center.js.
  const discs = [{ at: [0, 0, 0], size: Fl.orbits.SUN, R: 9.7 }, ...stage.planets]
    .map((p) => ({ p, at: stage.where(p.at) }))
    .sort((a, b) => b.at[2] - a.at[2])
    .map(({ p, at: [x, y, far] }) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(stage.sizeOf(p.R * p.size, far))}" ${p.air ? `fill="${p.air}"` : 'class="sun"'}/>`)
  return `<g>${lines.join('')}</g>${discs.join('')}<path d="M${n(x - u)} ${n(y - u * 2.7)}h${n(u * 2)}v${n(u * 5.4)}h${n(-u * 2)}zM${n(x - u * 2.7)} ${n(y - u)}h${n(u * 5.4)}v${n(u * 2)}h${n(-u * 5.4)}z"/>`
}

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(pictures)

const server = createServer(async (req, res) => {
  const file = new URL(req.url, 'http://x').pathname.slice(1) || 'index.html'
  try {
    const data = await readFile(new URL(file, root))
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'text/plain' }).end(data)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const browser = await chromium.launch({ channel: process.env.PAGES_CHANNEL, args: ['--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  for (const name of wanted) {
    const { width, height, scale = 1, ...how } = pictures[name],
      tall = height > width
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, isMobile: tall, hasTouch: tall })
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.locator('html.live').waitFor()
    // The light around the planets is calculated in the background.
    await page.waitForTimeout(3500)
    await page.addStyleTag({
      content:
        ':root { scrollbar-width: none; scrollbar-gutter: auto !important } ' +
        (how.words
          ? `#air, .top nav, .top .quiet, .top .cta, .corner, .map, .hero p, .hero .acts, .spots, main > :not(.hero), .hud { display: none !important }
             .top { padding: 34px 46px !important } .brand { font-size: 32px; gap: 13px } .brand img { width: 52px; height: 52px }
             .hero { min-height: 630px !important; align-items: flex-end !important; padding: 0 46px 38px !important }
             .hero .words { max-width: none !important; width: 100% }
             h1 { font-size: 75px !important; flex-wrap: nowrap !important; white-space: nowrap; justify-content: center } .pixel { flex-wrap: nowrap !important }`
          : 'body > :not(#world) { visibility: hidden !important }'),
    })
    await page.evaluate((how) => {
      const { story, stage } = Fl.page
      stage.stop()
      stage.resize()
      story.held = true
      stage.R.begin(0)
      if (how.solved) {
        stage.ignite({ name: 'your-project', kind: 'globe' }, { now: true })
        for (let i = 0; i < stage.planets.length; i++) stage.solve(i, true)
        stage.state.veilGoal = how.words ? [0, 0, 0.3, 0.94, 0, 0.8, 0.5, 0.5] : [0, 0, 0, 0, 0, 0.5, 0.5, 0.5]
      } else {
        // The dark behind the words and in the corners depends on the window, so the page puts it over the picture.
        const draw = stage.R.draw
        stage.R.draw = (s) => draw({ ...s, veil: [0, 0, 0, 0, 0, 0.5, 0.5, 0.5], grade: { ...s.grade, corners: 0 } })
      }
      /** Everything in its place, and the camera looks straight ahead, not a bit towards a pointer. */
      window.pose = () => {
        Object.assign(stage.camera, { look: [0, 0], lookGoal: [0, 0], turnBy: [0, 0], turnGoal: [0, 0] })
        if (how.solved) {
          // Everybody has a place in the picture where one sees them well.
          const where = how.words
            ? { sync: 2.25, memory: -2.3, tasks: 1.5, running: -0.95, credits: 2.3, grow: 0.95, skills: -1.7, nest: 0.3, project: 1.35 }
            : { sync: 2.42, memory: -2.45, tasks: 1.0, running: -0.72, credits: 2.02, grow: 0.5, skills: -1.75, nest: -0.45, project: 1.25 }
          for (const o of stage.space.orbits) o.angle = where[o.id]
          stage.look({ ...story.shots.wide, ...(how.words ? { shift: [0, 0.26], far: 415, pitch: 0.36 } : { shift: [0, -0.02], far: 400, pitch: 0.4 }) }, { cut: true })
          // At this moment the cursor in the face of Fledgent is there.
          stage.state.seconds = 0.4
          return stage.still(2)
        }
        for (const o of stage.space.orbits) o.angle = Fl.orbits[o.id].from
        stage.planets.forEach((p, i) => (p.spin = i * 1.3))
        const a = innerWidth / innerHeight,
          // An upright window has a wider lens, see `wide` in world/stage.js.
          lens = a < 1 ? 1.42 - 0.42 * Math.min(1, Math.max(0, (a - 0.45) / 0.55)) : 1,
          fov = (Math.atan((how.units / a) / (2 * how.far)) * 2 * 180) / Math.PI / lens
        stage.look({ at: [0, 0, 0], yaw: 0, pitch: how.pitch, far: how.far, fov, shift: [2 * how.sun[0] - 1, 1 - 2 * how.sun[1]] }, { cut: true })
        stage.still(0)
      }
      pose()
    }, how)
    // One more picture, for which everything is loaded. The page lets some seconds pass when its size changes, and it has
    // just lost its scroll bar. So everything goes back to its place.
    await page.waitForTimeout(900)
    await page.evaluate(() => pose())
    await page.waitForTimeout(300)
    const take = async () => (await page.screenshot()).toString('base64'),
      png = await take()
    /** The browser also packs it, so this needs nothing else. */
    const pack = (png, type, quality, wide, blur = 0) =>
      page.evaluate(
        async ([png, type, quality, wide, blur]) => {
          const image = new Image()
          image.src = 'data:image/png;base64,' + png
          await image.decode()
          const c = document.createElement('canvas'),
            k = (wide || image.width) / image.width
          c.width = image.width * k
          c.height = Math.round(image.height * k)
          const g = c.getContext('2d')
          g.imageSmoothingQuality = 'high'
          if (blur) {
            // Soft before it gets small, and the edges keep their color.
            const s = document.createElement('canvas')
            s.width = image.width
            s.height = image.height
            const b = s.getContext('2d')
            b.drawImage(image, 0, 0)
            b.filter = `blur(${blur}px)`
            b.drawImage(image, 0, 0)
            g.drawImage(s, 0, 0, c.width, c.height)
          } else g.drawImage(image, 0, 0, c.width, c.height)
          return c.toDataURL(type, quality).split(',')[1]
        },
        [png, type, quality, wide, blur],
      )
    const file = name + (how.words ? '.jpg' : '.webp'),
      data = Buffer.from(await pack(png, how.words ? 'image/jpeg' : 'image/webp', how.words ? 0.86 : how.solved ? 0.8 : 0.6), 'base64')
    await writeFile(new URL(file, root), data)
    let more = ''
    if (how.units) {
      const drawing = await page.evaluate(draw)
      // The clouds alone, without anything in front of them.
      await page.evaluate(() => {
        const { stage } = Fl.page,
          all = stage.R.draw
        stage.R.draw = (s) => all({ ...s, worlds: [], free: [], orbits: [], halos: [], points: [], light: { ...s.light, stars: 0, rays: 0 } })
        pose()
      })
      await page.waitForTimeout(300)
      const clouds = await pack(await take(), 'image/webp', 0.85, tall ? 12 : 26, 60)
      let html = await readFile(new URL('index.html', root), 'utf8')
      const put = (mark, text) => {
        if (!mark.test(html)) throw Error(`index.html has no place for ${name}`)
        html = html.replace(mark, (_, before, after) => before + text + after)
      }
      put(new RegExp(`(/\\* ${name} \\*/ url\\(data:image/webp;base64,)[^)]*(\\))`), clouds)
      put(new RegExp(`(<svg class="${tall ? 'tall' : 'wide'}"[^>]*>).*?(</svg>)`, 's'), drawing)
      await writeFile(new URL('index.html', root), html)
      more = `and in index.html ${clouds.length} letters for the clouds and ${drawing.length} for the drawing`
    }
    console.log(file, Math.round(data.length / 1024) + ' KB', more)
    await page.close()
  }
} finally {
  await browser.close()
  server.close()
}
