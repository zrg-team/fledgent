// The work pages on the real app: files of a project, the real preview server and a client that only acts.
// It needs a build and Playwright. The sample has its own test, `modes.browser.mjs`.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import { home, until } from './home.mjs'
import { workClient } from './workClient.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const shots = process.env.MODES_SHOTS
const svg = (color) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="${color}"/></svg>`
const again = 'It was late. 🌙'
const story = `# Harbor\n\n${again}\n\nThe boats had gone.\n\n${again}\n`

async function project(t, mode, files) {
  const w = await home(t, { claude: workClient })
  const id = w.init('atlas'),
    plain = w.init('plain')
  for (const [name, content] of Object.entries(files)) w.put('atlas/' + name, content)
  w.start()
  await w.mode(id, mode)
  // The page of this test has no real address, and from such a page Chromium blocks every local server.
  const browser = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks'] })
  const p = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  t.after(async () => {
    await browser.close()
    assert.deepEqual(errors, [])
  })
  p.setDefaultTimeout(12000)
  await p.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url())
    // The preview server has an address of its own.
    if (url.hostname === '127.0.0.1') return route.continue()
    if (url.host !== 'localhost') return route.abort()
    if (url.pathname === '/rpc') {
      const ask = req.postDataJSON()
      // Nothing opens on the screen of this computer.
      if (ask.op === 'previewShow') return route.fulfill({ json: { ok: true, data: null } })
      return route.fulfill({ json: await w.reply(ask) })
    }
    if (req.method() !== 'GET') return route.fulfill({ json: {} })
    const name = url.pathname === '/' ? '/index.html' : url.pathname
    if (!/^\/(parts\/)?[\w.-]+\.(js|css|html)$/.test(name)) return route.abort()
    await route.fulfill({ path: 'dist/ui' + name })
  })
  const l = (s) => p.locator(s)
  const open = async () => {
    await p.goto('http://localhost/')
    await l('.projectOpen[aria-label*="atlas"]').click()
  }
  await open()
  const send = async (text) => {
    await l('.ask textarea').fill(text)
    await l('.ask button[type=submit]').click()
  }
  const shot = async (name) => shots && p.screenshot({ path: path.join(shots, name + '.png') })
  const shown = (name) => l('.workStrip [aria-pressed=true]').filter({ hasText: name }).waitFor()
  const turns = () =>
    fs
      .readFileSync(w.env.OPENCODE_DB + '.turns', 'utf8')
      .trim()
      .split('\n')
      .map((x) => JSON.parse(x))
  return { w, id, plain, p, l, open, send, shot, shown, turns }
}

test(
  'a picture of the project is pointed at, changed, compared and approved',
  { timeout: 120000 },
  async (t) => {
    const { w, p, l, open, send, shot, shown, turns } = await project(t, 'images', {
      'posters/cover.svg': svg('#b3472f'),
      'broken.png': 'not a picture',
    })
    assert.equal(await l('[role=tab][aria-selected=true]').getAttribute('id'), 'agentTab-artboard')
    await l('.workPick').selectOption({ label: 'cover' })
    const room = p.frameLocator('.pvScreen iframe').locator('.picture-room img')
    await room.waitFor()
    await l('.workPoint').click()
    await p.frameLocator('.pvScreen iframe').locator('.picture-room[style*=crosshair]').waitFor()
    const box = await room.boundingBox()
    await p.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.75)
    assert.match(await l('.workAbout .chip[data-on]').innerText(), /25\.\d.*7[45]\.\d/)
    // The arrow keys move it, and Enter ends that.
    await l('.workPoint').click()
    await p.waitForFunction(() => document.activeElement?.tagName === 'IFRAME')
    await p.keyboard.press('Shift+ArrowRight')
    await p.keyboard.press('Enter')
    await l('.workPoint[aria-pressed=false]').waitFor()
    assert.match(await l('.workAbout .chip[data-on]').innerText(), /35\.\d.*7[45]\.\d/)
    await send('Change the color here')
    await l('.workMade').waitFor()
    await shown('v2')
    const [turn] = turns()
    assert.match(turn.input, /35\.\d% of the width from the left, 7[45]\.\d% of the height from the top/)
    assert.match(await l('.workFacts').innerText(), /By Main · Claude Code/)
    await l('.workMade').getByRole('button', { name: 'Compare' }).click()
    await l('.workSide').nth(1).waitFor()
    await p.waitForTimeout(shots ? 800 : 0)
    await shot('real-compare')
    await l('.workTools').getByRole('button', { name: 'Approve' }).click()
    await l('.workTools').getByRole('button', { name: 'Approved' }).waitFor()
    await l('.workTools').getByRole('button', { name: 'Compare' }).click()
    // Another program changes the approved file, and the page says so by itself.
    fs.writeFileSync(path.join(w.base, 'atlas/posters/cover-v2.svg'), svg('#123456') + '\n')
    await l('.workFacts em').waitFor({ timeout: 20000 })
    // A file that no browser can show is named as such, and one can still talk about it.
    await l('.workPick').selectOption({ label: 'broken' })
    await p.getByText('This picture can not be shown here.').waitFor()
    await send('What is wrong with it?')
    await l('.answerText').waitFor()
    // Everything is there after a new start.
    await open()
    await l('.workPick').selectOption({ label: 'cover' })
    await l('.answerText').waitFor()
    await shown('v2')
    await l('.replyWho .chatSession').first().click()
    await l('#agentTab-agentTerminals[aria-selected=true]').waitFor()
  },
)

test(
  'a passage that stands there twice reaches the client as the right one',
  { timeout: 120000 },
  async (t) => {
    const { w, p, l, send, shown, turns, shot } = await project(t, 'writing', { 'story.md': story })
    await l('.workText').focus()
    for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowDown')
    assert.equal(await l('.workText mark').innerText(), again)
    await shot('real-text')
    // While it is being written about, somebody else saves the file.
    await l('.ask textarea').fill('Change it')
    w.put('atlas/story.md', story.replace('had gone', 'were gone'))
    await l('.ask button[type=submit]').click()
    await l('.workProblem').waitFor()
    assert.equal(await l('.ask textarea').inputValue(), 'Change it')
    await p.getByText('The boats were gone.').waitFor()
    // The selection goes along to where the same words are now.
    assert.equal(await l('.workText mark').innerText(), again)
    await l('.ask button[type=submit]').click()
    await l('.workMade').waitFor()
    await shown('v2')
    const [turn] = turns()
    assert.match(
      turn.input,
      /line 7: "It was late\. 🌙" This text stands there 2 times, and number 2 is meant/,
    )
    await l('.workText').filter({ hasText: 'made by' }).waitFor()
    assert.match(fs.readFileSync(path.join(w.base, 'atlas/story.md'), 'utf8'), /were gone/)
  },
)

test(
  'a video plays from the preview server, and a moment of it is marked',
  { timeout: 120000 },
  async (t) => {
    const film = Buffer.from(fs.readFileSync('apps/ui/src/demo/cut1.txt', 'utf8'), 'base64')
    const { p, l, send, shot, turns } = await project(t, 'video', {
      'harbor.webm': film,
      'damaged.webm': 'no video',
    })
    await l('.workPick').selectOption({ label: 'harbor' })
    await l('.workTime output').filter({ hasText: '/ 00:07.9' }).waitFor()
    const player = p.frameLocator('.pvScreen iframe').locator('video')
    await player.evaluate(
      (v) => new Promise((done) => ((v.onseeked = () => done()), (v.currentTime = 3))),
    )
    await l('.workTime output').filter({ hasText: '00:03.0' }).waitFor()
    await l('.workTime button').first().click()
    await shot('real-video')
    await send('What happens here?')
    await l('.answerText').waitFor()
    assert.match(turns()[0].input, /Selected time: 00:03\.0\./)
    await l('.workPick').selectOption({ label: 'damaged' })
    await p.getByText('This video can not be played here.').waitFor()
  },
)

test('the page follows what somebody changes in project.json', { timeout: 120000 }, async (t) => {
  const art = { 'art/cover.svg': svg('teal'), 'art/cover-v2.svg': svg('navy'), 'story.md': story }
  const { w, id, p, l, shown, shot } = await project(t, 'images', art)
  const about = path.join(w.env.FLEDGENT_HOME, 'projects', id, 'files/project.json')
  const read = () => JSON.parse(fs.readFileSync(about, 'utf8'))
  const write = (next) => fs.writeFileSync(about, JSON.stringify(next, null, 2))
  await l('#agentTab-artboard').click()
  await shown('v2')
  await l('.workTools').getByRole('button', { name: 'Approve' }).click()
  await l('.workStrip [aria-pressed=true] svg').waitFor()
  const [{ file, sha256 }] = read().approved
  assert.equal(file, 'art/cover-v2.svg')
  // The first version counts now, and what is in its file is something else than what was approved.
  write({ ...read(), approved: [{ file: 'art/cover.svg', sha256 }] })
  await l('.workStrip button')
    .filter({ hasText: 'v1' })
    .locator('svg[data-stale]')
    .waitFor({ timeout: 30000 })
  await shot('file-approved')
  // Another type has other tabs, without a start of the app.
  write({ ...read(), mode: 'writing' })
  await l('#agentTab-artboard').waitFor({ state: 'detached', timeout: 30000 })
  await shot('file-type')
  // A type that this version does not know opens as a generic one, and stays in the file.
  write({ ...read(), mode: 'podcast' })
  const now = async () => (await w.ask({ op: 'list' })).agents.find((a) => a.id === id)
  await until(async () => (await now()).mode === 'podcast', 'the unknown type', 30000)
  await l('#agentTab-home').waitFor()
  await w.mode(id, 'images')
  await l('#agentTab-artboard').waitFor({ timeout: 30000 })
  assert.equal(read().mode, 'images')
  // Both have chosen another type, and the page names them as everywhere else.
  const { version } = await now()
  write({ ...read(), mode: 'writing' })
  assert.equal((await w.reply({ op: 'setMode', id, version, mode: 'video' })).ok, true)
  await p.getByRole('button', { name: 'Project settings' }).first().click()
  await l('.pfSides').getByText('Type: Video').waitFor({ timeout: 30000 })
  await l('.pfSides').getByText('Type: Writing').waitFor()
  await shot('file-both')
})

test(
  'a project without any work says how to begin, and a generic one is as before',
  { timeout: 90000 },
  async (t) => {
    const { p, l, shot } = await project(t, 'images', {})
    await p.getByText('No pictures yet').waitFor()
    await shot('real-empty')
    await l('.blank .btn.primary').click()
    await p.getByRole('dialog').first().waitFor()
    await p.keyboard.press('Escape')
    await l('.sideAgents .sideItem').filter({ hasText: 'plain' }).click()
    await l('#agentTab-home[aria-selected=true]').waitFor()
    await l('#agentTab-artboard').waitFor({ state: 'detached' })
    assert.equal(
      await l('.barTools')
        .getByRole('button', { name: /latest work/ })
        .count(),
      0,
    )
  },
)
