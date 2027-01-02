// The types of projects in the sample, which has one of each with `#types`. It needs a build and Playwright.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
const { chromium } = createRequire(import.meta.url)('playwright')
const sample =
  pathToFileURL(path.resolve(process.env.MODES_PREVIEW || 'dist/preview.html')).href + '#types'
const shots = process.env.MODES_SHOTS

async function open(t, { width = 1440, locale = 'en-US', scheme = 'dark' } = {}) {
  const browser = await chromium.launch()
  const page = await browser.newPage({ locale, viewport: { width, height: 900 }, colorScheme: scheme })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  t.after(async () => {
    await browser.close()
    assert.deepEqual(errors, [])
  })
  page.setDefaultTimeout(8000)
  // The theme follows the system here, and the system is the one of this test.
  await page.addInitScript(() => self === top && localStorage.setItem('ra_theme', 'system___same'))
  await page.goto(sample)
  assert.equal(await page.evaluate(() => document.documentElement.dataset.scheme), scheme)
  const l = (s) => page.locator(s)
  const project = async (name) => {
    await l('.sideAgents .sideItem').filter({ hasText: name }).first().click()
    await page.waitForFunction(
      (name) => document.querySelector('.agentPick')?.textContent.includes(name),
      name,
    )
  }
  const tab = (id) => l('#agentTab-' + id)
  const opened = () => l('[role=tab][aria-selected=true]').getAttribute('id')
  const shot = async (name) => shots && page.screenshot({ path: path.join(shots, name + '.png') })
  const send = async (text) => {
    await l('.ask textarea').fill(text)
    await l('.ask button[type=submit]').click()
  }
  return { page, l, project, tab, opened, shot, send }
}
/** Nothing sticks out of the window. */
const fits = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

test('each type opens on its own page, and the tabs, the keyboard and the switcher agree', async (t) => {
  const { page, l, project, tab, opened } = await open(t)
  await project('night-passage')
  assert.equal(await opened(), 'agentTab-artboard')
  const order = await l('[role=tab]').evaluateAll((all) => all.map((x) => x.id.slice(9)))
  assert.deepEqual(order.slice(0, 6), [
    'artboard',
    'gallery',
    'home',
    'running',
    'agentTerminals',
    'tasks',
  ])
  assert.equal(new Set(order).size, order.length)
  await tab('artboard').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  assert.equal(await opened(), 'agentTab-gallery')
  // A page for work becomes the one of the next project, and a shared page stays.
  await project('harbor-cut')
  assert.equal(await opened(), 'agentTab-shots')
  await project('tidepool')
  assert.equal(await opened(), 'agentTab-home')
  const software = await l('[role=tab]').evaluateAll((all) => all.map((x) => x.id.slice(9)))
  assert.deepEqual(software.slice(0, 6), ['home', 'running', 'agentTerminals', 'files', 'tasks', 'team'])
  await tab('files').click()
  await project('island-letters')
  assert.equal(await opened(), 'agentTab-files')
  await tab('home').click()
  await l('.barTools')
    .getByRole('button', { name: /island-letters/ })
    .click()
  assert.equal(await opened(), 'agentTab-draft')
  // The search leads to the same pages, and only to those that this project has.
  await page.keyboard.press('Control+k')
  await page.keyboard.type('Changes')
  await page
    .getByRole('option', { name: /Changes/ })
    .first()
    .click()
  assert.equal(await opened(), 'agentTab-changes')
})

test('a place in a picture goes with the message, and the new version belongs to it', async (t) => {
  const { page, l, project, shot, send, tab } = await open(t)
  await project('night-passage')
  await l('.workPoint').click()
  // The cursor says when the picture takes a place.
  await page.frameLocator('.pvScreen iframe').locator('.picture-room[style*=crosshair]').waitFor()
  const box = await l('.pvScreen iframe').boundingBox()
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5)
  await l('.workAbout .chip[data-on]').waitFor()
  assert.equal(await l('.workPoint').getAttribute('aria-pressed'), 'false')
  await send('Make the moon larger')
  // What was selected belongs to that message now.
  assert.equal(await l('.workAbout .chip[data-on]').count(), 0)
  assert.match(await l('.workNote').innerText(), /^v2 · Point 5/)
  await l('.workDoing[data-state]').waitFor()
  await shot('picture-works')
  // Somebody looks at another project meanwhile.
  await project('harbor-cut')
  assert.equal(await l('.workNote').count(), 0)
  await project('night-passage')
  await l('.workMade').waitFor()
  await l('.workStrip [aria-pressed=true]').filter({ hasText: 'v3' }).waitFor()
  await l('.workMade').getByRole('button', { name: 'Compare' }).click()
  assert.equal(await l('.workSide').count(), 2)
  await shot('picture-compare')
  await l('.workTools').getByRole('button', { name: 'Approve' }).click()
  await l('.workTools').getByRole('button', { name: 'Approved' }).waitFor()
  // The place of a message is shown again in the version that it was about.
  await l('.workNote').click()
  await l('.workStrip [aria-pressed=true]').filter({ hasText: 'v2' }).waitFor()
  await l('.workAbout .chip[data-on]').waitFor()
  await l('.workMade').waitFor()
  // The session of the reply is an ordinary one.
  await tab('home').click()
  await l('.barTools')
    .getByRole('button', { name: /night-passage/ })
    .waitFor()
})

test('what is written and selected stays with its version and its project', async (t) => {
  const { page, l, project, send } = await open(t)
  await project('night-passage')
  await l('.ask textarea').fill('A note about the train')
  await l('.workStrip button').filter({ hasText: 'v1' }).click()
  assert.equal(await l('.ask textarea').inputValue(), 'A note about the train')
  assert.match(await l('.workAbout').innerText(), /v1/)
  await l('.workPick').selectOption({ label: 'ticket' })
  assert.equal(await l('.ask textarea').inputValue(), '')
  await project('island-letters')
  assert.equal(await l('.ask textarea').inputValue(), '')
  await project('night-passage')
  await l('.workPick').selectOption({ label: 'night-passage' })
  assert.equal(await l('.ask textarea').inputValue(), 'A note about the train')
  // A new version does not take the page away from somebody who is writing.
  await send('Warmer windows')
  await l('.ask textarea').fill('And then')
  await l('.workMade').waitFor()
  assert.match(await l('.workStrip [aria-pressed=true]').innerText(), /v1/)
  assert.equal(await l('.ask textarea').inputValue(), 'And then')
  await page.getByRole('button', { name: 'v3 is newer' }).click()
  assert.match(await l('.workStrip [aria-pressed=true]').innerText(), /v3/)
  assert.equal(await l('.ask textarea').inputValue(), 'And then')
})

test('a passage is chosen with the mouse or the keyboard, also where it stands twice', async (t) => {
  const { page, l, project, send, shot } = await open(t)
  await project('island-letters')
  const text = l('.workText')
  await text.focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  const repeated = 'There was a letter. There was always a letter.'
  assert.equal(await l('.workText mark').innerText(), repeated)
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowDown')
  assert.equal(await l('.workText mark').innerText(), repeated)
  assert.equal(
    await text.evaluate(
      (el) => el.textContent.indexOf(el.querySelector('mark').textContent) < el.firstChild.length,
    ),
    true,
  )
  await shot('text-selected')
  await send('Should this stay?')
  await l('.answerText').waitFor()
  // A question changes nothing.
  assert.equal(await l('.workMade').count(), 0)
  assert.equal(await l('.workStrip button').count(), 2)
  await l('.workNote').click()
  assert.equal(await l('.workText mark').innerText(), repeated)
  await send('Say it in another way')
  await l('.workMade').waitFor()
  await l('.workStrip [aria-pressed=true]').filter({ hasText: 'v3' }).waitFor()
  assert.equal((await text.innerText()).split(repeated).length, 2)
  const line = await text.evaluate((el) => {
    const range = document.createRange()
    const at = el.firstChild.data.indexOf('Mara')
    range.setStart(el.firstChild, at)
    range.setEnd(el.firstChild, at + 4)
    const { left, top, width, height } = range.getBoundingClientRect()
    return { left, width, y: top + height / 2 }
  })
  await page.mouse.move(line.left + 1, line.y)
  await page.mouse.down()
  await page.mouse.move(line.left + line.width, line.y, { steps: 4 })
  await page.mouse.up()
  assert.equal(await l('.workText mark').innerText(), 'Mara')
})

test('a moment of a video, and everything between two of them, goes with the message', async (t) => {
  const { page, l, project, send, shot } = await open(t)
  await project('harbor-cut')
  const player = page.frameLocator('.pvScreen iframe').locator('video')
  const jump = (to) =>
    player.evaluate(
      (v, to) => new Promise((done) => ((v.onseeked = () => done()), (v.currentTime = to))),
      to,
    )
  await l('.workTime output').filter({ hasText: '/ 00:07.9' }).waitFor()
  await jump(2)
  await l('.workTime output').filter({ hasText: '00:02.0' }).waitFor()
  await l('.workTime button').first().click()
  await jump(4.5)
  await l('.workTime output').filter({ hasText: '00:04.5' }).waitFor()
  await l('.workTime').getByRole('button', { name: 'Up to here' }).click()
  assert.match(await l('.workAbout .chip[data-on]').innerText(), /00:02\.0.+00:04\.5/)
  await shot('video-selected')
  await send('Hold the sunset longer')
  await l('.workMade').waitFor()
  assert.match(await l('.workNote').innerText(), /00:02\.0/)
})

test('a mention, the menu and another client decide who gets the message', async (t) => {
  const { page, l, project, tab, send, shot } = await open(t)
  await project('night-passage')
  const whom = l('.whom[aria-haspopup=menu][aria-label]')
  assert.match(await whom.innerText(), /^Main · Claude Code/)
  await whom.click()
  await page.getByRole('menuitemradio', { name: 'Codex' }).click()
  assert.match(await whom.innerText(), /^Main · Codex/)
  await send('What works here?')
  await l('.replyWho').filter({ hasText: 'Codex' }).waitFor()
  // Choosing Main again goes back to the client of the project.
  await whom.click()
  await page.getByRole('menuitemradio', { name: /^Main/ }).click()
  assert.match(await whom.innerText(), /^Main · Claude Code/)
  // Nobody has become a member by that.
  await tab('team').click()
  await page.getByRole('heading', { name: 'Who works on night-passage?' }).waitFor()
  await page.getByRole('button', { name: 'Browse roles' }).click()
  await l('dialog.rolePicker .role').first().click()
  await l('dialog.rolePicker').getByRole('button', { name: 'Add member' }).click()
  await l('dialog.rolePicker').waitFor({ state: 'detached' })
  await tab('artboard').click()
  await whom.click()
  const people = page.locator('.workPeople .pickList [role=menuitemradio]')
  assert.equal(await people.count(), 2)
  await shot('recipient')
  const name = await people.nth(1).locator('.cut').first().innerText()
  await page.keyboard.press('Escape')
  await l('.ask textarea').fill('@' + name.slice(0, 2))
  await l('.mentionPicker [role=option]').first().click()
  assert.match(await l('.whom.addressed').innerText(), new RegExp('^' + name))
  await l('.ask textarea').pressSequentially('what do you think?')
  await l('.ask button[type=submit]').click()
  await l('.replyWho').filter({ hasText: name }).waitFor()
  assert.match(await whom.innerText(), new RegExp('^' + name))
  // The chat of the team does not have any of this.
  await tab('team').click()
  await l('.teamPage .seg button').nth(1).click()
  assert.equal(await page.getByText('What works here?').count(), 0)
})

test('a message can be stopped, and its session opens from the reply', async (t) => {
  const { l, project, opened, send } = await open(t)
  await project('harbor-cut')
  await send('Make it slower')
  await l('.stopReply').first().click()
  await l('.messageProblem').filter({ hasText: 'Stopped' }).waitFor()
  await l('.workDoing[data-state=stopped]').waitFor()
  assert.equal(await l('.workStrip button').count(), 2)
  await send('Is this better?')
  await l('.replyWho .chatSession').first().click()
  assert.equal(await opened(), 'agentTab-agentTerminals')
})

for (const locale of ['en-US', 'vi-VN'])
  for (const scheme of ['dark', 'light'])
    test(`narrow and wide windows have room for everything, ${locale}, ${scheme}`, async (t) => {
      const { page, l, project, tab, shot } = await open(t, { locale, scheme })
      for (const width of [1440, 950, 820, 520, 400]) {
        await page.setViewportSize({ width, height: 840 })
        for (const [name, one, all] of [
          ['night-passage', 'artboard', 'gallery'],
          ['harbor-cut', 'screening', 'shots'],
          ['island-letters', 'draft', 'changes'],
        ]) {
          await page.evaluate(
            (name) =>
              [...document.querySelectorAll('.sideAgents .sideItem')]
                .find((x) => x.textContent.includes(name))
                .click(),
            name,
          )
          await tab(one).click()
          await l('.workMain, .workChat').first().waitFor()
          await page.waitForTimeout(120)
          const where = `${name} ${width} ${locale} ${scheme}`
          assert.ok(await fits(page), where)
          const out = await page.evaluate(() => {
            const room = document.querySelector('.workPage').getBoundingClientRect()
            const inside = ':is(button, select, textarea, output)'
            return [...document.querySelectorAll(`.workPage ${inside}, .viewBar ${inside}`)]
              .filter((x) => x.offsetParent && !x.closest('.fitAll, [hidden]'))
              .filter((x) => {
                const r = x.getBoundingClientRect()
                return r.width && (r.left < room.left - 1 || r.right > room.right - 1)
              })
              .map((x) => x.className + ' ' + x.textContent)
          })
          assert.deepEqual(out, [], where)
          await shot([one, width, locale.slice(0, 2), scheme].join('-'))
          if (width < 900) {
            await l('.barTools .seg button').nth(1).click()
            await l('.workChat textarea').waitFor()
            assert.ok(await fits(page), where)
            await shot([one, 'chat', width, locale.slice(0, 2), scheme].join('-'))
            await l('.barTools .seg button').nth(0).click()
          }
          await tab(all).click()
          await l('.workAll').waitFor()
          assert.ok(await fits(page), where)
          await shot([all, width, locale.slice(0, 2), scheme].join('-'))
        }
      }
    })
