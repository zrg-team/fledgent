// The still pictures of the landing page, taken from its own solar system. Run it again after changes to what one sees of
// the system, with Playwright and Chrome or Chromium: node scripts/pages-stills.mjs [sky] [sky-tall] [system] [cover]
//
//   sky, sky-tall   full-detail first frames for wide and upright windows, before the live system takes over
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
  sky: { width: 2048, height: 976, scale: 2, sun: [0.636, 0.505], units: 504, far: 345, pitch: 0.33 },
  'sky-tall': { width: 768, height: 2040, scale: 2, sun: [0.5, 0.72], units: 180, far: 476, pitch: 0.55 },
  system: { width: 1600, height: 900, solved: true },
  cover: { width: 1200, height: 630, solved: true, words: true },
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
      const [w, h] = stage.R.size
      if (w < innerWidth * devicePixelRatio - 1 || h < innerHeight * devicePixelRatio - 1)
        throw Error('The renderer scaled down the opening picture to ' + w + 'x' + h)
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
        stage.look({ at: [0, 0, 0], yaw: 0, pitch: how.pitch, far: how.far, blur: 0, fov, shift: [2 * how.sun[0] - 1, 1 - 2 * how.sun[1]] }, { cut: true })
        stage.still(0)
      }
      pose()
    }, how)
    // One more picture, for which everything is loaded. The page lets some seconds pass when its size changes, and it has
    // just lost its scroll bar. So everything goes back to its place.
    await page.waitForTimeout(900)
    await page.evaluate(() => pose())
    await page.waitForTimeout(300)
    // Encode at the capture resolution, without a second resize or a low-quality intermediate frame.
    const png = (await page.screenshot()).toString('base64')
    const encoded = await page.evaluate(async ([png, type, quality]) => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + png
      await image.decode()
      const c = document.createElement('canvas')
      c.width = image.width
      c.height = image.height
      c.getContext('2d').drawImage(image, 0, 0)
      return c.toDataURL(type, quality).split(',')[1]
    }, [png, how.words ? 'image/jpeg' : 'image/webp', how.solved ? 0.9 : 0.94])
    const file = name + (how.words ? '.jpg' : '.webp'),
      data = Buffer.from(encoded, 'base64')
    await writeFile(new URL(file, root), data)
    console.log(file, Math.round(data.length / 1024) + ' KB')
    await page.close()
  }
} finally {
  await browser.close()
  server.close()
}
