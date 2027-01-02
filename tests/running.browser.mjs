// Run against the standalone sample after building the UI.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const preview = pathToFileURL(resolve('dist/preview.html')).href

// Each page has its own browser context. Start Chromium only once, even during a release build.
let browser
before(async () => {
  browser = await chromium.launch()
})
after(async () => browser?.close())

async function open(t, options = {}) {
  const errors = []
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  const page = await browser.newPage({
    locale: 'en-US',
    viewport: { width: 1366, height: 820 },
    ...options,
  })
  page.on('pageerror', (error) => errors.push(error.stack ?? error.message))
  await page.goto(preview)
  page.setDefaultTimeout(7500)
  await page.locator('.sideAgents .sideItem').first().click()
  await page.locator('#agentTab-running').click()
  await page.locator('.rnBoard .wires path[data-wire][d]').first().waitFor({ state: 'attached' })
  await page.locator('.rnRow').first().locator('[data-kind=files]').waitFor()
  // A question of a session lies over its neighbors. `asks.browser.mjs` is about that.
  await page.locator('.rnCard .rnAsked').first().waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.rnAskPop').waitFor({ state: 'detached' })
  return page
}

test('Running traces a host across checkouts and a single task back to its owners', async (t) => {
  const page = await open(t)
  const board = page.locator('.rnBoard')
  const host = board.locator('.rnHost[data-port="host:fledgent"]')
  const cards = board.locator('.rnCard')
  const lead = board.locator('.rnRow').first()
  const ids = await cards.evaluateAll((els) => els.map((el) => el.dataset.port))
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(await board.locator('.rnGroup .rnPath').count(), 3)
  assert.equal(await host.locator('span').textContent(), '3')
  await host.click()
  await page.mouse.move(0, 0)
  assert.equal(await host.getAttribute('aria-pressed'), 'true')
  assert.equal(await board.locator('.rnCard[data-lit]').count(), 3)
  assert.equal(await board.locator('.rnCard[data-dim]').count(), 2)
  assert.equal(await board.locator('.rnPath[data-port=runs][data-lit]').count(), 1)
  assert.equal(await board.locator('[data-port=outside][data-dim]').count(), 1)

  // A child lights its ancestors without following their other outgoing wires.
  await lead.locator('.rnKids .rnOpen').first().focus()
  await lead.locator('.rnKids .rnTask[data-dim]').waitFor()
  assert.equal(await lead.locator('[data-kind=workflow][data-lit]').count(), 1)
  assert.equal(await lead.locator('.rnKids .rnTask[data-lit]').count(), 1)
  assert.equal(await board.locator('.rnCard[data-lit]').count(), 1)
  assert.equal(await board.locator('.rnHost[data-lit]').count(), 1)
  assert.equal(await board.locator('.rnPlace[data-lit]').count(), 1)
  await page.keyboard.press('Escape')
  assert.equal(await host.getAttribute('aria-pressed'), 'false')
  assert.equal(await board.locator('[data-dim]').count(), 0)
})

test('Running keeps session cards the same width with and without connected nodes', async (t) => {
  const page = await open(t)
  const standalone = page.locator('.rnRow > .rnCard:only-child').first()
  const withFiles = page.locator('.rnRow').first().locator('.rnCard')
  const width = (card) => card.evaluate((el) => el.offsetWidth)
  assert.equal(await width(standalone), await width(withFiles))
})

test('Running expands tasks without hiding file changes or servers and opens session details', async (t) => {
  const page = await open(t)
  const row = page.locator('.rnRow').first()
  const more = row.locator('.rnMore')
  const tasks = row.locator('.rnBranch .rnTask')
  const files = row.locator('[data-kind=files]')
  assert.equal(await tasks.count(), 4)
  assert.match(await more.textContent(), /2 more tasks/)
  await more.click()
  await row.locator('.rnMore[aria-expanded=true]').waitFor()
  assert.equal(await tasks.count(), 6)
  assert.match(await files.textContent(), /31 files changed/)
  assert.match(await files.textContent(), /projects\.ts/)
  assert.match(await row.locator('[data-kind=server]').textContent(), /3 MCP servers/)
  await more.click()
  await row.locator('.rnMore[aria-expanded=false]').waitFor()
  assert.equal(await tasks.count(), 4)
  const title = await row.locator('.rnWho b').textContent()
  await row.locator('.rnCard .rnOpen').click()
  const details = page.locator('.rnPane')
  await details.locator('.rnHead h2').waitFor()
  assert.equal(await details.locator('.rnHead h2').textContent(), title)
  await row.locator('.rnCard[data-chosen]').waitFor()
  await page.keyboard.press('Escape')
  await details.waitFor({ state: 'detached' })
})

test('Running shows the cadence on the map and the next calls in the timer details', async (t) => {
  const page = await open(t)
  await page.locator('.rnRow .rnMore[aria-expanded=false]').first().waitFor()
  const timer = page.locator('.rnTask[data-kind=timer]')
  const info = timer.locator('.rnSchedule')
  assert.match(await info.innerText(), /Every 15 minutes · 96\/day/)
  assert.doesNotMatch(await timer.innerText(), /8,23,38,53/)
  assert.equal(await timer.locator('.rnFollowing time').count(), 3)
  assert.ok((await timer.boundingBox()).height < 75, 'The example fits three lines on the map')
  assert.equal(await page.locator('.rnPane').count(), 0)
  const clock = info.locator('.rnRate span:last-child')
  const before = await clock.innerText()
  await page.waitForFunction(
    (text) => document.querySelector('.rnSchedule .rnRate span:last-child')?.innerText !== text,
    before,
  )
  await timer.locator('.rnOpen').click()
  const pane = page.locator('.rnPane')
  await pane.locator('.rnFollowing').waitFor()
  assert.equal(await pane.locator('.cmd code').textContent(), '8,23,38,53 * * * *')
  const times = await pane
    .locator('time')
    .evaluateAll((list) => list.map((el) => Date.parse(el.dateTime)))
  assert.equal(times.length, 4)
  assert.ok(times.every((at, i) => at === times[0] + i * 15 * 60_000))
})

test('Vietnamese Running stacks tasks and keeps controls in view with reduced motion', async (t) => {
  const page = await open(t, { locale: 'vi-VN', reducedMotion: 'reduce' })
  const board = page.locator('.rnBoard')
  await board.locator('.rnMore[aria-expanded=false]').waitFor()
  assert.equal(await board.locator('.rnFollowing time').count(), 3)
  await page.getByRole('button', { name: 'Xem thêm 2 tác vụ' }).click()
  await board.locator('.rnMore[aria-expanded=true]').waitFor()
  assert.match(await board.locator('.rnSchedule').innerText(), /Mỗi 15 phút · 96 lần\/ngày/)
  for (const width of [940, 740, 390, 320]) {
    await page.setViewportSize({ width, height: 820 })
    await page.waitForFunction(() => {
      const box = document.querySelector('.rnBoard').getBoundingClientRect()
      return box.left >= 0 && box.right <= innerWidth + 1
    })
    const overflow = await board
      .locator('.rnHost, .rnPath, .rnMore, .rnCard, .rnTakes, .rnTask, .rnOutside')
      .evaluateAll((els) =>
        els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className),
      )
    assert.deepEqual(overflow, [], String(width))
  }
  const lead = board.locator('.rnRow').first()
  const card = await lead.locator('.rnCard').boundingBox()
  const tasks = await lead.locator('.rnBranches').boundingBox()
  assert.ok(tasks.y >= card.y + card.height)
  const moving = await board.evaluate((el) =>
    el
      .getAnimations({ subtree: true })
      .some((a) => a.playState === 'running' && a.effect.getTiming().iterations === Infinity),
  )
  assert.equal(moving, false)

  // Keep navigation usable even when localized text and the counter share the toolbar.
  await page.locator('.rnFind input[type=search]').fill('file:projects.ts')
  await page
    .locator('.rnFindCount')
    .filter({ hasText: /^1\s*\/\s*2$/ })
    .waitFor()
  for (const control of ['input[type=search]', '.rnFindPrev', '.rnFindNext', '.rnFindClear']) {
    const box = await page.locator('.rnFind').locator(control).boundingBox()
    assert.ok(box && box.width > 0 && box.x >= 0 && box.x + box.width <= 321, control)
  }
  await page.locator('.rnFindNext').click()
  await page
    .locator('.rnFindCount')
    .filter({ hasText: /^2\s*\/\s*2$/ })
    .waitFor()
})

test('Running search cycles through matching files and drops old results when the query changes', async (t) => {
  const page = await open(t)
  const board = page.locator('.rnBoard')
  const input = page.locator('.rnFind input[type=search]')
  const current = board.locator('[data-kind=files][data-current-match]')
  const counter = (text) => page.locator('.rnFindCount').filter({ hasText: text }).waitFor()

  await page.keyboard.press('Control+f')
  await page.locator('.rnFind input[type=search]:focus').waitFor()
  await input.fill('file:projects.ts')
  await counter(/^1\s*\/\s*2$/)
  await current.waitFor()
  await page
    .locator('.rnFindPopover mark')
    .filter({ hasText: /^projects\.ts$/i })
    .first()
    .waitFor()
  assert.equal(await board.locator('[data-kind=files][data-match]').count(), 2)
  assert.equal(await board.locator('.rnCard[data-match]').count(), 0)
  const first = await current.getAttribute('data-port')
  await input.press('Enter')
  await counter(/^2\s*\/\s*2$/)
  const second = await current.getAttribute('data-port')
  assert.notEqual(second, first)
  await input.press('Shift+Enter')
  await counter(/^1\s*\/\s*2$/)
  assert.equal(await current.getAttribute('data-port'), first)
  await page.locator('.rnFindNext').click()
  await counter(/^2\s*\/\s*2$/)
  assert.equal(await current.getAttribute('data-port'), second)
  await page.locator('.rnFindPrev').click()
  await counter(/^1\s*\/\s*2$/)
  assert.equal(await current.getAttribute('data-port'), first)

  await input.fill('state:waiting file:projects.ts')
  const waiting = board.locator('.rnRow').filter({ has: page.locator('.rnCard[data-state=waiting]') })
  await waiting.locator('[data-kind=files][data-current-match]').waitFor()
  assert.equal(await board.locator('[data-kind=files][data-match]').count(), 1)
  await input.fill('file:no-such-file-in-this-project.xyz')
  await counter(/^0$/)
  assert.equal(await board.locator('[data-match], [data-current-match]').count(), 0)
  await input.press('Escape')
  assert.equal(await input.inputValue(), '')
  await board.locator('[data-dim]').first().waitFor({ state: 'detached' })
})

test('Running search traces the right host and reveals a command in a folded task list', async (t) => {
  const page = await open(t)
  const board = page.locator('.rnBoard')
  const input = page.locator('.rnFind input[type=search]')
  const lead = board.locator('.rnRow').first()
  await lead.locator('.rnMore[aria-expanded=false]').waitFor()
  await input.fill('app:code')
  await board.locator('.rnHost[data-port="app:code"][data-lit]').waitFor()
  assert.equal(await board.locator('.rnCard[data-lit]').count(), 1)
  assert.equal(await board.locator('.rnHost[data-port="host:fledgent"][data-dim]').count(), 1)
  assert.equal(await board.locator('[data-port=outside][data-dim]').count(), 1)

  await input.fill('app:fledgent port:8080')
  await page.locator('.rnFindCount').filter({ hasText: /^0$/ }).waitFor()
  assert.equal(await board.locator('[data-match], [data-current-match]').count(), 0)
  await input.fill('app:code port:8080')
  await board.locator('[data-kind=program][data-current-match]').waitFor()
  assert.equal(await board.locator('.rnHost[data-port="app:code"][data-lit]').count(), 1)
  assert.equal(await lead.locator('.rnCard[data-dim]').count(), 1)
  await input.fill('port:5173')
  await lead.locator('.rnMore[aria-expanded=true]').waitFor()
  await lead.locator('[data-kind=command][data-current-match]').waitFor()
  assert.equal(await board.locator('[data-kind=program][data-match]').count(), 0)
  assert.equal(await board.locator('.rnHost[data-port="app:code"][data-dim]').count(), 1)
  assert.equal(await lead.locator('[data-kind=workflow][data-dim]').count(), 1)
  await page.locator('.rnFindClear').click()
  assert.equal(await input.inputValue(), '')
  await board
    .locator('[data-match], [data-current-match], [data-dim]')
    .first()
    .waitFor({ state: 'detached' })
})

test('Running finds a short word inside a conversation and opens the matching message', async (t) => {
  const page = await open(t)
  const board = page.locator('.rnBoard')
  const input = page.locator('.rnFind input[type=search]')
  const title = await board.locator('.rnRow').first().locator('.rnWho b').textContent()
  // The name is only in the conversation, never in the session title or the task summaries.
  assert.doesNotMatch(await board.innerText(), /\bwu\b/i)
  await input.fill('wu')
  const current = board.locator('.rnCard[data-current-match]')
  const popover = page.locator('.rnFindPopover')
  await popover.locator('mark').filter({ hasText: /^wu$/i }).waitFor()
  assert.equal(await current.locator('.rnWho b').textContent(), title)
  assert.equal(await board.locator('.rnCard[data-match]').count(), 1)
  await page.locator('.rnFindConversation').click()
  const pane = page.locator('.rnPane')
  await pane.locator('.rnTalk .tkItemBox[data-hit]').filter({ hasText: /wu/i }).waitFor()
  assert.equal(await pane.locator('.rnHead h2').textContent(), title)
  const session = pane.getByRole('button', { name: 'Session', exact: true })
  assert.equal(await session.getAttribute('aria-pressed'), 'true')
  assert.equal(await pane.locator('.terminalBox').count(), 0)
  await pane.getByRole('button', { name: 'Back to the terminal' }).click()
  await pane.locator('.terminalBox[data-ready=true]').waitFor()
  await page.locator('.detailsClose').click()
  await pane.waitFor({ state: 'detached' })
  await page.locator('.rnFindClear').click()
  await popover.waitFor({ state: 'hidden' })
  assert.equal(await input.inputValue(), '')
  await board
    .locator('[data-match], [data-current-match], [data-dim]')
    .first()
    .waitFor({ state: 'detached' })
})

test('Running shows the saved conversation for a session in another window', async (t) => {
  const page = await open(t)
  const card = page.locator('.rnCard:has(.rnVia[data-app=true])').first()
  await card.getByRole('button', { name: /^Session: / }).press('Enter')
  const pane = page.locator('.rnPane')
  await pane.locator('.rnTalk').waitFor()
  assert.equal(await pane.locator('.terminalBox').count(), 0)
})

test('Running scopes messages by app, browses older hits and distinguishes tool output', async (t) => {
  const page = await open(t)
  const input = page.locator('.rnFind input[type=search]')
  const pop = page.locator('.rnFindPopover')
  const counter = page.locator('.rnFindCount')
  await input.fill('app:code message:wu')
  await counter.filter({ hasText: /^0$/ }).waitFor()
  await pop.waitFor({ state: 'hidden' })
  await input.fill('app:fledgent message:wu')
  await pop.locator('mark').filter({ hasText: /^wu$/i }).waitFor()
  await input.fill('message:project')
  await pop.locator('.rnFindSteps').waitFor()
  const excerpt = pop.locator('p').first()
  const first = await excerpt.textContent()
  await pop.getByRole('button', { name: 'Older message' }).click()
  await pop.locator('.rnFindSteps span').filter({ hasText: /^2\// }).waitFor()
  assert.notEqual(await excerpt.textContent(), first)
  await pop.getByRole('button', { name: 'Newer message' }).click()
  assert.equal(await excerpt.textContent(), first)
  await input.fill('message:214ms')
  await counter.filter({ hasText: /^0$/ }).waitFor()
  await input.fill('tools:214ms')
  await pop.locator('mark').filter({ hasText: '214ms' }).waitFor()
  assert.equal(await pop.locator('header b').textContent(), 'Tool output')
  await page.setViewportSize({ width: 365, height: 760 })
  await page.waitForFunction(() => {
    const box = document.querySelector('.rnFindPopover')?.getBoundingClientRect()
    return box && box.left >= 0 && box.right <= 365 && box.bottom <= 760
  })
  await pop.getByRole('button', { name: 'Hide match details' }).click()
  await pop.waitFor({ state: 'detached' })
  await input.fill('message:wu')
  await input.fill('file:never-found-xyz')
  await counter.filter({ hasText: /^0$/ }).waitFor()
  await pop.waitFor({ state: 'hidden' })
})

test('Conversation excerpts lead when the same word also matches the map', async (t) => {
  const page = await open(t)
  const input = page.locator('.rnFind input')
  const pop = page.locator('.rnFindPopover')
  // "project" occurs in the root node's type and in several messages below that node.
  await input.fill('project')
  await page
    .locator('.rnFindCount')
    .filter({ hasText: /^1\/[2-9]\d*$/ })
    .waitFor()
  await pop.locator('.rnFindConversation').waitFor()
  const board = page.locator('.rnBoard')
  const first = await board.locator('[data-current-match]').getAttribute('data-port')
  assert.notEqual(first, 'folder')
  await pop.locator('p').first().locator('mark').first().waitFor()
  assert.equal(
    await pop.evaluate((el) => {
      const box = getComputedStyle(el)
      const arrow = getComputedStyle(el, '::before')
      const icon = getComputedStyle(el.querySelector('header svg'))
      return (
        box.borderTopColor === icon.color &&
        box.borderTopWidth === '2px' &&
        arrow.borderRightColor === icon.color
      )
    }),
    true,
  )
  await input.press('Shift+Enter')
  await board.locator('[data-port="folder"][data-current-match]').waitFor()
  await pop.locator('.rnFindRelated').click()
  await pop.locator('.rnFindConversation').waitFor()
  assert.equal(await board.locator('[data-current-match]').getAttribute('data-port'), first)
  await input.fill('app:code')
  await board.locator('[data-port="app:code"][data-current-match]').waitFor()
  await pop.locator('mark').first().waitFor()
  assert.equal(await pop.locator('.rnFindConversation,.rnFindRelated').count(), 0)
})

test('The containers of the project are one box, and each says why it is there', async (t) => {
  const page = await open(t, { viewport: { width: 1366, height: 2000 } })
  const box = page.locator('[data-port=containers]')
  const pane = page.locator('.rnPane')
  // What needs a look comes first. What was stopped is only counted.
  assert.match(
    await box.textContent(),
    /5 containers.*migrate.*Ended with error 1.*web.*:8090.*1 stopped/,
  )
  assert.equal(await box.locator('[data-mood=look]').count(), 1)
  await box.locator('.rnOpen').click({ position: { x: 20, y: 12 } })
  await pane.locator('.rnBox').nth(4).waitFor()
  assert.equal(await box.getAttribute('data-dim'), null)

  await pane.locator('.rowOpen', { hasText: 'web' }).click()
  await pane.locator('h2', { hasText: 'web' }).waitFor()
  assert.match(await pane.textContent(), /Compose has started it.*compose\.yaml/)
  await pane.locator('.tmOutput[data-empty=false]').waitFor()

  // One that an agent has started with --rm is gone when it ends, and the question says so.
  await box.locator('.rnPill', { hasText: 'cache-test' }).click()
  await pane.getByText('An agent has started it').waitFor()
  await pane.locator('[data-stop]').click()
  const asks = page.locator('.rnAskStop')
  assert.match(await asks.textContent(), /deleted when it ends/)
  await asks.locator('.danger').click()
  await pane.getByText('This has ended').waitFor()
  await box.getByText('4 containers').waitFor()

  // The others can be started again.
  await box.locator('.rnPill', { hasText: 'web' }).click()
  await pane.locator('[data-stop]').click()
  assert.match(await asks.textContent(), /you can start it again/)
  await asks.locator('.danger').click()
  await pane.getByRole('button', { name: 'Start', exact: true }).click()
  await pane.locator('[data-stop]').waitFor()
})

test('CI runs show what failed and where, and a switch decides whether GitHub is asked', async (t) => {
  const page = await open(t, { viewport: { width: 1366, height: 1760 } })
  const box = page.locator('[data-port=builds]')
  const pane = page.locator('.rnPane')
  // The line at the top leads to what has failed, as the box can be far down.
  await page.locator('.rnAsk', { hasText: '1 CI run failed' }).click()
  await pane.locator('h2', { hasText: 'Checks' }).waitFor()
  await pane.locator('.rnBack').click()
  await pane.locator('h2', { hasText: 'CI runs' }).waitFor()
  // The own ones, what needs a look first. That of somebody else is only counted.
  assert.match(
    await box.textContent(),
    /Checksmain.*Failed.*Checksfeature\/filters.*1 by others.*1 finished/,
  )
  assert.equal(await box.locator('[data-mood=look]').count(), 1)
  await box.locator('[data-mood=look]').click()
  await pane.getByText('Failed at: Run the tests').waitFor()
  assert.match(await pane.textContent(), /Its branch is checked out in this project/)
  assert.equal(await pane.locator('.rnJob').count(), 3)
  const link = pane.getByRole('link', { name: 'Open on GitHub', exact: true })
  assert.match(await link.getAttribute('href'), /^https:\/\/github\.com\//)

  await pane.locator('.rnBack').click()
  await pane.getByText('Others in the same repository').waitFor()
  const ask = pane.getByRole('switch')
  await ask.click()
  await box.getByText('Off', { exact: true }).waitFor()
  assert.equal(await box.locator('[data-mood]').count(), 0)
  // Nobody knows how many there are now, and that is not none.
  assert.equal(await pane.locator('.eyeline').textContent(), 'Off')
  // It stays where it was turned off, so it can be found again.
  await ask.click()
  await box.locator('[data-mood=look]').waitFor()
})

test('Services that the project uses say who uses them, and nobody can stop them here', async (t) => {
  const page = await open(t, { viewport: { width: 1366, height: 2100 } })
  const box = page.locator('[data-port=services]')
  const pane = page.locator('.rnPane')
  assert.match(await box.textContent(), /Used by this project.*Chrome:9222.*Ollama:11434/)
  await box.click({ position: { x: 20, y: 12 } })
  await pane.getByText('2 services').waitFor()
  assert.match(await pane.textContent(), /Connected · localhost:9222.*Last used .* ago/)
  assert.equal(await pane.locator('[data-stop]').count(), 0)
  await pane.locator('.rnUser', { hasText: 'playwright' }).click()
  await pane.locator('h2', { hasText: 'playwright' }).waitFor()
})

test('Source control says what is not committed, who wrote it and what is not pushed', async (t) => {
  const page = await open(t, { viewport: { width: 1440, height: 1400 } })
  const box = page.locator('[data-port=source]')
  const pane = page.locator('.rnPane')
  assert.match(
    await box.textContent(),
    /Source control.*main.*37 local changes.*2 to push.*1 to pull.*feature\/filters.*2 local changes.*All commits pushed.*1 worktree with nothing open/,
  )
  // Changes are normal while people work, so nothing of this is orange.
  assert.equal(await box.locator('[data-mood=look]:not(.rnRun)').count(), 0)
  await box.locator('.rnSpot').first().click()
  await pane.locator('h2', { hasText: 'main' }).waitFor()
  assert.equal(await pane.locator('.rnFold').count(), 4)
  await pane.locator('.rnFolder', { hasText: 'Not traced to a running session' }).click()
  await pane.locator('.rnFile', { hasText: 'theme.css' }).click()
  await pane.getByText('--gap: 12px;').waitFor()
  await pane.locator('.rnBack').click()
  await pane
    .locator('.rnCommits button', {
      hasText: 'Load the projects in one question',
    })
    .click()
  await pane.getByText('took seconds with many of them').waitFor()
  assert.match(
    await pane.getByRole('link', { name: 'Open on GitHub', exact: true }).first().getAttribute('href'),
    /^https:\/\/github\.com\//,
  )
  await pane.locator('.rnBack').click()
  // From a change to the session that wrote it.
  await pane.getByRole('button', { name: 'Open this session' }).first().click()
  await pane.locator('h2', { hasText: 'Make the project list load faster' }).waitFor()
})
