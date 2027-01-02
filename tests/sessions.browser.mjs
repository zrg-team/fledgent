// Optional browser checks. Build the preview and make Playwright's Chromium available first.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'

const { chromium } = createRequire(import.meta.url)('playwright')
const app = new URL('../dist/preview.html', import.meta.url).href

async function preview(t, options) {
  const browser = await chromium.launch(options)
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 880 } })
  page.setDefaultTimeout(6000)
  await page.goto(app)
  return page
}

test('the Sessions heading, working indicator and status button share a center line', async (t) => {
  const page = await preview(t)
  await page.locator('.sideItem').filter({ hasText: 'Sessions' }).first().click()
  const head = page.locator('.tmPage .pageHead')
  const beat = head.locator('.statusLine .beat')
  await beat.waitFor()
  const center = async (element) => {
    const box = await element.boundingBox()
    return box.y + box.height / 2
  }
  const title = await center(head.locator('h1'))
  const working = head.locator('.stat:has(.beat)')
  assert(Math.abs(title - (await center(beat))) < 1)
  assert(Math.abs(title - (await center(working))) < 1)
  // The first count can be working or waiting. Both rounded edges must be clickable.
  for (const button of [head.locator('.stat').first(), working]) {
    await button.hover()
    assert(
      await button.evaluate((el) => {
        const { left, right, top, height } = el.getBoundingClientRect()
        return [left + 1, right - 1].every((x) =>
          el.contains(document.elementFromPoint(x, top + height / 2)),
        )
      }),
    )
  }
})

test('working project and session icons move without hover and respect reduced motion', async (t) => {
  const page = await preview(t)
  await page.locator('.sideItem').filter({ hasText: 'Sessions' }).first().click()
  const project = '.sideAgents .sideItem:has(.beat) .avatar'
  const session = '.slWho[data-mood="working"]'
  const times = (selector) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => el.getAnimations({ subtree: true }).map((a) => a.currentTime))
  await page.locator(session).first().waitFor()
  await page.mouse.move(0, 0)
  for (const selector of [project, session]) {
    const before = await times(selector)
    assert.ok(before.length)
    await page.waitForTimeout(400)
    assert.notDeepEqual(await times(selector), before)
  }
  assert.deepEqual(await times('.slWho[data-mood="waiting"]'), [])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.deepEqual(await times(project), [])
  assert.deepEqual(await times(session), [])
})

test('Running reuses the live terminal across tabs and keeps session actions accessible', async (t) => {
  // Read the sample terminal's rows through the DOM renderer.
  const page = await preview(t, { args: ['--disable-webgl'] })
  await page.locator('.sideAgents .sideItem').first().click()
  await page.locator('#agentTab-running').click()
  // The question of another session opens by itself and covers this card.
  await page.locator('.rnCard .rnAsked').first().waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.rnAskPop').waitFor({ state: 'detached' })
  await page.locator('.rnCard[data-state="working"] > .rnOpen').first().click()
  const pane = page.locator('.rnPane')
  const title = await pane.locator('h2').innerText()
  const footer = pane.locator('footer.rnSessionActions')
  const handoff = footer.getByRole('button', { name: 'Handoff' })
  const open = footer.getByRole('button', { name: 'Open in Sessions' })
  assert.equal(await handoff.innerText(), 'Handoff')
  await page.setViewportSize({ width: 1024, height: 740 })
  const check = async () => {
    const box = await pane.boundingBox()
    const button = await handoff.boundingBox()
    assert.ok(button.height >= 36)
    assert.equal(button.y, (await open.boundingBox()).y)
    assert.ok(Math.abs(button.y + button.height - box.y - box.height) < 20)
  }
  await check()
  await pane.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await check()
  await footer.getByRole('button', { name: 'Stop' }).click()
  await page.locator('.rnAskStop').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.rnAskStop').waitFor({ state: 'detached' })
  const session = pane.getByRole('button', { name: 'Session', exact: true })
  await session.click()
  const terminal = pane.locator('.terminalBox[data-ready=true]')
  await terminal.locator('.xterm-helper-textarea:focus').waitFor({ state: 'attached' })
  assert.equal(await pane.locator('.rnTalk').count(), 0)
  assert.ok((await terminal.boundingBox()).height > 200)
  await page.keyboard.type('still-here')
  const marker = terminal.locator('.xterm-rows').filter({ hasText: 'still-here' })
  await marker.waitFor()
  await pane.getByRole('button', { name: 'Details', exact: true }).click()
  await terminal.waitFor({ state: 'detached' })
  await session.click()
  await marker.waitFor()
  await check()
  await handoff.click()
  await page.locator('dialog[open]').getByText(title, { exact: true }).first().waitFor()
  await page.keyboard.press('Escape')
  await open.click()
  assert.equal(await page.locator('.tmPage .tmTitle > b').first().innerText(), title)
  await page
    .locator('.tmPage .terminalBox[data-ready=true] .xterm-rows')
    .filter({ hasText: 'still-here' })
    .waitFor()
})

test('finished sessions line up with working sessions and leave room for the group button', async (t) => {
  const page = await preview(t)
  await page.locator('.sideItem').filter({ hasText: 'Sessions' }).first().click()
  const list = page.locator('.tmList')
  const timeEdge = async (row) => {
    const time = row.locator('.slTop > b + time')
    await time.waitFor()
    const stamp = await time.boundingBox()
    const title = await row.locator('.slTop > b').boundingBox()
    const project = await row.locator('.slBelow .slIn').boundingBox()
    assert.ok(stamp.x >= title.x + title.width && Math.abs(stamp.y - title.y) < 2)
    assert.ok(project.y >= title.y + title.height)
    return stamp.x + stamp.width
  }
  const right = await timeEdge(list.locator('.slEntry[data-mood="working"] .slRow').first())
  await list.getByText('Show finished sessions').click()
  const group = list.locator('.slLine:has(> .slSame)').first()
  const row = group.locator('.slOver')
  assert.equal(await timeEdge(row), right)
  assert.equal(await row.locator('.slBelow > .slIn:first-child').count(), 1)
  assert.equal(await row.locator('.slWho, .slBelow svg').count(), 0)
  await row.hover()
  const actions = group.locator('.slActs')
  await actions.waitFor()
  const box = await actions.boundingBox()
  const toggle = group.locator('.slSame')
  assert.ok(box.y + box.height <= (await toggle.boundingBox()).y)
  await toggle.click()
  await list.locator('.slEntry[data-inner="true"] .slTop > time').first().waitFor()
})

test('history opens three days by default and remembers which days were toggled', async (t) => {
  const page = await preview(t)
  await page.setViewportSize({ width: 1440, height: 1800 })
  const days = page.locator('.tmRows .slGroup[data-group="day"] .slFold')
  const open = async () => {
    await page.locator('.sideAgents .sideItem').first().click()
    await page.locator('#agentTab-agentTerminals').click()
    await days.nth(3).waitFor()
    return days.evaluateAll((buttons) => buttons.slice(0, 4).map((b) => b.ariaExpanded === 'true'))
  }
  assert.deepEqual(await open(), [true, true, true, false])
  await days.first().click()
  await days.nth(3).click()
  await page.reload()
  assert.deepEqual(await open(), [false, true, true, true])
})

test('ended sessions align with the list and return focus to the terminal on Continue', async (t) => {
  const page = await preview(t)
  await page.locator('.sideItem').filter({ hasText: 'Sessions' }).first().click()
  const search = page.locator('.tmList .slHead input')
  const footer = page.locator('.tmPane > footer')
  const resume = footer.getByRole('button', { name: 'Continue session' })
  for (const [title, removable] of [
    ['Fix the login on phones', false],
    ['Tidy up the page header', true],
  ]) {
    await search.fill(title)
    await page.locator('.slOver').filter({ hasText: title }).first().click()
    await resume.waitFor()
    await search.clear()
    assert.equal(await footer.locator('.tkField').count(), 0)
    assert.equal(
      await footer.getByRole('button', { name: 'Remove from list' }).count(),
      Number(removable),
    )
    const list = await page.locator('.tmList .slFinished').boundingBox()
    const row = await footer.boundingBox()
    assert.equal(row.y, list.y)
    assert.equal(row.height, list.height)
    const checkRight = async () => {
      const bounds = await footer.boundingBox()
      const button = await resume.boundingBox()
      const inset = bounds.x + bounds.width - button.x - button.width
      assert.ok(inset >= 0 && inset < 20)
      assert.ok(await footer.evaluate((el) => el.scrollWidth === el.clientWidth))
    }
    await checkRight()
    if (removable) {
      await page.setViewportSize({ width: 400, height: 740 })
      await checkRight()
    }
    await resume.click()
    await page.locator('.tmPane .xterm-helper-textarea:focus').waitFor({ state: 'attached' })
    assert.equal(await page.locator('.tmPane .tmTitle > b').innerText(), title)
  }
})

test('the list of all projects and that of one can be narrowed', async (t) => {
  const page = await preview(t)
  await page.locator('.sideItem').filter({ hasText: 'Sessions' }).first().click()
  const list = page.locator('.tmList'),
    menu = page.locator('.filterMenu'),
    chosen = list.locator('.filtered button')
  const pick = (name) => menu.getByRole('button', { name, exact: true }).click()
  const open = () => list.getByRole('button', { name: 'Filter sessions' }).click()
  // Among all projects, what is over is there as soon as somebody looks for something.
  await list.getByText('Show finished sessions').waitFor()
  await open()
  assert.equal(await menu.getByRole('group', { name: 'Who' }).count(), 0)
  await pick('atlas-demo')
  await list.getByText('Show finished sessions').waitFor({ state: 'detached' })
  const names = list.locator('.slIn')
  await names.first().waitFor()
  assert.deepEqual([...new Set(await names.allTextContents())], ['atlas-demo'])
  await pick('Finished')
  await pick('OpenCode')
  assert.deepEqual(await chosen.allInnerTexts(), ['atlas-demo', 'OpenCode', 'Finished'])
  assert.equal(await list.locator('.slGroup:is([data-group=waiting], [data-group=working])').count(), 0)
  // A second click takes one back, and so does its mark in the list.
  await pick('OpenCode')
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'detached' })
  await chosen.first().click()
  assert.deepEqual(await chosen.allInnerTexts(), ['Finished'])
  // Whatever is opened is also in the list, so a filter that hides it ends.
  await list.locator('.slOver').first().click()
  assert.equal(await chosen.count(), 1)
  await page.locator('.sideAgents .sideItem').first().click()
  await page.locator('#agentTab-agentTerminals').click()
  assert.equal(await chosen.count(), 0)
  await open()
  await pick('Needs you')
  await list.locator('.slGroup[data-group=waiting]').waitFor()
  assert.equal(await list.locator('.slGroup').count(), 1)
  await list.getByRole('button', { name: 'New session' }).click()
  await page.keyboard.type('Something else')
  await page.keyboard.press('Control+Enter')
  await chosen.waitFor({ state: 'detached' })
  await list.locator('[aria-current]').getByText('Something else').waitFor()
})

test('the filter of the list in a small window does not close the list', async (t) => {
  const page = await preview(t)
  await page.setViewportSize({ width: 820, height: 700 })
  await page.locator('.sideAgents .sideItem').first().click()
  await page.locator('#agentTab-agentTerminals').click()
  await page.locator('.tmPick > button').click()
  const list = page.locator('.tmList'),
    menu = page.locator('.filterMenu')
  await list.getByRole('button', { name: 'Filter sessions' }).click()
  await menu.getByRole('button', { name: 'Codex' }).click()
  await list.locator('.filtered').getByText('Codex').waitFor()
  // Escape closes one after the other.
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'detached' })
  assert.ok(await list.isVisible())
  await page.keyboard.press('Escape')
  await list.waitFor({ state: 'detached' })
})

async function projectListSession(page) {
  await page.locator('.sideItem').filter({ hasText: 'Sessions' }).first().click()
  await page.locator('.slRow').filter({ hasText: 'Make the project list load faster' }).first().click()
  await page.locator('.tmPane .xterm-helper-textarea:focus').waitFor({ state: 'attached' })
}

test('session markers preview and jump to requests and answers without opening search', async (t) => {
  const page = await preview(t)
  await projectListSession(page)
  const rail = page.getByRole('navigation', { name: 'Jump to a message' })
  const marks = rail.getByRole('button')
  const card = page.locator('.tmJumpPreview')
  const selected = page.locator('.tkItemBox[data-hit] .tkRow')
  await marks.nth(2).waitFor()
  assert.match(await marks.first().getAttribute('aria-label'), /^You · Make the project list/)
  assert.match(await marks.nth(1).getAttribute('aria-label'), /^Answer · Wu says/)
  assert.match(await marks.nth(2).getAttribute('aria-label'), /^Answer · listProjects/)
  await marks.first().hover()
  await card.getByText('Make the project list load faster').waitFor()
  const color = (element) => element.evaluate((el) => getComputedStyle(el).color)
  const yours = await color(marks.first())
  assert.equal(await color(card.locator('b')), yours)
  assert.ok(await page.locator('.tmPane .terminalBox').isVisible())
  await marks.first().click()
  await selected.and(page.locator('[data-kind="ask"]')).waitFor()
  assert.equal(await page.locator('.tmFindIn').count(), 0)
  assert.ok(await page.locator('.tmPane .terminalBox').isHidden())
  await marks.first().focus()
  await page.keyboard.press('ArrowDown')
  await card.getByText(/Wu says/).waitFor()
  const answer = await color(marks.nth(1))
  assert.notEqual(answer, yours)
  assert.equal(await color(card.locator('b')), answer)
  await page.keyboard.press('Enter')
  await selected.and(page.locator('[data-kind="say"]')).waitFor()
  assert.match(await selected.innerText(), /Wu says/)
  assert.equal(await marks.nth(1).getAttribute('aria-current'), 'true')
  await page.getByRole('button', { name: /Back to the terminal/ }).click()
  await page.locator('.tmPane .xterm-helper-textarea:focus').waitFor({ state: 'attached' })
})

test('Cmd+F searches by speaker or includes tools after typing a query', async (t) => {
  const page = await preview(t)
  await projectListSession(page)
  await page.keyboard.press('Meta+f')
  const panel = page.locator('.tmFindIn')
  const field = panel.locator('input')
  const hits = panel.locator('.tmPlace')
  const requests = hits.locator('small').filter({ hasText: /^Request/ })
  const choose = (name) => panel.getByRole('button', { name, exact: true }).click()
  const selected = page.locator('.tkItemBox[data-hit] .tkRow')
  await panel.locator('input:focus').waitFor()
  await panel.getByText('Type a word that was said').waitFor()
  assert.equal(await hits.count(), 0)
  await field.fill('project list')
  await choose('You')
  await requests.first().waitFor()
  assert.equal(await hits.count(), 1)
  await field.press('Enter')
  await selected.and(page.locator('[data-kind="ask"]')).waitFor()
  await choose('Answers')
  await hits.nth(1).waitFor()
  assert.equal(await requests.count(), 0)
  await hits.last().click()
  await selected.and(page.locator('[data-kind="say"]')).waitFor()
  assert.match(await selected.innerText(), /Wu says/)
  await page.keyboard.press('Meta+f')
  await panel.locator('input:focus').waitFor()
  await field.fill('listProjects')
  await hits.locator('mark').first().waitFor()
  assert.equal(await requests.count(), 0)
  await choose('All')
  await field.fill('pnpm test')
  const tools = panel
    .getByRole('button', { name: 'Also search what tools were given and returned' })
    .first()
  await tools.click()
  await hits.filter({ hasText: 'Step' }).first().waitFor()
  await choose('You')
  await panel.getByText('0 places').waitFor()
  await field.clear()
  await panel.getByText('Type a word that was said').waitFor()
  assert.equal(await hits.count(), 0)
  await field.press('Escape')
  await panel.waitFor({ state: 'detached' })
  await page.locator('.tmPane .xterm-helper-textarea:focus').waitFor({ state: 'attached' })
})

test('session results switch between files and the agent’s changes, including diff and source', async (t) => {
  const page = await preview(t)
  await projectListSession(page)
  await page
    .locator('.tmPane')
    .getByRole('button', { name: /^Results/ })
    .click()
  const panel = page.locator('.pvBeside')
  const files = panel.locator('.pvList')
  await files.waitFor()
  await panel.getByRole('button', { name: 'Agent changes' }).click()
  const filter = panel.getByRole('searchbox', { name: 'Find a file' })
  await filter.fill('ProjectList.tsx')
  const changed = panel.locator('.rnFile')
  assert.equal(await changed.count(), 1)
  assert.equal(await changed.getAttribute('data-how'), 'changed')
  await changed.click()
  await panel.locator('.rnDiff [data-sign="+"]').first().waitFor()
  await panel.locator('.rnDiff [data-sign="-"]').first().waitFor()
  await page.setViewportSize({ width: 420, height: 800 })
  await page.keyboard.press('Meta+f')
  await page.locator('.tmFindIn input').fill('listProjects')
  const places = page.locator('.tmHits')
  await places.locator('.tmPlace').first().waitFor()
  assert.ok((await places.boundingBox()).height >= 50)
  assert.ok((await panel.locator('.rnDiff').boundingBox()).height >= 50)
  await page.keyboard.press('Escape')
  await panel.getByRole('button', { name: 'Whole file' }).click()
  await panel.locator('.pvCode').waitFor()
  await page.keyboard.press('Escape')
  await filter.waitFor()
  assert.equal(await filter.inputValue(), 'ProjectList.tsx')
  await filter.clear()
  await panel.locator('.rnFile[data-how="gone"]').first().click()
  await panel.locator('.rnDiff [data-sign="-"]').first().waitFor()
  assert.equal(await panel.locator('.rnDiff [data-sign="+"]').count(), 0)
  await panel.getByRole('button', { name: 'All files' }).click()
  await files.waitFor()
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
})
