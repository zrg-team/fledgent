// Browser coverage for the standalone demo and a real app process with isolated stand-ins.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import fs from 'node:fs'
import { chatClient } from './teamChatClient.mjs'
import { home, until } from './home.mjs'
import { from, registry } from './teamRegistry.mjs'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
const { chromium } = createRequire(import.meta.url)('playwright')
const previewFile = path.resolve(process.env.TEAM_PREVIEW || 'dist/preview.html')
const preview = pathToFileURL(previewFile).href

async function open(t, locale = 'en-US') {
  const browser = await chromium.launch()
  const page = await browser.newPage({
    locale,
    viewport: { width: 1440, height: 900 },
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  t.after(async () => {
    await browser.close()
    assert.deepEqual(errors, [])
  })
  page.setDefaultTimeout(5000)
  await page.goto(preview)
  const l = (s) => page.locator(s)
  await l('.sideAgents .sideItem').first().click()
  await l('#agentTab-team').click()
  await l('.teamPage .set').first().waitFor()
  assert.equal(await l('#agentTab-team').getAttribute('aria-selected'), 'true')
  return { l, page }
}
/** Opens a part of the member panel. It stays open for the next member. */
const part = (page, name) =>
  page.locator('.memberPart > h3').getByRole('button', { name, expanded: false }).click()

test('role search filters locally and adding a member requires confirmation', async (t) => {
  const { l, page } = await open(t)
  if (await l('.toast .iconBtn').isVisible()) await l('.toast .iconBtn').click()
  await page.getByRole('button', { name: 'Browse roles' }).click()
  const dialog = l('dialog.rolePicker')
  const search = dialog.getByLabel('Search by role, name or skill')
  const roles = dialog.locator('.role')
  const confirm = dialog.getByRole('button', { name: 'Add member' })
  const cancel = dialog.getByRole('button', { name: 'Cancel' })
  assert.ok(await search.evaluate((el) => el === document.activeElement))
  assert.equal(await roles.count(), 24)
  assert.equal(await roles.first().locator('b').innerText(), 'Builder')
  await dialog.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const top = (await search.boundingBox()).y
  if (process.env.TEAM_CHAT_SHOTS)
    await dialog.screenshot({ path: path.join(process.env.TEAM_CHAT_SHOTS, 'team-roles.png') })
  await search.fill('no such role')
  await search.press('Enter')
  assert.equal(await roles.count(), 0)
  assert.equal(await dialog.locator('section').count(), 0)
  assert.ok(await dialog.getByText('No matching roles').isVisible())
  await search.press('Escape')
  assert.equal(await roles.count(), 24)
  await search.fill('smallest change')
  assert.equal(await roles.locator('b').innerText(), 'Builder')
  await search.fill('LENS reviewer')
  assert.equal(await roles.count(), 1)
  assert.equal((await search.boundingBox()).y, top)
  await search.press('Enter')
  assert.equal(await confirm.count(), 0)
  await roles.click()
  assert.ok(await confirm.isVisible())
  assert.match(await dialog.locator('.rolePreview').innerText(), /Lens · Reviewer/)
  if (process.env.TEAM_CHAT_SHOTS)
    await dialog.screenshot({
      path: path.join(process.env.TEAM_CHAT_SHOTS, 'team-role-search.png'),
    })
  await cancel.click()
  await dialog.getByRole('button', { name: 'Ready teams' }).click()
  await l('.addSources').getByRole('button', { name: 'Roles' }).click()
  assert.equal(await search.inputValue(), 'LENS reviewer')
  assert.ok(await search.evaluate((el) => el === document.activeElement))
  await dialog.getByRole('button', { name: 'Start from scratch' }).click()
  assert.match(await dialog.locator('.rolePreview').innerText(), /No role yet/)
  await cancel.click()
  await dialog.getByRole('button', { name: 'Clear search' }).click()
  await search.fill('writes down how')
  assert.equal(await roles.locator('b').innerText(), 'Tester')
  await roles.click()
  await confirm.click()
  await l('.memberSide').waitFor()
  assert.equal(await l('.person').count(), 1)
  assert.match(await l('.person').innerText(), /Fizz/)
})

test('role search matches unaccented Vietnamese and fits narrow screens', async (t) => {
  const { l, page } = await open(t, 'vi-VN')
  if (await l('.toast .iconBtn').isVisible()) await l('.toast .iconBtn').click()
  await page.setViewportSize({ width: 400, height: 800 })
  await page.getByRole('button', { name: 'Xem vai trò' }).click()
  const dialog = l('dialog.rolePicker')
  await dialog.getByLabel('Tìm theo vai trò, tên hoặc kỹ năng').fill('kiem thu')
  assert.equal(await dialog.locator('.role b').innerText(), 'Kiểm thử')
  await dialog.locator('.role').click()
  assert.ok(await dialog.locator('.dialogBody').evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert.ok(
    await dialog
      .locator('.roleFooter .primary')
      .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
  )
  if (process.env.TEAM_CHAT_SHOTS)
    await dialog.screenshot({ path: path.join(process.env.TEAM_CHAT_SHOTS, 'team-role-vi.png') })
})

test('Create with AI previews the project character and keeps an editable draft on small screens', async (t) => {
  const { page, l } = await open(t, 'vi-VN')
  await page.setViewportSize({ width: 400, height: 800 })
  await l('.first').getByRole('button', { name: 'Tạo với AI' }).click()
  const setup = l('.setupHeading')
  assert.equal(await setup.locator('h2').innerText(), 'Tạo với AI')
  assert.ok(await setup.locator('h2 svg').isVisible())
  await l('.draftExample').click()
  const input = l('.ask textarea')
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  assert.equal(await l('.draftPreview').count(), 0)
  await input.press('Enter')
  await l('.asked').waitFor()
  await l('.draftToggle').click()
  await l('.draftPreview').waitFor()
  assert.equal(await l('.person').count(), 0)
  assert.ok(await l('.draftChat').evaluate((d) => d.clientWidth >= d.scrollWidth))
  const name = l('.draftPreview h2 textarea')
  await name.fill('Aster')
  await name.press('Enter')
  await l('.draftPicture').click()
  assert.equal(await l('.dress .parts button').count(), 9)
  await l('.pieces button').nth(2).click()
  await l('.wear .end .primary').click()
  const picture = () => l('.draftPicture .member').innerHTML()
  const outfit = await picture()
  assert.equal(await name.inputValue(), 'Aster')
  await l('.draftToggle').click()
  await input.fill('Check the mobile layout.')
  await input.press('Enter')
  await l('.asked').nth(1).waitFor()
  await l('.draftToggle').click()
  await l('.draftPreview .memberPrompt')
    .getByText('Check the mobile layout.', { exact: false })
    .first()
    .waitFor()
  assert.equal(await picture(), outfit)
  await l('.draftSave .primary').click()
  await l('.teamMain .memberSide h2 textarea').waitFor()
  assert.equal(await l('.person').count(), 1)
  assert.equal(await l('.memberSide h2 textarea').inputValue(), 'Aster')
  assert.equal(await l('.portrait .member').innerHTML(), outfit)
  const bar = l('.memberSide .sideTop')
  assert.ok(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await bar.getByRole('button', { name: 'Cập nhật với AI' }).click()
  assert.equal(await setup.locator('h2').innerText(), 'Cập nhật với AI')
  assert.equal(await input.inputValue(), '@Aster ')
  await l('.questionStart h1').getByText('Đang chỉnh sửa Aster').waitFor()
  await setup.locator('.iconBtn').first().click()
  assert.equal(await l('.memberSide h2 textarea').inputValue(), 'Aster')
})

test('the question composer sends on Enter and keeps line breaks, composition and drafts intact', async (t) => {
  const { l, page } = await open(t)
  await l('.first .set').first().click()
  const input = l('.ask textarea')
  await page.setViewportSize({ width: 2048, height: 1100 })
  const dock = await l('.ask').boundingBox()
  assert.ok(dock.width <= 850)
  await input.fill('   ')
  await input.press('Enter')
  assert.equal(await input.inputValue(), '   ')
  await input.fill('Ask @Rivet')
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await input.dispatchEvent('keydown', { key: 'Enter', keyCode: 229 })
  await input.dispatchEvent('keydown', { key: 'Enter', repeat: true })
  await input.press('Shift+Enter')
  await page.keyboard.insertText('Can we release?')
  const question = 'Ask @Rivet\nCan we release?'
  assert.equal(await input.inputValue(), question)
  assert.equal(await l('.thread').count(), 0)
  await input.press('Enter')
  await l('.asked').waitFor()
  assert.equal(await l('.round h1').textContent(), question)
  assert.equal(await input.inputValue(), '')
  assert.equal(await l('.round').count(), 1)
  const answer = await l('.asked').boundingBox()
  const form = await l('.ask').boundingBox()
  assert.ok(Math.abs(answer.x - form.x) < 2 && Math.abs(answer.width - form.width) < 2)
  await input.fill('Follow up with @Lens')
  await l('.newQuestion').click()
  assert.equal(await input.inputValue(), '')
  await input.fill('Other draft for @Fizz')
  await l('.askRow').click()
  assert.equal(await input.inputValue(), 'Follow up with @Lens')
  assert.match(await l('.askEnd .whom').first().innerText(), /Lens/)
  await input.press('Enter')
  await l('.round').nth(1).waitFor()
  assert.equal(await l('.askRow').count(), 1)
  assert.equal(await l('.asked .replyWho b').nth(1).innerText(), 'Lens')
  await l('.newQuestion').click()
  assert.equal(await input.inputValue(), 'Other draft for @Fizz')
  assert.match(await l('.askEnd .whom').first().innerText(), /Fizz/)
})

test('group questions arrive separately, collapse and reopen from history', async (t) => {
  const { l, page } = await open(t)
  await l('.first .set').first().click()
  await l('.ask textarea').fill('Should we release?')
  await l('.ask textarea').press('Enter')
  await l('.typingMember').nth(2).waitFor()
  assert.deepEqual(await l('.typingBubble').allTextContents(), ['Rivet, Lens, Fizz are typing'])
  assert.equal(await l('.typing .typingDots').count(), 1)
  await l('.asked').nth(2).waitFor()
  assert.deepEqual(await l('.asked .replyWho b').allTextContents(), ['Rivet', 'Fizz', 'Lens'])
  assert.equal(await l('.asked footer:visible,.glance,.typing').count(), 0)
  // The dots are a menu trigger, so keep them centered even when details is open.
  const details = l('.roomMenu > button')
  const centered = async () => {
    const box = await details.boundingBox()
    const icon = await details.locator('svg').boundingBox()
    assert.ok(Math.abs(box.x + box.width / 2 - icon.x - icon.width / 2) < 1)
    assert.ok(Math.abs(box.y + box.height / 2 - icon.y - icon.height / 2) < 1)
    assert.equal(await details.locator('svg').evaluate((el) => getComputedStyle(el).rotate), 'none')
  }
  await details.hover()
  await centered()
  await details.click()
  await l('.chatOptions').waitFor()
  await centered()
  await page.keyboard.press('Escape')
  await l('.chatOptions').waitFor({ state: 'hidden' })
  assert.ok(await details.evaluate((el) => el === document.activeElement))
  assert.equal(await l('#agentTab-team').getAttribute('aria-selected'), 'true')
  // Earlier recorded replies have a transcript but no live terminal.
  const recorded = l('.asked .chatSession').first()
  await recorded.click()
  await l('.chatSessionPanel .rnTalk').waitFor()
  assert.equal(await l('.chatSessionPanel .terminalBox').count(), 0)
  await details.click()
  await page.keyboard.press('Escape')
  await l('.chatOptions').waitFor({ state: 'hidden' })
  assert.equal(await l('.chatSessionPanel').isVisible(), true)
  await page.keyboard.press('Escape')
  await l('.chatSessionPanel').waitFor({ state: 'detached' })
  assert.ok(await recorded.evaluate((el) => el === document.activeElement))
  await l('.asked').first().hover()
  await l('.asked').first().getByRole('button', { name: 'Reply', exact: true }).click()
  assert.equal(await l('.ask textarea').inputValue(), '@Rivet ')
  await l('.roundTop [aria-expanded=true]').click()
  assert.equal(await l('.asked:visible').count(), 0)
  await l('.roundTop [aria-expanded=false]').click()
  await page.setViewportSize({ width: 780, height: 820 })
  assert.equal(await l('.askRow:visible').count(), 0)
  await l('.allQuestions').click()
  await l('.askRow').click()
  assert.equal(await l('.asked:visible').count(), 3)
})

test('mention picker keeps a new one-person chat directed and protects unfinished names', async (t) => {
  const { l, page } = await open(t)
  await l('.first .set').first().click()
  const input = l('.ask textarea')
  await input.fill('@Unknown can you help?')
  await input.press('Enter')
  assert.equal(await l('.round').count(), 0)
  assert.equal(await l('.ask [type=submit]').isDisabled(), true)
  await input.fill('Hello ')
  await l('.mentionTrigger').click()
  await l('.mentionPicker').waitFor()
  assert.equal(await l('.mentionPicker [role=option]').count(), 3)
  await input.press('ArrowDown')
  await input.press('Enter')
  assert.equal(await input.inputValue(), 'Hello @Lens ')
  assert.equal(await l('.addressed').innerText(), 'Only Lens')
  assert.equal(await l('.round').count(), 0)
  await page.keyboard.insertText('check this?')
  await input.press('Enter')
  await l('.typingMember').waitFor()
  assert.equal(await l('.typingBubble').innerText(), 'Lens is typing')
  await l('.asked').waitFor()
  assert.equal(await l('.replyWho b').innerText(), 'Lens')
  assert.equal(await l('.round strong').innerText(), '@Lens')
  const recipient = l('.askEnd button.whom').first()
  assert.equal(await recipient.innerText(), 'Lens')
  const flat = () =>
    recipient.evaluate((el) => {
      const style = getComputedStyle(el)
      return [style.backgroundColor, style.borderWidth, style.boxShadow]
    })
  assert.deepEqual(await flat(), ['rgba(0, 0, 0, 0)', '0px', 'none'])
  await recipient.click()
  await l('#pop.people').waitFor()
  assert.deepEqual(await flat(), ['rgba(0, 0, 0, 0)', '0px', 'none'])
  await page.keyboard.press('Escape')
  await input.fill('See @Fi')
  await l('.mentionPicker [role=option]').click()
  assert.equal(await input.inputValue(), 'See @Fizz ')
  await page.keyboard.insertText('and @Ri')
  await input.press('Tab')
  assert.equal(await input.inputValue(), 'See @Fizz and @Rivet ')
  assert.equal(await l('.addressed').innerText(), '2 members')
  await l('.chatFaces .chatPortrait').first().click()
  assert.match(await input.inputValue(), /^@Lens /)
  assert.equal(await l('.addressed').innerText(), 'Only Lens')
  await input.fill('contact@example.com')
  assert.equal(await l('.mentionPicker,.addressed').count(), 0)
})

test('question history finds follow-ups and jumps to the latest round', async (t) => {
  const { l } = await open(t)
  await l('.first .set').first().click()
  const send = async (text) => {
    await l('.ask textarea').fill(text)
    await l('.ask textarea').press('Enter')
    await l('.round').getByText(text, { exact: true }).waitFor()
  }
  await send('Which features are ready?')
  await send('How about keyboard navigation?')
  await l('.asked').nth(3).waitFor({ timeout: 8000 })
  await l('.typing').waitFor({ state: 'detached' })
  for (let n = 1; n <= 5; n++) {
    await l('.newQuestion').click()
    await send('Question ' + n)
  }
  await l('.asks input[type=search]').fill('How about keyboard')
  assert.equal(await l('.askRow').count(), 1)
  await l('.askRow').click()
  const pane = l('.questionScroll')
  assert.ok(await pane.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop < 36))
  await pane.evaluate((el) => {
    el.scrollTop = 0
  })
  await l('.jumpLatest').click()
  await l('.jumpLatest').waitFor({ state: 'detached' })
  assert.ok(await l('.questionScroll').evaluate((el) => el.scrollTop > 0))
  assert.equal(await l('.round h2').textContent(), 'How about keyboard navigation?')
})

test('a member keeps their look, rules and private notes through edits, sharing and undo', async (t) => {
  const { l, page } = await open(t)
  await l('.first .set').first().click()
  assert.equal(await l('.person').count(), 3)
  await l('.person .open').first().click()
  await l('.portrait').click()
  const slots = l('.dress .parts button')
  assert.equal(await slots.count(), 10)
  await slots.nth(1).click()
  await l('.pieces button').nth(3).click()
  await l('.wear .end .primary').click()
  await l('.memberSide h2 textarea').fill('Sage')
  await page.keyboard.press('Enter')
  await l('.person b').filter({ hasText: 'Sage' }).first().waitFor()
  await page.getByRole('button', { name: 'Add a rule' }).click()
  await page.keyboard.type('Test with a fresh project.')
  await page.keyboard.press('Tab')
  // Its notes are on the Memory page, which shows only those of this member then.
  await page.getByRole('button', { name: 'Show in Memory' }).click()
  const field = page.getByPlaceholder('What should Sage remember?')
  await field.fill('Only for Sage')
  await field.press('Enter')
  // All clients need one memory before a note can be given to all of them.
  await page.getByRole('switch', { name: 'One memory for all clients' }).click()
  await l('.memRow').filter({ hasText: 'Only for Sage' }).click()
  await page.getByRole('button', { name: 'Share with the project' }).click()
  await page.getByText('Only Sage receives this note').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await page.getByText('Only Sage receives this note').waitFor()
  await page.getByRole('button', { name: 'Back to the list' }).click()
  await page.getByRole('button', { name: 'Open in Team' }).click()
  await l('.memberMemory').getByText('1 note').waitFor()
  await l('.memberSide .sideTop button').last().click()
  await l('.person .open').nth(1).click()
  assert.equal(await l('.memberMemory').getByText('1 note').count(), 0)
  await l('.person .open').first().click()
  await l('.memberMemory').getByText('1 note').waitFor()
  assert.equal(await l('.memberRules [role=textbox]').last().innerText(), 'Test with a fresh project.')
  await l('.memberSide .acts button').first().click()
  await l('.ask textarea').fill('@Sage Is it ready?')
  await l('.ask button[type=submit]').click()
  await l('.asked').first().waitFor()
  assert.equal(await l('.asked').count(), 1)
  await l('.bar .seg button').first().click()
  await l('.bar .primary').click()
  await l('.role').nth(4).click()
  await l('.roleFooter .primary').click()
  await l('.memberSide').waitFor()
  await l('.memberSide .sideTop button').last().click()
  assert.equal(await l('.person').count(), 4)
})

test('a member is changed where the text stands, and the last change can be taken back', async (t) => {
  const { l, page } = await open(t)
  await l('.first .set').first().click()
  await l('.person .open').first().click()
  const role = l('.memberRole textarea'),
    rules = l('.memberRules [role=textbox]'),
    undo = l('.memberState').getByText('Undo', { exact: true })
  const [first, was] = [await rules.allInnerTexts(), await role.inputValue()]
  // A pencil says how it works, but only to somebody who points at the text. While somebody writes there
  // is the caret and nothing else.
  const style = (el, name) => el.evaluate((x, name) => getComputedStyle(x)[name], name)
  const shown = (n) =>
    page.waitForFunction(
      (n) =>
        [...document.querySelectorAll('.editPen')].filter((x) => getComputedStyle(x).opacity === '1')
          .length === n,
      n,
    )
  await shown(0)
  await l('.memberPrompt').hover()
  await shown(1)
  await l('.memberPrompt .editPen').hover()
  await l('.tip[data-on=true]').getByText('Click the text to edit it').waitFor()
  await l('.memberPrompt .editPen').click()
  await shown(0)
  const prompt = l('.memberPrompt [role=textbox]')
  assert.ok(await prompt.evaluate((el) => el === document.activeElement))
  for (const el of [prompt, prompt.locator('..'), role, role.locator('..')])
    for (const [name, none] of [
      ['backgroundColor', 'rgba(0, 0, 0, 0)'],
      ['borderTopWidth', '0px'],
      ['boxShadow', 'none'],
    ])
      assert.equal(await style(el, name), none)
  await page.keyboard.press('Escape')
  // Escape belongs to the text first, and to the panel after that.
  await role.fill('Not this')
  await page.keyboard.press('Escape')
  assert.equal(await role.inputValue(), was)
  assert.equal(await undo.count(), 0)
  await role.fill('Release manager')
  await page.keyboard.press('Enter')
  await l('.person').first().getByText('Release manager').waitFor()
  await undo.click()
  await l('.person').first().getByText(was).waitFor()
  assert.equal(await undo.count(), 0)
  // Enter leads to the next rule, and an empty one is the end of the list.
  await page.getByRole('button', { name: 'Add a rule' }).click()
  for (const rule of ['Second', 'Third', '']) {
    await page.keyboard.type(rule)
    await page.keyboard.press('Enter')
  }
  assert.deepEqual(await rules.allInnerTexts(), [...first, 'Second', 'Third'])
  // The list gets shorter as soon as the button goes down, and the click still arrives.
  await rules.first().fill('')
  await l('.memberRules li').last().hover()
  await l('.memberRules li button').last().click()
  await l('.memberRules li').nth(1).waitFor({ state: 'detached' })
  assert.deepEqual(await rules.allInnerTexts(), [...first, 'Second'].slice(1))
  // The name of somebody else is not saved.
  const names = await l('.person b').allInnerTexts()
  await l('.memberSide h2 textarea').fill(names[1])
  await l('.memberSide h2').getByRole('alert').waitFor()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  assert.deepEqual(await l('.person b').allInnerTexts(), names)
  // A long text is folded until somebody reads or changes it.
  await prompt.click()
  for (let i = 0; i < 20; i++) {
    await page.keyboard.insertText('One line.')
    await page.keyboard.press('Enter')
  }
  await page.keyboard.press('Control+Enter')
  const whole = l('.memberPrompt')
  const { height } = await whole.boundingBox()
  await whole.getByText('Show less').click()
  await whole.getByText('Show more').waitFor()
  assert.ok((await whole.boundingBox()).height < height / 2)
  await page.keyboard.press('Escape')
  await l('.memberSide').waitFor({ state: 'detached' })
})

test('instructions and rules are written like the description of a task', async (t) => {
  const { l, page } = await open(t)
  await l('.first .set').first().click()
  await l('.person .open').first().click()
  const prompt = l('.memberPrompt [role=textbox]'),
    rule = l('.memberRules [role=textbox]').first(),
    bar = l('.ftStyles')
  // Markdown becomes what it means while somebody writes, and selected words get a bar of styles.
  await prompt.fill('')
  await page.keyboard.type('## Release')
  await page.keyboard.press('Enter')
  await page.keyboard.type('- Read the **whole** change')
  await prompt.locator('h2').getByText('Release').waitFor()
  assert.equal(await prompt.locator('li strong').innerText(), 'whole')
  await page.keyboard.press('Shift+Home')
  await bar.waitFor()
  assert.equal(await bar.locator('button').count(), 12)
  await bar.getByRole('button', { name: 'Numbered list' }).click()
  await prompt.locator('ol').waitFor()
  // An address is written in a field of its own, and the text is not left for it.
  await page.keyboard.press('Control+k')
  await l('.ftLinkEntry input').fill('https://example.org')
  await page.keyboard.press('Enter')
  await prompt.locator('a').first().waitFor()
  assert.equal(await l('.memberState').getByText('Saved').count(), 0)
  await page.keyboard.press('Control+Enter')
  await l('.memberState').getByText('Saved').waitFor()
  // A rule is one line, so it has only the styles of words.
  await rule.click()
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+End')
  await bar.waitFor()
  assert.equal(await bar.locator('button').count(), 5)
  await bar.getByRole('button', { name: 'Bold' }).click()
  await rule.locator('strong').waitFor()
  await page.keyboard.press('End')
  await page.keyboard.type(' x'.repeat(90))
  await l('.memberRules')
    .getByRole('alert')
    .getByText(/^Too long by \d+ characters\.$/)
    .waitFor()
  await page.keyboard.press('Escape')
  await l('.memberRules').getByRole('alert').waitFor({ state: 'detached' })
  // What the client is told is the Markdown.
  await page.getByRole('button', { name: /^What .* is told/ }).click()
  await page.locator('dialog').getByText('1. [Read the **whole** change](https://example.org)').waitFor()
})

test('a card opens Update with AI for that member in one click', async (t) => {
  const { l, page } = await open(t)
  await l('.first .set').first().click()
  const card = l('.person').nth(1)
  const name = await card.locator('.about b').innerText()
  const update = card.getByRole('button', { name: 'Update with AI · ' + name })
  const actions = card.locator('.quick')
  const opacity = () =>
    actions.evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished))
      return getComputedStyle(el).opacity
    })
  await page.mouse.move(0, 0)
  assert.equal(await opacity(), '0')
  await card.hover()
  assert.equal(await opacity(), '1')
  assert.equal(await update.getAttribute('data-tip'), 'Update with AI')
  await update.click()
  assert.equal(await l('.questionStart h1').innerText(), 'Editing ' + name)
  assert.equal(await l('.draftChat .ask textarea').inputValue(), '@' + name + ' ')
  assert.ok(await l('.draftChat .ask [type=submit]').isDisabled())
  await page.getByRole('button', { name: 'Back to members' }).click()
  await card.waitFor()
  assert.equal(await l('.memberSide').count(), 0)
})

test('the sessions of a member are on the card and in the panel, and each one opens its page', async (t) => {
  const { l, page } = await open(t)
  await l('.first .set').first().click()
  const card = l('.person').first(),
    lately = card.locator('.lately button'),
    lines = l('.memberSide').getByRole('region', { name: 'Sessions' }).locator('.memberLine')
  await lately.first().waitFor()
  // The card has the newest ones, each title once, and leads to all of them.
  assert.equal(await lately.count(), 3)
  await card.getByText('Free', { exact: true }).waitFor()
  assert.match(await lately.last().innerText(), /^All \d+ sessions$/)
  await page.mouse.move(0, 0)
  const [recent, , all] = await lately.evaluateAll((buttons) =>
    buttons.map((b) => {
      const { color, backgroundColor, boxShadow } = getComputedStyle(b)
      return { color, backgroundColor, boxShadow }
    }),
  )
  assert.notEqual(all.color, recent.color)
  assert.equal(all.backgroundColor, recent.backgroundColor)
  assert.equal(all.boxShadow, recent.boxShadow)
  assert.equal(await lately.last().locator('svg').count(), 0)
  await lately.last().click()
  await l('.filtered').getByText('Rivet').waitFor()
  await l('#agentTab-team').click()
  await card.locator('.open').click()
  assert.equal(await lines.count(), 6)
  assert.equal(await lines.last().innerText(), await lately.last().innerText())
  assert.equal(await lines.last().evaluate((b) => getComputedStyle(b).color), all.color)
  const titles = await lines.locator('.cut').allInnerTexts()
  assert.equal(new Set(titles).size, 6)
  // With one line for each there is room for them, whatever their titles are.
  assert.ok((await lines.first().boundingBox()).height < 36)
  // Each of them, however old it is, is also the one that the list beside it shows.
  for (let n = 0; n < 5; n++) {
    await lines.nth(n).click()
    await l('.tmPage').getByText(titles[n], { exact: true }).first().waitFor()
    await l('.slRow[aria-current]').waitFor()
    await l('.filtered').getByText('Rivet').waitFor()
    await l('#agentTab-team').click()
    await card.locator('.open').click()
  }
  // A session that goes on comes first, and says what the member does.
  await l('.memberSide').getByRole('button', { name: 'New session' }).click()
  await page.keyboard.type('Fix the redirect')
  await page.keyboard.press('Control+Enter')
  await l('.slRow[aria-current]').filter({ hasText: 'Fix the redirect' }).waitFor()
  await l('#agentTab-team').click()
  await lately.first().getByText('Fix the redirect').waitFor()
  assert.equal(await card.getByText('Free', { exact: true }).count(), 0)
  assert.equal(await card.getAttribute('data-s'), 'working')
  await lately.first().click()
  await l('.slRow[aria-current]').filter({ hasText: 'Fix the redirect' }).waitFor()
  await l('.tmPage .xterm').first().waitFor()
  assert.equal(await l('.filtered').count(), 0, 'what goes on is at the top of the whole list')
})

test('filtering a large roster keeps the cards and their selection', async (t) => {
  const { l } = await open(t)
  await l('.first .set').first().click()
  for (let i = 3; i < 13; i++) {
    await l('.bar .primary').click()
    await l('.role').nth(i).click()
    await l('.roleFooter .primary').click()
    await l('.memberSide .sideTop button').last().click()
  }
  const visible = l('.person:visible')
  assert.equal(await visible.count(), 13)
  const original = await visible.first().elementHandle()
  await visible.first().locator('.open').click()
  const filter = l('.bar input[type=search]')
  await filter.fill('no-such-teammate')
  assert.equal(await visible.count(), 0)
  assert(await original.evaluate((el) => el.isConnected))
  await filter.fill('RIVET')
  assert.equal(await visible.count(), 1)
  assert.equal(await visible.first().locator('.open').getAttribute('aria-pressed'), 'true')
  await filter.fill('')
  assert.equal(await visible.count(), 13)

  const update = visible.first().getByRole('button', { name: 'Update with AI · Rivet' })
  await update.press('Enter')
  assert.equal(await l('.draftChat .ask textarea').inputValue(), '@Rivet ')

  await l('#agentTab-skills').click()
  await l('.shelfName').getByText('browser-testing', { exact: true }).click()
  await l('.memberPicker > button').click()
  const search = l('.memberPicker input[type=search]')
  await search.fill('RIVET')
  assert.equal(await l('.memberPicker .row').count(), 1)
  await l('.memberPicker .row button').click()
  await search.fill('')
  assert.equal(await l('.memberPicker .row').count(), 13)
  assert.equal(await l('.memberPicker .isThere').count(), 1)
})

for (const locale of ['en-US', 'vi-VN'])
  test('Team fits a small window in ' + locale, async (t) => {
    const { l, page } = await open(t, locale)
    const check = async (s) => {
      const bad = await l(s).evaluateAll((els) =>
        els
          .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
          .map((e) => [e.className, e.clientWidth, e.scrollWidth]),
      )
      assert.deepEqual(bad, [])
    }
    await page.setViewportSize({ width: 400, height: 780 })
    await check('.first,.teamPage,.teamWork')
    await l('.first .set').first().click()
    for (const width of [1440, 820, 400]) {
      await page.setViewportSize({ width, height: 780 })
      await l('.person .open').first().click()
      await l('.memberSide').waitFor()
      await check('.teamBody,.teamWork,.sideScroll,.memberSide')
      await l('.portrait').click()
      await l('.dress .parts button').last().click()
      await check('.wear,.wear .dialogBody,.dress,.pieces,.parts,.mirror')
      await page.keyboard.press('Escape')
      await l('.memberSide .sideTop button').last().click()
      await check('.teamPage,.teamBody,.teamWork,.members,.ask,.bar,.scroll')
    }
    await l('.ask textarea').fill('Ready?')
    await l('.ask button[type=submit]').click()
    const status = l('.typing .typingBubble')
    await status.waitFor()
    assert.equal(
      await status.textContent(),
      locale === 'vi-VN' ? 'Rivet, Lens, Fizz đang nhập' : 'Rivet, Lens, Fizz are typing',
    )
    await check('.typing,.typingBubble')
    await l('.asked').first().waitFor()
    await check('.asked,.thread,.replyWho,.roomBar,.ask,.scroll')
  })

/** A local client that works all the time, and says so to the real session watcher. */
const busy = `
  if (!process.env.FLEDGENT_SESSION_MEMBER) return console.log('[]')
  const fs = require('node:fs'), path = require('node:path')
  const dir = path.join(process.env.CLAUDE_CONFIG_DIR, 'sessions')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, process.pid + '.json'), JSON.stringify({
    pid: process.pid, sessionId: require('node:crypto').randomUUID(),
    cwd: process.cwd(), startedAt: Date.now(), status: 'busy',
  }))
  process.stdin.resume()
`

async function openProject(browser, w) {
  const page = await browser.newPage({
    locale: 'en-US',
    viewport: { width: 1380, height: 860 },
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(10000)
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.host !== 'localhost') return route.abort()
    if (url.pathname === '/rpc') return route.fulfill({ json: await w.reply(request.postDataJSON()) })
    const name = url.pathname === '/' ? '/index.html' : url.pathname
    if (request.method() !== 'GET' || !/^\/(parts\/)?[\w.-]+\.(js|html|css)$/.test(name))
      return route.abort()
    return route.fulfill({
      path: path.join(path.dirname(previewFile), 'ui', name),
    })
  })
  const l = (s) => page.locator(s)
  await page.goto('http://localhost/')
  await l('.projectOpen').first().click()
  return { l, page, errors }
}

test('Update with AI opens from a member and waits for a request before starting a session', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const w = await home(t, { claude: chatClient })
  const id = w.init('alpha', 'claude')
  w.start()
  const { l, page, errors } = await openProject(browser, w)
  const read = () => w.ask({ op: 'teamRead', id, history: true })
  await l('#agentTab-team').click()
  await l('.first .set').first().click()
  await l('.person .open').nth(1).click()
  const { members } = await read()
  const name = await l('.memberSide h2 textarea').inputValue()
  const target = members.find((m) => m.name === name)
  const shortcut = l('.memberSide .sideTop').getByRole('button', { name: 'Update with AI' })
  assert.equal(await shortcut.innerText(), '')
  assert.equal(await shortcut.getAttribute('data-tip'), 'Update with AI')
  assert.ok(await shortcut.locator('svg').isVisible())
  await shortcut.click()
  const input = l('.draftChat .ask textarea')
  assert.equal(await input.inputValue(), '@' + name + ' ')
  assert.ok(
    await input.evaluate((el) => el === document.activeElement && el.selectionStart === el.value.length),
  )
  assert.ok(await l('.draftChat .ask [type=submit]').isDisabled())
  assert.equal(await l('.questionStart h1').innerText(), 'Editing ' + name)
  assert.equal(await l('.questionStart .whole').count(), 1)
  assert.equal((await read()).questions.length, 0)
  assert.deepEqual(await w.ask({ op: 'terminalList' }), [])

  // Replacing the entire line must still update the selected member.
  w.put(
    'opencode.db.answer',
    JSON.stringify({ reply: 'Ready for review.', prompt: 'Flag blockers first.' }),
  )
  await input.fill('Flag blockers first.')
  await input.press('Enter')
  await l('.asked').getByText('Ready for review.').waitFor({ timeout: 20000 })
  const before = await read()
  assert.equal(before.questions[0].editing.member, target.id)
  assert.deepEqual(before.members, members)
  // Another profile cannot be substituted into this conversation, even at
  // the current roster revision.
  const other = members.find((m) => m.id !== target.id)
  const switched = await w.reply({
    op: 'teamAsk',
    id,
    key: 'q-switch',
    parent: before.questions[0].id,
    mode: 'describe',
    members: [],
    locale: 'en',
    draft: {
      editing: { member: other.id, revision: before.revision },
      current: before.questions[0].initial,
      choices: { clients: ['claude'], roles: [], skills: [], lessons: [], servers: [], look: {} },
    },
    text: 'Change another profile in this session',
  })
  assert.equal(switched.ok, false)
  assert.equal((await read()).questions.length, 1)
  await page.getByRole('button', { name: 'Update member', exact: true }).click()
  await shortcut.waitFor()
  assert.equal(await l('.memberSide h2 textarea').inputValue(), name)
  assert.deepEqual(
    (await read()).members,
    members.map((m) => (m.id === target.id ? { ...m, prompt: 'Flag blockers first.' } : m)),
  )
  await until(async () => !(await w.ask({ op: 'terminalList' })).length, 'setup closed', 8000)
  // A saved edit thread is already bound to this member. A bare follow-up
  // should resume the original session with the latest saved profile.
  await l('.adding').click()
  await l('.adds .aiSetup').click()
  await l('.askRow').filter({ hasText: 'Flag blockers first.' }).click()
  await l('.asked').getByText('Ready for review.').waitFor()
  assert.deepEqual(await w.ask({ op: 'terminalList' }), [])
  w.put('opencode.db.answer', JSON.stringify({ reply: 'Follow-up ready.', title: 'Issue reviewer' }))
  await input.fill('Use the title Issue reviewer.')
  await input.press('Enter')
  await l('.asked').getByText('Follow-up ready.').waitFor({ timeout: 20000 })
  const { questions } = await read()
  assert.equal(questions.length, 2)
  assert.equal(questions[0].parent, questions[1].id)
  assert.equal(questions[0].editing.member, target.id)
  assert.equal(questions[0].initial.prompt, 'Flag blockers first.')
  const turns = fs
    .readFileSync(w.env.OPENCODE_DB + '.turns', 'utf8')
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  assert.equal(turns[0].sessionId, turns[1].sessionId)
  await page.getByRole('button', { name: 'Update member', exact: true }).click()
  await shortcut.waitFor()
  assert.deepEqual(
    (await read()).members,
    members.map((m) =>
      m.id === target.id ? { ...m, prompt: 'Flag blockers first.', title: 'Issue reviewer' } : m,
    ),
  )
  await until(async () => !(await w.ask({ op: 'terminalList' })).length, 'update closed', 8000)
  assert.deepEqual(errors, [])
})

test('Update with AI stops the current follow-up from the composer and keeps the next draft', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const w = await home(t, { claude: chatClient })
  const id = w.init('alpha', 'claude')
  w.start()
  const { l, page, errors } = await openProject(browser, w)
  const read = () => w.ask({ op: 'teamRead', id, history: true })
  await l('#agentTab-team').click()
  await l('.first .set').first().click()
  await l('.person .open').first().click()
  await l('.memberSide .sideTop').getByRole('button', { name: 'Update with AI' }).click()
  const { members } = await read()
  const input = l('.draftChat .ask textarea')
  const send = l('.askEnd').getByRole('button', { name: 'Send', exact: true })
  const stop = l('.askEnd').getByRole('button', { name: 'Stop', exact: true })
  w.put('opencode.db.answer', JSON.stringify({ reply: 'First change ready.', title: 'Tracker' }))
  await input.fill('Change the title to Tracker.')
  await send.click()
  await l('.asked').getByText('First change ready.').waitFor({ timeout: 20000 })
  const [session] = await w.ask({ op: 'terminalList' })
  await input.fill('Pause now')
  await send.click()
  await l('.typingMember .chatSession').waitFor()
  await stop.waitFor()
  assert.equal(await l('.roundTop .stopReply, .ask [type=submit]').count(), 0)
  assert.equal(await stop.getAttribute('type'), 'button')
  assert.ok(await stop.isEnabled())
  assert.doesNotMatch(await l('.askKeys').innerText(), /send/)
  await page.setViewportSize({ width: 400, height: 800 })
  assert.ok(await stop.isVisible())
  assert.ok(await l('.askEnd').evaluate((el) => el.scrollWidth <= el.clientWidth))
  const next = 'Report overdue tasks.'
  await input.fill(next)
  await input.press('Enter')
  assert.equal(await input.inputValue(), next)
  await stop.click()
  await l('.messageProblem').getByText('Stopped').waitFor()
  await send.waitFor()
  assert.equal(await stop.count(), 0)
  assert.equal(await input.inputValue(), next)
  assert.ok(await input.evaluate((el) => document.activeElement === el))
  assert.ok(await send.isEnabled())
  const stopped = await read()
  assert.deepEqual(
    stopped.questions.map((q) => q.answers[0].state),
    ['stopped', 'done'],
  )
  assert.deepEqual(stopped.members, members)
  w.put('opencode.db.answer', JSON.stringify({ reply: 'Next change ready.', prompt: next }))
  await input.press('Enter')
  await l('.asked').getByText('Next change ready.').waitFor()
  assert.equal((await read()).questions[0].answers[0].session, session.id)
  assert.deepEqual(errors, [])
})

test('Create with AI reopens a saved member, its terminal and follow-ups in the same chat', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const w = await home(t, { claude: chatClient })
  const id = w.init('alpha')
  const reply = (r) => w.put('opencode.db.answer', JSON.stringify(r))
  const read = () => w.ask({ op: 'teamRead', id, history: true })
  const closed = () =>
    until(async () => !(await w.ask({ op: 'terminalList' })).length, 'setup closed', 8000)
  w.start()
  const { l, page, errors } = await openProject(browser, w)
  await l('#agentTab-team').click()
  await l('.first').getByRole('button', { name: 'Create with AI' }).click()
  const message = l('.draftChat .ask textarea')
  reply({
    reply: 'Ready to review.',
    name: 'Tick',
    role: 'reviewer',
    prompt: 'Track tasks.',
    always: ['Ask before changes.'],
  })
  await message.fill('Build a task tracker')
  await message.press('Enter')
  await l('.asked').getByText('Ready to review.').waitFor({ timeout: 20000 })
  await l('.draftSave .primary').click()
  await l('.person').first().waitFor()
  await closed()
  const [original] = (await read()).members
  assert.equal(original.name, 'Tick')

  await l('.adding').click()
  await l('.adds .aiSetup').click()
  await l('.askRow').filter({ hasText: 'Build a task tracker' }).click()
  await l('.asked').getByText('Ready to review.').waitFor()
  assert.equal(await l('.asked .chatSession, .draftPreview, .askDock .btn.soft').count(), 0)
  await l('.askEnd').getByText('Editing Tick').waitFor()
  await message.fill('Change how you track tasks')
  assert.ok(await l('.draftChat .ask [type=submit]').isEnabled())
  await message.fill('@Missing list overdue tasks')
  assert.ok(await l('.draftChat .ask [type=submit]').isDisabled())
  await message.fill('@Tick and @Missing list overdue tasks')
  assert.ok(await l('.draftChat .ask [type=submit]').isDisabled())
  await message.fill('@Ti')
  await l('.mentionPicker [role=option]').getByText('Tick', { exact: false }).first().click()
  assert.match(await message.inputValue(), /^@Tick /)
  assert.deepEqual(await w.ask({ op: 'terminalList' }), [])
  const terminal = l('.roomBar .chatSession')
  const panel = l('.chatSessionPanel')
  await terminal.click()
  await panel.locator('.terminalBox').waitFor()
  const [opened] = await w.ask({ op: 'terminalList' })
  assert.equal((await read()).questions.length, 1)
  await terminal.click()
  await panel.waitFor({ state: 'detached' })
  await l('.asked .chatSession').click()
  await panel.waitFor()
  assert.equal(await terminal.getAttribute('aria-expanded'), 'true')
  await terminal.click()
  assert.deepEqual(
    (await w.ask({ op: 'terminalList' })).map((x) => x.id),
    [opened.id],
  )
  reply({ reply: 'Updated draft.', prompt: 'List overdue tasks first.' })
  await message.fill('List overdue tasks first.')
  await message.press('Enter')
  await l('.asked').getByText('Updated draft.').waitFor({ timeout: 20000 })
  const before = await read()
  assert.deepEqual(before.members, [original])
  assert.equal(before.questions.length, 2)
  assert.equal(before.questions[0].parent, before.questions[1].id)
  assert.equal(before.questions[0].answers[0].session, opened.id)
  assert.equal(before.questions[0].editing.member, original.id)
  const log = (file) =>
    fs
      .readFileSync(w.env.OPENCODE_DB + file, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
  const turns = log('.turns')
  assert.equal(turns.length, 2)
  assert.equal(turns[1].sessionId, turns[0].sessionId)
  assert.notEqual(turns[1].pid, turns[0].pid)
  assert.equal(turns[1].input, 'List overdue tasks first.')
  assert.equal(log('.tools')[1].draft.current.name, 'Tick')
  assert.deepEqual(log('.tools')[1].draft.current.memory.notes, [])
  reply({ reply: 'Updated title.', title: 'Task tracker' })
  await message.fill('Give them the title Task tracker')
  await message.press('Enter')
  await l('.asked').getByText('Updated title.').waitFor({ timeout: 20000 })
  assert.equal(log('.turns')[2].sessionId, turns[1].sessionId)
  assert.equal(log('.tools')[2].draft.current.prompt, 'List overdue tasks first.')
  await page.getByRole('button', { name: 'Update member', exact: true }).click()
  await l('.person').first().waitFor()
  await closed()
  assert.deepEqual((await read()).members, [
    { ...original, title: 'Task tracker', prompt: 'List overdue tasks first.' },
  ])
  const edit = before.questions[0]
  const stale = await w.reply({
    op: 'teamAsk',
    id,
    key: 'q-stale',
    mode: 'describe',
    members: [],
    locale: 'en',
    draft: {
      editing: edit.editing,
      current: edit.initial,
      choices: { clients: ['claude'], roles: [], skills: [], lessons: [], servers: [], look: {} },
    },
    text: 'Use an outdated copy',
  })
  assert.equal(stale.ok, false)
  assert.equal((await read()).questions.length, 3)
  assert.deepEqual(await w.ask({ op: 'terminalList' }), [])
  await l('.adding').click()
  await l('.adds .aiSetup').click()
  await l('.askRow').filter({ hasText: 'Build a task tracker' }).click()
  await l('.asked').getByText('Updated title.').waitFor()
  assert.equal(await l('.draftPreview').count(), 0)
  assert.deepEqual(await w.ask({ op: 'terminalList' }), [])
  reply({ reply: 'Language updated.', prompt: 'Always answer in Vietnamese.' })
  await message.fill('@Tick Always answer in Vietnamese.')
  await message.press('Enter')
  await l('.asked').getByText('Language updated.').waitFor({ timeout: 20000 })
  assert.equal(log('.turns')[3].sessionId, turns[0].sessionId)
  assert.equal(log('.tools')[3].draft.current.title, 'Task tracker')
  const latest = await read()
  assert.equal(latest.questions[0].parent, before.questions[1].id)
  assert.equal(latest.members[0].prompt, 'List overdue tasks first.')
  await page.getByRole('button', { name: 'Update member', exact: true }).click()
  await l('.person').first().waitFor()
  await closed()
  assert.deepEqual((await read()).members, [
    { ...original, title: 'Task tracker', prompt: 'Always answer in Vietnamese.' },
  ])
  assert.deepEqual(errors, [])
})

test('Create with AI stops an active request when leaving Team and keeps its history on return', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const w = await home(t, { claude: chatClient })
  const id = w.init('alpha')
  w.start()
  const { l, errors } = await openProject(browser, w)
  await l('#agentTab-team').click()
  await l('.first').getByRole('button', { name: 'Create with AI' }).click()
  await l('.ask textarea').fill('Pause now')
  await l('.ask textarea').press('Enter')
  await l('.typingMember .chatSession').waitFor({ timeout: 18000 })
  assert.equal((await w.ask({ op: 'terminalList' })).length, 1)
  await l('#agentTab-home').click()
  await until(
    async () => !(await w.ask({ op: 'terminalList' })).length,
    'setup stopped on navigation',
    8000,
  )
  await l('#agentTab-team').click()
  await l('.draftChat .messageProblem').waitFor()
  const { questions, active } = await w.ask({ op: 'teamRead', id, history: true })
  assert.equal(active, false)
  assert.equal(questions[0].answers[0].state, 'stopped')
  assert.equal(questions[0].text, 'Pause now')
  assert.deepEqual(await w.ask({ op: 'terminalList' }), [])
  assert.deepEqual(errors, [])
})

test('Create with AI animates typing and streams one live reply across tools and approval', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const w = await home(t, { claude: chatClient })
  const id = w.init('alpha')
  w.put('opencode.db.answer', JSON.stringify({ reply: 'Preview ready.', name: 'Gray' }))
  w.start()
  const { l, page, errors } = await openProject(browser, w)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await l('#agentTab-team').click()
  await l('.first').getByRole('button', { name: 'Create with AI' }).click()
  await l('.ask textarea').fill('Stream the preview')
  await l('.ask textarea').press('Enter')
  const typing = l('.typingMember')
  await typing.getByText('Claude Code is typing').waitFor({ timeout: 18000 })
  const stop = l('.askEnd').getByRole('button', { name: 'Stop', exact: true })
  assert.ok(await stop.isEnabled())
  assert.equal(await l('.roundTop .stopReply, .ask [type=submit]').count(), 0)
  const animations = (el) => el.evaluate((node) => node.getAnimations({ subtree: true }).length)
  const phases = await typing
    .locator('.typingDots > i')
    .evaluateAll((dots) =>
      dots.flatMap((dot) => dot.getAnimations().map((a) => a.effect.getTiming().delay)),
    )
  assert.equal(new Set(phases).size, 3)
  const projectIcon = () => l('.agentPick .avatar .agentSprite').first().innerHTML()
  const portrait = (row) => row.locator('.chatPortrait .avatar .agentSprite').innerHTML()
  assert.equal(await portrait(l('.roomBar')), await projectIcon())
  assert.equal(await portrait(typing), await projectIcon())
  assert.ok(await animations(typing.locator('.chatPortrait')))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await animations(typing), 0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })

  const [session] = await w.ask({ op: 'terminalList' })
  const step = () => w.ask({ op: 'terminalWrite', id: session.id, text: 'y' })
  const bubble = l('.asked')
  await step()
  await bubble.locator('.answerText b').getByText('the project').waitFor()
  assert.equal(await bubble.getAttribute('aria-busy'), 'true')
  assert.equal(await portrait(bubble), await projectIcon())
  assert.equal(await typing.count(), 0)
  assert.equal(await bubble.locator('.typingDots').count(), 1)
  const original = await bubble.elementHandle()
  await step()
  await bubble.getByText('Checking the rules.').waitFor()
  await l('.typingMember[data-waiting]').waitFor()
  assert.ok(await stop.isEnabled())
  assert.equal(await animations(typing), 0)
  assert.doesNotMatch(await bubble.innerText(), /private-input|private-output/)
  await step()
  await bubble.getByText('Preview ready.').waitFor()
  assert.equal(await stop.count(), 0)
  assert.ok(await l('.ask [type=submit]').isDisabled())
  assert.ok(await original.evaluate((node) => node.isConnected))
  assert.equal(await l('.typingDots, .typingMember, .asked[aria-busy=true]').count(), 0)
  const { questions } = await w.ask({ op: 'teamRead', id, history: true })
  const [answer] = questions[0].answers
  assert.equal(answer.partial, undefined)
  assert.equal(answer.text, 'Reading **the project**.\n\nChecking the rules.\n\nPreview ready.')
  assert.deepEqual(errors, [])
})

test('Create with AI saves a reviewed profile and retries only missing private notes', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const w = await home(t, { claude: chatClient })
  const id = w.init('alpha')
  const reply = (r) => w.put('opencode.db.answer', JSON.stringify(r))
  w.start()
  const [a] = (await w.ask({ op: 'list' })).agents
  const route = a.freehand.routes.find((r) => r.name === 'repo-links')
  await w.ask({
    op: 'route',
    id,
    version: a.version,
    key: route.key,
    enabled: true,
  })
  const { l, page, errors } = await openProject(browser, w)
  const read = async () => (await w.ask({ op: 'teamRead', id })).members
  const saved = []
  let fail = true
  await page.route('**/rpc', async (request) => {
    const q = request.request().postDataJSON()
    if (q.op === 'teamMemory' && q.request.op === 'add') {
      if (fail && saved.length === 1) {
        fail = false
        return request.fulfill({ json: { ok: false, error: 'unavailable' } })
      }
      saved.push(q.request.text)
    }
    return request.fallback()
  })
  await l('#agentTab-team').click()
  await page.getByRole('button', { name: 'Browse roles' }).click()
  const setup = l('.adds').getByRole('button', { name: 'Create with AI' })
  const search = l('.adds').getByLabel('Search by role, name or skill')
  await search.fill('QA')
  await search.press('Enter')
  assert.deepEqual(await read(), [])
  assert.deepEqual(await w.ask({ op: 'terminalList' }), [])
  await setup.click()
  assert.equal(await l('.ask textarea').inputValue(), '')
  reply({
    reply: 'Review the draft.',
    role: 'reviewer',
    name: 'Gray',
    title: 'QA',
    look: { hat: 'cap', top: '#4b78d8' },
    prompt: 'Read the changes.',
    always: ['Ask for evidence.'],
    servers: { project: false, own: ['repo-links'], right: 'look' },
    skills: {
      project: false,
      own: ['qa-check'],
      texts: { 'qa-check': 'Describe each failure.' },
    },
    memory: { mode: 'private', notes: ['Friday releases.', 'Monday reviews.'] },
  })
  await l('.ask textarea').fill('Design a QA reviewer')
  await l('.ask textarea').press('Enter')
  await l('.asked').getByText('Review the draft.').waitFor({ timeout: 20000 })
  const [session] = await w.ask({ op: 'terminalList' })
  assert.equal(session.agent, id)
  assert.equal(session.run, undefined)
  assert.ok(!session.member)
  assert.equal(await l('.roomBar .chatSession').count(), 1)
  await l('.asked .chatSession').click()
  await l('.chatSessionPanel').waitFor()
  const profile = await l('.draftPreview').boundingBox()
  const terminal = await l('.beside:has(.chatSessionPanel)').boundingBox()
  assert.equal(profile.y, terminal.y)
  assert.equal(profile.height, terminal.height)
  assert.equal(await l('.chatSessionPanel .rnSessionActions').count(), 0)
  await l('.asked .chatSession').click()
  await l('.chatSessionPanel').waitFor({ state: 'detached' })
  const name = l('.draftPreview h2 textarea')
  await name.fill('You')
  await name.press('Enter')
  await l('.draftSave [role=alert]').waitFor()
  assert.equal(await l('.draftSave .primary').isDisabled(), true)
  await name.fill('Sage')
  await name.press('Enter')
  await part(page, /^Memory/)
  await l('.draftPreview .memberNote [role=textbox]').first().fill('Thursday releases.')
  await page.keyboard.press('Control+Enter')
  const message = l('.ask textarea')
  reply({ reply: 'Bad reply', servers: { own: ['invented'] } })
  await message.fill('Use the new server')
  await message.press('Enter')
  await l('.asked').getByText('That change is unavailable.').waitFor()
  assert.equal(await name.inputValue(), 'Sage')
  assert.equal(await message.inputValue(), '')
  reply({
    reply: 'Hat and access updated.',
    look: { hat: 'beret' },
    servers: { right: 'all' },
  })
  await message.fill('Try a beret and allow all tools')
  await message.press('Enter')
  await l('.asked').getByText('Hat and access updated.').waitFor()
  const log = (file) =>
    fs
      .readFileSync(w.env.OPENCODE_DB + file, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
  const turns = log('.turns')
  assert.equal(turns.length, 3)
  assert.equal(new Set(turns.map((x) => x.sessionId)).size, 1)
  assert.equal(new Set(turns.map((x) => x.pid)).size, 1)
  assert.equal(turns[0].cwd, path.join(w.base, 'alpha'))
  assert.equal(turns[0].input, 'Design a QA reviewer')
  assert.match(turns[0].profile, /update_member_draft/)
  const calls = log('.tools')
  assert.deepEqual(calls[0].names, ['read_member_draft', 'member_options', 'update_member_draft'])
  assert.equal(calls[1].result, null)
  assert.equal(calls[2].draft.current.name, 'Sage')
  assert.equal(calls[2].draft.current.memory.notes[0], 'Thursday releases.')
  assert.ok(!JSON.stringify(calls).includes(route.key))
  const { questions } = await w.ask({ op: 'teamRead', id, history: true })
  assert.ok(questions.every((q) => q.answers[0].session === session.id && !q.answers[0].run))
  assert.equal(questions.filter((q) => !q.parent).length, 1)
  await l('.setupHeading .iconBtn').first().click()
  await until(async () => !(await w.ask({ op: 'terminalList' })).length, 'closed setup session', 8000)
  await l('.first').getByRole('button', { name: 'Create with AI' }).click()
  await l('.askRow').filter({ hasText: 'Design a QA reviewer' }).click()
  assert.equal(await name.inputValue(), 'Sage')
  assert.equal(await l('.asked .chatSession').count(), 0)
  assert.deepEqual(await read(), [])
  assert.equal(saved.length, 0)
  assert.equal(await l('.draftSave .primary').isDisabled(), true)
  await l('.draftSave input').check()
  await l('.draftSave .primary').click()
  await page.getByRole('alert').filter({ hasText: 'These notes still need to be saved.' }).waitFor()
  await l('dialog').getByText('Monday reviews.', { exact: true }).waitFor()
  assert.equal((await read()).length, 1)
  await page.getByRole('button', { name: 'Try again' }).click()
  await l('dialog').waitFor({ state: 'detached' })
  await l('.toast').getByText('Sage joined the team').waitFor()
  assert.equal(await l('.teamMessage').count(), 0)
  assert.equal(await l('.toast').evaluate((el) => getComputedStyle(el).position), 'fixed')
  const roster = await read()
  assert.equal(roster.length, 1)
  const [m] = roster
  assert.equal(m.name, 'Sage')
  assert.equal(m.look.shape, undefined)
  assert.equal(m.look.hat, 'beret')
  assert.equal(m.look.top, '#4b78d8')
  assert.equal(m.prompt, 'Read the changes.')
  assert.deepEqual(m.always, ['Ask for evidence.'])
  assert.equal(m.skills.texts['qa-check'], 'Describe each failure.')
  assert.equal(m.servers.right, 'all')
  assert.deepEqual(m.servers.own, ['repo-links'])
  assert.equal(m.memory.mode, 'private')
  const { notes } = await w.ask({
    op: 'teamMemory',
    id,
    member: m.id,
    request: { op: 'list' },
  })
  assert.deepEqual(saved, ['Thursday releases.', 'Monday reviews.'])
  assert.deepEqual(
    notes
      .filter((n) => n.own)
      .map((n) => n.text)
      .sort(),
    saved.toSorted(),
  )
  assert.deepEqual(await w.ask({ op: 'terminalList' }), [])
  await l('.toast').getByRole('button', { name: 'Undo' }).click()
  await l('.first').waitFor()
  assert.deepEqual(await read(), [])
  assert.deepEqual(errors, [])
})

test(
  'the production page asks only eligible clients and opens the interactive project session',
  { timeout: 45000 },
  async (t) => {
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const w = await home(t, { claude: chatClient, codex: 'process.exit(1)' })
    const id = w.init('alpha', 'claude')
    const file = w.put('alpha/README.md', 'snapshot-only evidence')
    const task = (name, owner) =>
      w.put(
        'alpha/.tasks/' + name + '.md',
        [
          '---',
          'type: task',
          'title: Check ' + name,
          'x-fledgent-status: in-progress',
          owner,
          '---',
          '',
          'Retain this work.',
          '',
        ].join('\n'),
      )
    const solo = task('t-001', 'x-fledgent-owner: Rivet')
    const pair = task('t-002', 'x-fledgent-assignees: [You, Rivet]')
    const readTask = (name) => fs.readFileSync(name, 'utf8')
    w.start()
    await w.ask({ op: 'filesTaskSettings', id, mode: 'project' })
    const { l, page, errors } = await openProject(browser, w)
    await l('#agentTab-team').click()
    await l('.first .set').first().click()
    await l('.person .open').first().click()
    await page.getByRole('button', { name: 'What Rivet is told' }).click()
    await l('.toldPart[data-force=must]').waitFor()
    const roster = await w.ask({ op: 'teamRead', id })
    const profile = await w.ask({
      op: 'teamPreview',
      id,
      member: roster.members[0].id,
      client: 'claude',
    })
    const shown = await l('.toldPart pre').allTextContents()
    assert.equal(shown.join(''), profile.instructions)
    assert.match(shown[1], /You are Rivet/)
    await page.keyboard.press('Escape')
    await l('.told').waitFor({ state: 'detached' })
    await l('.memberWork').getByText('Check t-002').waitFor()
    assert.equal(await l('.memberWork .memberLine').count(), 2)
    await page.getByRole('button', { name: 'More for Rivet' }).click()
    await page.getByRole('menuitem', { name: 'Remove from team' }).click()
    await until(
      () => !readTask(solo).includes('Rivet') && !readTask(pair).includes('Rivet'),
      'unassigned open tasks',
      4500,
    )
    assert.match(readTask(pair), /You/)
    for (const name of [solo, pair]) {
      assert.match(readTask(name), /in-progress/)
      assert.match(readTask(name), /Retain this work/)
    }
    await l('.teamMessage').getByRole('button', { name: 'Undo' }).click()
    await until(
      () => readTask(solo).includes('Rivet') && readTask(pair).includes('Rivet'),
      'restored owners',
      4500,
    )
    assert.match(readTask(pair), /You/)
    await l('.person .open').nth(2).click()
    await page.getByRole('button', { name: /^Works with/ }).click()
    assert.equal(await page.getByRole('menuitemradio', { name: /^OpenCode/ }).count(), 0, 'not here')
    await page.getByRole('menuitemradio', { name: /^Codex/ }).click()
    // Its program goes away later. The member keeps it, and the page says what is missing.
    for (const name of ['codex', 'codex.cmd']) fs.rmSync(path.join(w.base, 'bin', name), { force: true })
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await page.getByRole('button', { name: /^Works with/ }).click()
    await page.getByRole('menuitemradio', { name: /^Codex.*Not installed/ }).waitFor()
    await page.keyboard.press('Escape')
    await l('.memberSide .sideTop button').last().click()
    await l('.askDetail')
      .getByText(/Fizz \(Codex\)/)
      .waitFor()
    const price = 'packages/storefront/src/checkout/calculations/price.js'
    w.put('alpha/' + price, 'export const chosenEvidence = 7')
    w.put('alpha/.env', 'KEY=never-read')
    await page.getByRole('button', { name: 'Add files' }).click()
    await l('#pop input[type=search]').fill('price')
    const list = l('#pop .pickList')
    await list.getByRole('menuitemcheckbox', { name: /price\.js/ }).click()
    assert.ok(await list.evaluate((el) => el.scrollWidth === el.clientWidth))
    await page.keyboard.press('Escape')
    await l('.askFiles').getByText('price.js', { exact: true }).waitFor()
    await l('.ask textarea').fill('Can we release?')
    await l('.ask button[type=submit]').click()
    await page.getByText('Rivet has the evidence', { exact: true }).first().waitFor()
    await page.getByText('Other role responded', { exact: true }).first().waitFor()
    const { questions } = await w.ask({ op: 'teamRead', id, history: true })
    const { answers } = questions[0]
    assert.deepEqual(questions[0].files, [price])
    assert.deepEqual(
      answers.map((a) => a.state),
      ['done', 'done', 'skipped'],
    )
    assert.equal(answers[2].session, undefined)
    assert.equal(new Set(answers.map((a) => a.session).filter(Boolean)).size, 2)
    assert.ok(answers.every((a) => !a.run))
    assert.equal(fs.readFileSync(file, 'utf8'), 'snapshot-only evidence')
    const session = l('.asked')
      .first()
      .getByRole('button', { name: /^Open .+’s session$/ })
    assert.equal(await session.innerText(), '')
    const input = l('.ask textarea')
    await input.fill('Follow-up in progress')
    await session.click()
    const panel = l('.detailsPlace .chatSessionPanel')
    const terminal = panel.locator('.terminalBox[data-ready=true] .xterm')
    await terminal.waitFor()
    assert.equal(await l('#agentTab-team').getAttribute('aria-selected'), 'true')
    assert.equal(await session.getAttribute('aria-expanded'), 'true')
    assert.equal(await input.inputValue(), 'Follow-up in progress')
    const first = await panel.locator('h2').innerText()
    const other = first === 'Rivet' ? 'Lens' : 'Rivet'
    await l('.roomMenu > button').click()
    await l('.roomPeople')
      .getByRole('button', { name: 'Open ' + other + '’s session' })
      .click()
    await panel.getByRole('heading', { name: other }).waitFor()
    await terminal.waitFor()
    assert.equal(await panel.count(), 1)
    assert.equal(await l('.chatOptions').isVisible(), false)
    assert.equal(await session.getAttribute('aria-expanded'), 'false')
    assert.equal(await panel.locator('.seg, .rnTalk').count(), 0)
    await l('.detailsClose').click()
    await panel.waitFor({ state: 'detached' })
    assert.equal(await input.inputValue(), 'Follow-up in progress')
    await session.click()
    await panel.getByRole('button', { name: 'Open in Sessions' }).click()
    await l('.tmPage').waitFor()
    assert.deepEqual(errors, [])
  },
)

test(
  'a member needing permission accepts terminal input beside the same chat',
  { timeout: 45000 },
  async (t) => {
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const w = await home(t, { claude: chatClient })
    w.init('alpha', 'claude')
    w.start()
    const { l, page, errors } = await openProject(browser, w)
    await l('#agentTab-team').click()
    await l('.first .set').first().click()
    await l('.ask textarea').fill('@Rivet Needs approval')
    await l('.ask button[type=submit]:enabled').waitFor()
    await l('.ask textarea').press('Enter')
    const waiting = l('.typingMember[data-waiting]')
    await waiting.getByText('Rivet needs your attention').waitFor({ timeout: 18000 })
    await waiting.getByRole('button', { name: 'Open Rivet’s session' }).click()
    const panel = l('.detailsPlace .chatSessionPanel')
    const terminal = panel.locator('.terminalBox[data-ready=true] .xterm-helper-textarea')
    await terminal.waitFor({ state: 'attached' })
    assert.equal(await l('#agentTab-team').getAttribute('aria-selected'), 'true')
    const sessions = await w.ask({ op: 'terminalList' })
    assert.equal(sessions.length, 1)
    assert.equal(sessions[0].look.state, 'waiting')
    await terminal.focus()
    await page.keyboard.press('y')
    // The first text can appear before the permission state settles.
    const finished = l('.asked[data-s=done] .answerText')
    await finished.getByText('Rivet turn 1').waitFor({ timeout: 15000 })
    assert.equal(await l('.typingMember').count(), 0)
    assert.equal(await panel.isVisible(), true)
    await page.keyboard.press('Escape')
    assert.equal(await panel.isVisible(), true)
    await page.setViewportSize({ width: 400, height: 740 })
    await l('.ask textarea').fill('Still here')
    const chat = await l('.ask').boundingBox()
    const side = await panel.boundingBox()
    const room = await l('.roomBar').boundingBox()
    assert.ok(chat.y >= room.y + room.height + 40)
    assert.ok(side.y >= chat.y + chat.height)
    await l('.detailsClose').click()
    assert.equal(await l('.ask textarea').inputValue(), 'Still here')
    const after = await w.ask({ op: 'terminalList' })
    assert.deepEqual(
      after.map((x) => x.id),
      [sessions[0].id],
    )
    assert.ok(!after[0].ended)
    await w.ask({ op: 'terminalClose', id: sessions[0].id })
    await l('.ask textarea').press('Enter')
    await finished.getByText('Rivet turn 2').waitFor({ timeout: 15000 })
    const [resumed] = await w.ask({ op: 'terminalList' })
    assert.notEqual(resumed.id, sessions[0].id)
    assert.equal(resumed.resume, sessions[0].resume)
    await l('.asked .chatSession').first().click()
    await terminal.waitFor({ state: 'attached' })
    assert.equal(await l('.asked .chatSession[aria-expanded=true]').count(), 2)
    assert.deepEqual(errors, [])
  },
)

test(
  'group streaming keeps the avatar stack aligned and shows a live peer in the terminal',
  {
    timeout: 55000,
  },
  async (t) => {
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const w = await home(t, { claude: chatClient })
    const id = w.init('alpha', 'claude')
    w.start()
    const { l, page, errors } = await openProject(browser, w)
    await page.setViewportSize({ width: 1580, height: 930 })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await l('#agentTab-team').click()
    await l('.first .set').first().click()
    const composer = l('.ask textarea')
    await composer.fill('Stream the preview')
    await l('.ask button[type=submit]:enabled').waitFor()
    await composer.press('Enter')
    const activity = l('.typing .typingBubble')
    await activity.filter({ hasText: 'Rivet, Lens, Fizz are typing' }).waitFor({ timeout: 18000 })
    assert.equal(await activity.count(), 1)
    assert.equal(await l('.askRow[aria-current=page] .activePreview').count(), 0)
    assert.equal(await activity.locator('svg').count(), 0)
    assert.deepEqual(await activity.locator('.typingName').allTextContents(), ['Rivet', 'Lens', 'Fizz'])
    const portraits = l('.typingFaces .chatPortrait')
    await portraits.nth(2).waitFor()
    const rects = await portraits.evaluateAll((items) =>
      items.map((i) => i.getBoundingClientRect().toJSON()),
    )
    assert.ok(rects[0].right > rects[1].left && rects[1].right > rects[2].left)
    assert.ok(rects[0].top === rects[2].top)
    const dots = activity.locator('.typingDots > i')
    assert.equal(await dots.count(), 3)
    const delays = await dots.evaluateAll((nodes) =>
      nodes.flatMap((n) => n.getAnimations().map((a) => a.effect.getTiming().delay)),
    )
    assert.equal(new Set(delays).size, 3)
    const get = async () => (await w.ask({ op: 'teamRead', id, history: true })).questions[0]
    await until(
      async () => (await get()).answers.every((a) => a.state === 'working'),
      'all clients running',
      13000,
    )
    const round = await get()
    const session = (name) => round.answers.find((a) => a.name === name).session
    const advance = (name) => w.ask({ op: 'terminalWrite', id: session(name), text: 'y' })
    const shot = async (name) => {
      if (!process.env.TEAM_CHAT_SHOTS) return
      const close = l('.toast .iconBtn')
      if (await close.isVisible()) await close.click()
      await page.screenshot({ path: path.join(process.env.TEAM_CHAT_SHOTS, name + '.png') })
    }
    await shot('team-typing')
    await l('.typing').getByRole('button', { name: 'Open Lens’s session' }).click()
    const panel = l('.chatSessionPanel')
    await panel.locator('.terminalBox[data-ready=true]').waitFor()
    await advance('Rivet')
    const live = l('.asked[aria-busy=true]')
    await live.getByText('the project').waitFor()
    assert.equal(await live.locator('.replyWho .typingDots').count(), 0)
    assert.equal(await live.locator('.answerText p .typingDots').count(), 1)
    assert.equal(await activity.textContent(), 'Lens, Fizz are typing')
    const original = await live.elementHandle()
    const feed = panel.locator('.teamFeedMessage')
    await feed.getByText('Rivet').waitFor()
    assert.match(await feed.innerText(), /the project/)
    assert.doesNotMatch(await feed.innerText(), /\*\*/)
    assert.equal(await feed.getAttribute('aria-busy'), 'true')
    assert.equal(await l('.typingMember').count(), 2)
    const sizes = await l(
      '.roomBar .chatPortrait, .typingFaces .chatPortrait, .asked .chatPortrait, .chatSessionPanel .tmMark',
    ).evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().width))
    assert.ok(sizes.length >= 7)
    assert.equal(new Set(sizes).size, 1, JSON.stringify(sizes))
    await shot('team-streaming')
    await advance('Rivet')
    await live.getByText('Checking the rules.').waitFor()
    await activity.filter({ hasText: 'Rivet needs your attention' }).waitFor()
    assert.equal(await activity.count(), 1)
    assert.equal(await activity.locator('.typingDots').count(), 1)
    assert.equal(await live.locator('.answerText .typingDots').count(), 0)
    await panel.locator('.teamFeedToggle').click()
    assert.match(await feed.innerText(), /Checking the rules/)
    assert.doesNotMatch(
      (await l('.thread').innerText()) + (await feed.innerText()),
      /private-input|private-output/,
    )
    await advance('Rivet')
    // The final words can arrive before the client reports that the turn ended.
    await l('.asked[data-s=done]').getByText('Rivet turn 1').waitFor()
    assert.equal(await l('.asked .typingDots').count(), 0)
    assert.equal(await feed.getAttribute('aria-busy'), 'false')
    assert.ok(await original.evaluate((node) => node.isConnected))
    assert.equal(await panel.locator('.teamFeedMessage').count(), 1)
    await composer.fill('@Rivet look again')
    await composer.press('Enter')
    await l('.asked[data-s=done]').getByText('Rivet checked').waitFor()
    assert.doesNotMatch(await panel.locator('.teamFeed').innerText(), /look again|Rivet checked/)
    await page.setViewportSize({ width: 420, height: 810 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await shot('team-streaming-narrow')
    const narrow = await l(
      '.roomBar .chatPortrait, .typingFaces .chatPortrait, .asked .chatPortrait, .chatSessionPanel .tmMark',
    ).evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().width).filter(Boolean))
    assert.deepEqual([...new Set(narrow)], [36])
    assert.equal(
      await l('.typingDots')
        .first()
        .evaluate((n) => n.getAnimations({ subtree: true }).length),
      0,
    )
    const fits = await l('.typing').evaluate((n) => n.scrollWidth <= n.clientWidth + 1)
    assert.equal(fits, true)
    await advance('Fizz')
    await activity.filter({ hasText: 'Lens is typing' }).waitFor()
    assert.equal(await activity.count(), 1)
    assert.deepEqual(errors, [])
  },
)

test(
  'reopening the live chat shows the complete reply after a progress report and tools',
  { timeout: 45000 },
  async (t) => {
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const w = await home(t, { claude: chatClient })
    const id = w.init('alpha', 'claude')
    w.start()
    const { l, page, errors } = await openProject(browser, w)
    await l('#agentTab-team').click()
    await l('.first .set').first().click()
    await l('.ask textarea').fill('@Rivet Remaining tasks')
    await l('.ask button[type=submit]:enabled').waitFor()
    await l('.ask textarea').press('Enter')
    const busy = l('.asked[aria-busy=true] .answerText')
    await busy.getByText('Reviewing the task list.').waitFor({ timeout: 16000 })
    assert.doesNotMatch(await busy.innerText(), /summary|private-|secret-|Calling fledgent/)
    assert.equal(await busy.locator('.typingDots').count(), 1)
    const [chat] = (await w.ask({ op: 'teamRead', id, history: true })).questions
    const advance = () => w.ask({ op: 'terminalWrite', id: chat.answers[0].session, text: 'y' })
    await advance()
    await busy.getByText('Checking 13 tasks.').waitFor()
    assert.doesNotMatch(await busy.innerText(), /Reviewing the task list|summary/)
    const rpc = (op) =>
      page.waitForResponse(
        (r) =>
          r.url().endsWith('/rpc') &&
          r.request().method() === 'POST' &&
          r.request().postDataJSON().op === op,
      )
    // Reopen before the leave reaches the app. Late navigation must not
    // retire the terminal when the user is back reading the streaming reply.
    const leaving = Promise.withResolvers()
    const release = Promise.withResolvers()
    await page.route('**/rpc', async (route) => {
      if (route.request().postDataJSON().op !== 'teamLeave') return route.fallback()
      leaving.resolve()
      await release.promise
      return route.fallback()
    })
    const returned = rpc('teamEnter')
    try {
      await l('.newQuestion').click()
      await leaving.promise
      await l('.askRow').filter({ hasText: 'Remaining tasks' }).click()
      await busy.getByText('Checking 13 tasks.').waitFor()
    } finally {
      release.resolve()
    }
    await returned
    await advance()
    await busy.getByText('9 tasks remain').waitFor()
    assert.doesNotMatch(await busy.innerText(), /secret-input|secret-output|Called fledgent/)
    await advance()
    const done = l('.asked[data-s=done] .answerText')
    await done.getByText('Task 9 needs review.').waitFor()
    const visible = await done.innerText()
    assert.equal(visible.match(/Task \d needs review\./g)?.length, 9)
    assert.equal(visible.match(/Checking 13 tasks\./g)?.length, 1)
    assert.doesNotMatch(visible, /Reviewing the task list|summary|private-|secret-|Called fledgent/)
    assert.equal(await done.locator('.typingDots').count(), 0)
    assert.equal((await w.ask({ op: 'terminalList' })).length, 1)
    await l('.newQuestion').click()
    await until(
      async () => !(await w.ask({ op: 'terminalList' })).length,
      'idle terminal released',
      8000,
    )
    assert.deepEqual(errors, [])
  },
)

test(
  'group streaming follows a terminal-only reply into Sessions before a client saves it',
  { timeout: 45000 },
  async (t) => {
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const w = await home(t, { claude: chatClient })
    const id = w.init('alpha', 'claude')
    w.start()
    const { l, page, errors } = await openProject(browser, w)
    await page.setViewportSize({ width: 1580, height: 930 })
    await l('#agentTab-team').click()
    await l('.first .set').first().click()
    await l('.ask textarea').fill('Count on screen')
    await l('.ask button[type=submit]:enabled').waitFor()
    await l('.ask textarea').press('Enter')
    const replies = l('.asked[aria-busy=true]')
    await replies.nth(2).getByText('1, 2, 3').waitFor({ timeout: 18000 })
    assert.equal(await replies.locator('.replyWho .typingDots').count(), 0)
    assert.equal(await replies.locator('.answerText p .typingDots').count(), 3)
    assert.equal(await l('.typing').count(), 0)
    const [round] = (await w.ask({ op: 'teamRead', id, history: true })).questions
    const rivet = round.answers.find((a) => a.name === 'Rivet')
    const advance = () => w.ask({ op: 'terminalWrite', id: rivet.session, text: 'y' })
    await replies.getByRole('button', { name: 'Open Lens’s session' }).click()
    const panel = l('.chatSessionPanel')
    await panel.locator('.teamFeedMessage').nth(1).waitFor()
    assert.deepEqual((await panel.locator('.teamFeedAuthor').allTextContents()).sort(), [
      'Fizz',
      'Rivet',
    ])
    await advance()
    await panel.locator('.teamFeedMessage').getByText('1, 2, 3, 4, 5').waitFor()
    await replies.getByText('1, 2, 3, 4, 5').waitFor()
    if (process.env.TEAM_CHAT_SHOTS) {
      const close = l('.toast .iconBtn')
      if (await close.isVisible()) await close.click()
      await page.screenshot({ path: path.join(process.env.TEAM_CHAT_SHOTS, 'team-counting.png') })
    }
    await panel.getByRole('button', { name: 'Open in Sessions' }).click()
    const peers = l('.tmPane[data-active=true] .teamFeed')
    await peers.getByText('1, 2, 3, 4, 5').waitFor()
    await peers.locator('.teamFeedToggle').click()
    await advance()
    await peers.getByText('1, 2, 3, 4, 5, 6').waitFor()
    assert.equal(await peers.locator('.teamFeedMessage').count(), 2)
    assert.equal(await peers.locator('.teamFeedMessage[aria-busy=true]').count(), 1)
    await l('#agentTab-home').click()
    assert.equal((await w.ask({ op: 'terminalList' })).length, 3)
    const others = round.answers.filter((a) => a.name !== 'Rivet')
    const resume = () =>
      Promise.all(others.map((a) => w.ask({ op: 'terminalWrite', id: a.session, text: 'y' })))
    await resume()
    await until(
      async () => {
        const [chat] = (await w.ask({ op: 'teamRead', id, history: true })).questions
        return chat.answers.filter((a) => a.partial === '1, 2, 3, 4, 5').length === 2
      },
      'remaining members keep working outside Sessions',
      10000,
    )
    await resume()
    await until(
      async () => !(await w.ask({ op: 'terminalList' })).length,
      'closing the transferred chat after the last answer',
      10000,
    )
    const [saved] = (await w.ask({ op: 'teamRead', id, history: true })).questions
    assert.ok(saved.answers.every((a) => a.state === 'done' && a.text === '1, 2, 3, 4, 5, 6'))
    assert.deepEqual(errors, [])
  },
)

test(
  'rapid messages reach a busy teammate before earlier sends are acknowledged',
  { timeout: 45000 },
  async (t) => {
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const w = await home(t, { claude: chatClient })
    const id = w.init('alpha', 'claude')
    w.start()
    const { l, page, errors } = await openProject(browser, w)
    await l('#agentTab-team').click()
    await l('.first .set').first().click()
    const input = l('.ask textarea')
    const messages = ['One Pause now', '@Lens Two Pause now', '@Lens Three Pause now', 'Steer this turn']
    const sent = []
    const gate = Promise.withResolvers()
    await page.route('**/rpc', async (route) => {
      const request = route.request().postDataJSON()
      if (request.op !== 'teamAsk') return route.fallback()
      sent.push(request)
      const reply = await w.reply(request)
      await gate.promise
      return route.fulfill({ json: reply })
    })
    const bubbles = l('.round h1, .round h2')
    const log = () =>
      fs.existsSync(w.env.OPENCODE_DB + '.turns')
        ? fs
            .readFileSync(w.env.OPENCODE_DB + '.turns', 'utf8')
            .trim()
            .split('\n')
            .map((s) => JSON.parse(s))
        : []
    try {
      for (const [index, text] of messages.entries()) {
        await input.fill(text)
        await l('.ask button[type=submit]:enabled').waitFor()
        await input.press('Enter')
        assert.equal(await input.inputValue(), '')
        assert.equal(await input.isEditable(), true)
        assert.deepEqual(await bubbles.allTextContents(), messages.slice(0, index + 1))
      }
      await input.fill('Draft for later')
      await until(() => sent.length === 4, 'all sends dispatched before the first acknowledgement', 5000)
      assert.ok(sent.slice(1).every((q) => q.parent === sent[0].key))
      await until(
        () => log().length === 8,
        'four messages in one Lens session and two for each peer',
        16000,
      )
      for (const name of ['Lens', 'Rivet', 'Fizz']) {
        const turns = log().filter((m) => m.name === name)
        assert.equal(new Set(turns.map((m) => m.pid)).size, 1)
        assert.equal(new Set(turns.map((m) => m.sessionId)).size, 1)
        assert.deepEqual(
          turns.map((m) => m.input.replace(/^\[Team [0-9a-f]{8}\] /, '')),
          name === 'Lens' ? messages : [messages[0], messages[3]],
        )
      }
    } finally {
      gate.resolve()
    }
    await l('.asked').getByText('Lens turn 4', { exact: true }).waitFor()
    await l('.typingMember, .stopReply').first().waitFor({ state: 'detached' })
    assert.deepEqual(await bubbles.allTextContents(), messages)
    assert.equal(await input.inputValue(), 'Draft for later')
    assert.equal(await l('.messageProblem').count(), 0)
    const { questions } = await w.ask({ op: 'teamRead', id, history: true })
    assert.equal(questions.length, 4)
    assert.ok(questions.slice(1).every((q) => q.answers.every((a) => a.state === 'continued')))
    assert.deepEqual(errors, [])
  },
)

test('a rejected direct send restores the draft and its recipient', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const w = await home(t, { claude: chatClient })
  w.init('alpha', 'claude')
  w.start()
  const { l, page, errors } = await openProject(browser, w)
  await l('#agentTab-team').click()
  await l('.first .set').first().click()
  const input = l('.ask textarea')
  const recipient = l('.askEnd button.whom').first()
  await recipient.click()
  await l('#pop.people .fast button').last().click()
  await l('#pop.people .who').filter({ hasText: 'Lens' }).click()
  await page.keyboard.press('Escape')
  assert.equal(await recipient.innerText(), 'Lens')
  const gate = Promise.withResolvers()
  await page.route('**/rpc', async (route) => {
    const q = route.request().postDataJSON()
    if (q.op !== 'teamAsk') return route.fallback()
    await gate.promise
    return route.fulfill({ json: await w.reply({ ...q, files: ['missing-file.txt'] }) })
  })
  const text = 'A private note'
  try {
    await input.fill(text)
    await l('.ask button[type=submit]:enabled').waitFor()
    await input.press('Enter')
    await l('.round h1').waitFor()
  } finally {
    gate.resolve()
  }
  await l('.round').waitFor({ state: 'detached' })
  await until(async () => (await input.inputValue()) === text, 'draft restored', 5000)
  assert.equal(await recipient.innerText(), 'Lens')
  assert.equal((await w.ask({ op: 'terminalList' })).length, 0)
  assert.deepEqual(errors, [])
})

test(
  'leaving during a send saves the reply before closing and preserves the new chat draft',
  { timeout: 35000 },
  async (t) => {
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const w = await home(t, { claude: chatClient })
    const id = w.init('alpha', 'claude')
    w.start()
    const { l, page, errors } = await openProject(browser, w)
    await l('#agentTab-team').click()
    await l('.first .set').first().click()
    const input = l('.ask textarea')
    const gate = Promise.withResolvers()
    let saving
    await page.route('**/rpc', async (route) => {
      const q = route.request().postDataJSON()
      if (q.op !== 'teamAsk') return route.fallback()
      saving = q.key
      await gate.promise
      return route.fulfill({ json: await w.reply(q) })
    })
    try {
      await input.fill('@Rivet Group kickoff')
      await l('.ask button[type=submit]:enabled').waitFor()
      await input.press('Enter')
      await until(() => saving, 'first message sent', 5000)
      await l('.round h1').waitFor()
      await l('.newQuestion').click()
      await input.fill('Next topic')
    } finally {
      gate.resolve()
    }
    await until(
      async () => {
        const [chat] = (await w.ask({ op: 'teamRead', id, history: true })).questions
        return chat?.id === saving && chat.answers[0].state === 'working'
      },
      'original chat keeps working',
      13000,
    )
    assert.equal(await input.inputValue(), 'Next topic')
    assert.equal(await l('.round').count(), 0)
    fs.writeFileSync(w.env.OPENCODE_DB + '.go-Rivet', 'go')
    await until(
      async () => {
        const book = await w.ask({ op: 'teamRead', id, history: true })
        return (
          book.questions[0]?.id === saving &&
          book.questions[0]?.answers[0].state === 'done' &&
          book.questions[0]?.answers[0].text === 'Rivet opened' &&
          !book.active
        )
      },
      'the answer was saved in the old chat',
      13000,
    )
    await until(
      async () => !(await w.ask({ op: 'terminalList' })).length,
      'all old terminals closed',
      8000,
    )
    assert.equal(await input.inputValue(), 'Next topic')
    assert.equal(await l('.round').count(), 0)
    assert.deepEqual(errors, [])
  },
)

test(
  'group chat reuses member sessions, scopes mentions and allows a pass',
  { timeout: 65000 },
  async (t) => {
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const w = await home(t, { claude: chatClient })
    const id = w.init('alpha', 'claude')
    const doc = 'document marker ' + 'abc'.repeat(750)
    w.put('alpha/README.md', doc)
    w.start()
    const { l, errors } = await openProject(browser, w)
    await l('#agentTab-team').click()
    await l('.first .set').first().click()
    const send = async (text) => {
      await l('.ask textarea').fill(text)
      await l('.ask button[type=submit]:enabled').waitFor()
      await l('.ask textarea').press('Enter')
    }
    const finish = async (answer) => {
      await l('.replies').getByText(answer, { exact: true }).waitFor({ timeout: 20000 })
      await l('.roundTop button.btn').first().waitFor({ state: 'detached', timeout: 20000 })
      const { questions, active } = await w.ask({
        op: 'teamRead',
        id,
        history: true,
      })
      assert.equal(!!active, false)
      assert.doesNotMatch(JSON.stringify(questions), /ses_member_|\[\[PASS\]\]/)
      return questions[0]
    }
    const log = () =>
      fs
        .readFileSync(w.env.OPENCODE_DB + '.turns', 'utf8')
        .trim()
        .split('\n')
        .map((s) => JSON.parse(s))
    const ids = (round) => round.answers.map((a) => a.session)
    await send('Group kickoff')
    await l('.typingMember').nth(2).waitFor({ timeout: 15000 })
    await until(
      () => fs.existsSync(w.env.OPENCODE_DB + '.turns') && log().length === 3,
      'three live members',
      12000,
    )
    const release = (name) => fs.writeFileSync(w.env.OPENCODE_DB + '.go-' + name, 'go')
    release('Fizz')
    await l('.answerText').getByText('Fizz opened').waitFor()
    assert.equal(await l('.typingMember').count(), 2)
    release('Lens')
    await until(
      () => fs.existsSync(w.env.OPENCODE_DB + '.interrupt-Lens'),
      'Lens interrupted its own turn through the chat tool',
      8000,
    )
    await until(async () => (await l('.typingMember').count()) === 1, 'only Rivet still typing')
    release('Rivet')
    const root = await finish('Rivet opened')
    assert.deepEqual(
      root.answers.map((a) => a.state),
      ['done', 'quiet', 'done'],
    )
    assert.equal(new Set(ids(root)).size, 3)
    assert.deepEqual(await l('.asked .replyWho b').allTextContents(), ['Fizz', 'Rivet'])
    assert.ok(root.answers[2].at < root.answers[0].at)
    const initial = Object.fromEntries(log().map((x) => [x.name, x]))
    for (const turn of log()) {
      assert.equal(turn.n, 1)
      assert.match(turn.input, /^\[Team [0-9a-f]{8}\] Group kickoff$/)
      assert.doesNotMatch(turn.input, /document marker|Write in English/)
      assert.match(turn.profile, /\[\[PASS\]\]/)
      assert.equal(turn.cwd, path.join(w.base, 'alpha'))
    }
    await send('@Lens look again')
    const one = await finish('Lens checked')
    assert.deepEqual(ids(one), [root.answers[1].session])
    assert.equal(log().length, 4)
    assert.equal(await l('.askEnd .whom').first().innerText(), 'Everyone')
    assert.equal(log()[3].pid, initial.Lens.pid)
    assert.doesNotMatch(log()[3].input, /\[\[PASS\]\]/)
    assert.equal(log()[3].input, '@Lens look again')
    await send('Group follow-up')
    const next = await finish('Lens returned')
    assert.deepEqual(ids(next), ids(root))
    const turns = log()
    assert.equal(turns.length, 7)
    for (const turn of turns.slice(4)) {
      assert.equal(turn.pid, initial[turn.name].pid)
      assert.equal(turn.cwd, initial[turn.name].cwd)
      assert.doesNotMatch(turn.input, /document marker|Group kickoff/)
      assert.match(turn.input, /\[Team [0-9a-f]{8}\] Group follow-up$/)
      assert.doesNotMatch(turn.input, /Lens checked|look again|\[\[PASS\]\]|not_related_to_me/)
      for (const name of ['Rivet', 'Fizz'])
        assert.equal(turn.input.includes(name + ' opened'), name !== turn.name)
    }
    const sessions = await w.ask({ op: 'terminalList' })
    assert.equal(sessions.length, 3)
    assert.ok(sessions.every((s) => ids(root).includes(s.id) && !s.run && !s.ended))
    assert.equal(new Set(turns.map((x) => x.pid)).size, 3)
    await l('.newQuestion').click()
    const released = () =>
      until(async () => !(await w.ask({ op: 'terminalList' })).length, 'chat terminals closed', 10000)
    await released()
    await send('@Rivet new topic')
    const fresh = await finish('Rivet fresh')
    assert.ok(!ids(root).includes(ids(fresh)[0]))
    assert.notEqual(log()[7].pid, initial.Rivet.pid)
    assert.notEqual(log()[7].sessionId, initial.Rivet.sessionId)
    assert.doesNotMatch(log()[7].input, / opened| returned|Group kickoff/)
    await w.ask({ op: 'teamForget', id, key: root.id })
    const { questions } = await w.ask({ op: 'teamRead', id, history: true })
    assert.deepEqual(
      questions.map((q) => q.id),
      [fresh.id],
    )
    // The client leaves this request running until a second message steers it.
    await send('@Rivet Pause now')
    await until(() => log().length === 9, 'busy Rivet', 10000)
    await l('.typingMember').getByText('Rivet is typing').waitFor()
    await send('@Rivet Steer this turn')
    const steered = await finish('Rivet turn 3')
    assert.deepEqual(ids(steered), ids(fresh))
    assert.equal(log().length, 10)
    assert.equal(log()[9].pid, log()[8].pid)
    assert.equal(log()[9].input, '@Rivet Steer this turn')
    assert.equal(await l('.messageProblem, .typingMember').count(), 0)
    await l('#agentTab-running').click()
    await released()
    await l('#agentTab-team').click()
    await l('.asked').getByText('Rivet fresh', { exact: true }).waitFor()
    assert.equal(await l('.asked .chatSession').count(), 0)
    await send('Continue after returning')
    const resumed = await finish('Rivet turn 4')
    assert.equal(log().length, 11)
    assert.equal(log()[10].sessionId, log()[7].sessionId)
    assert.notEqual(log()[10].pid, log()[7].pid)
    assert.notDeepEqual(ids(resumed), ids(fresh))
    await l('.asked .chatSession').first().click()
    await l('.chatSessionPanel .terminalBox[data-ready=true]').waitFor()
    await l('.detailsClose').click()
    await send('Pause now')
    await until(() => log().length === 12, 'pending turn to interrupt', 10000)
    assert.equal(await l('.askEnd .stopReply').count(), 0)
    assert.ok(await l('.ask [type=submit]').isVisible())
    await l('.roundTop .stopReply').click()
    await l('.messageProblem').waitFor()
    assert.equal((await w.ask({ op: 'terminalList' }))[0].id, ids(resumed)[0])
    await l('.teamMain .seg button').first().click()
    await released()
    assert.deepEqual(errors, [])
  },
)

test('Skills and MCP save each assignment to just the chosen team member', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const w = await home(t, { claude: "console.log('[]')" })
  const id = w.init('alpha')
  w.put(
    'alpha/.agents/skills/release-check/SKILL.md',
    '---\nname: release-check\ndescription: Use this when reviewing a release.\n---\nRead the release notes.\n',
  )
  w.start()
  const [project] = (await w.ask({ op: 'list' })).agents
  const route = project.freehand.routes.find((r) => r.name === 'repo-links')
  await w.ask({
    op: 'route',
    id,
    version: project.version,
    key: route.key,
    enabled: true,
  })
  const { l, page, errors } = await openProject(browser, w)
  const read = async () => (await w.ask({ op: 'teamRead', id })).members
  const picker = l('.memberPicker')
  async function details(tab, title) {
    await l('#agentTab-' + tab).click()
    await l('.shelfName').getByText(title, { exact: true }).click()
    await picker.getByRole('button', { name: 'Add to team member' }).click()
  }

  await details('skills', 'release-check')
  await picker.getByRole('button', { name: 'Add member' }).click()
  await l('.first .set').first().click()
  await l('.person .open').first().click()
  await part(page, /^Skills/)
  await page.getByRole('switch', { name: 'Skills · From the project' }).click()
  await page.getByRole('switch', { name: 'Skills · From the project', checked: false }).waitFor()
  await page.getByText('Only what is listed above').waitFor()
  const before = await read()
  const [builder, reviewer, tester] = before
  assert.equal(builder.skills.project, false)

  await details('skills', 'release-check')
  await picker.getByRole('button', { name: 'Add to Rivet' }).click()
  await picker.getByText('Added', { exact: true }).waitFor()
  await details('mcp', 'Broken links')
  await picker.getByRole('button', { name: 'Add to Lens' }).click()
  await picker.getByText('Added', { exact: true }).waitFor()
  assert.deepEqual(await read(), [
    {
      ...builder,
      skills: {
        ...builder.skills,
        own: [...builder.skills.own, 'release-check'],
      },
    },
    {
      ...reviewer,
      servers: {
        ...reviewer.servers,
        own: [...reviewer.servers.own, 'repo-links'],
      },
    },
    tester,
  ])
  await l('#agentTab-team').click()
  await l('.person .open').first().click()
  await l('.kitRow').getByText('release-check', { exact: true }).waitFor()
  await l('.person .open').nth(1).click()
  await part(page, /^MCP servers/)
  await l('.kitRow').getByText('repo-links', { exact: true }).waitFor()
  assert.equal(await l('.kitRow').getByText('release-check', { exact: true }).count(), 0)
  assert.deepEqual(errors, [])
})

test('Discover offers the installed skill and enabled server and keeps disabled servers off', async (t) => {
  const { l, page } = await open(t)
  await l('.first .set').first().click()
  await l('#agentTab-skills').click()
  await page.getByRole('button', { name: 'Discover', exact: true }).click()
  await l('.shelfCardHead').filter({ hasText: 'react-patterns' }).click()
  const picker = l('.memberPicker')
  await l('.installBar .primary').waitFor()
  assert.equal(await picker.count(), 0)
  assert.ok(await l('.installBar .primary').isDisabled())
  await l('.installFor .pick').click()
  await l('.pickMenu')
    .getByRole('menuitemradio', { name: /Project ·/ })
    .click()
  await l('.installBar .target').waitFor()
  await l('.installBar .primary').click()
  await picker.locator('button').first().click()
  await picker.getByRole('button', { name: 'Add to Fizz' }).click()
  await picker.getByText('Added', { exact: true }).waitFor()
  await l('.shelfCardHead').filter({ hasText: 'browser-testing' }).click()
  await picker.locator('button').first().click()
  assert.equal(await picker.locator('.isThere').count(), 0)
  await l('#agentTab-mcp').click()
  const off = l('.shelfTable tr').filter({
    has: page.getByText('docs', { exact: true }),
  })
  // Its client has it, until this project goes without it.
  await off.locator('.switch').click()
  await off.locator('[aria-checked=false]').waitFor()
  await off.locator('.shelfName').click()
  await l('.installFor .pick').waitFor()
  assert.ok(await l('.inspector .primary').isDisabled())
  assert.equal(await picker.count(), 0)
  assert.equal(await off.locator('.switch').getAttribute('aria-checked'), 'false')
  await page.getByRole('button', { name: 'Discover', exact: true }).click()
  await l('.shelfCardHead').filter({ hasText: 'Context7' }).click()
  await picker.locator('button').first().click()
  await picker.getByRole('button', { name: 'Add to Fizz' }).click()
  await picker.locator('.row').filter({ hasText: 'Fizz' }).getByText('Added').waitFor()
  await l('#agentTab-team').click()
  await l('.person .open').nth(2).click()
  for (const name of [/^Skills/, /^MCP servers/]) await part(page, name)
  for (const name of ['react-patterns', 'context7'])
    await l('.kitRow').getByText(name, { exact: true }).waitFor()
})

test('Install asks who gets a new skill, disabled MCP, preset or custom server before making changes', async (t) => {
  const { l, page } = await open(t)
  await l('.first .set').first().click()
  const discover = () => page.getByRole('button', { name: 'Discover', exact: true }).click()
  const menu = l('.installMenu')
  async function onlyFizz() {
    await menu.getByText('Only Fizz').waitFor()
    assert.equal(await l('.inspector').count(), 0)
    assert.equal(await menu.locator('.avatar .agentSprite').count(), 1)
    await menu.locator('.member').nth(2).waitFor()
    assert.equal(await menu.locator('.member').count(), 3)
    await menu.getByText('Only Fizz').click()
    await menu.getByText('Installed for Fizz only').waitFor()
    await menu.waitFor({ state: 'detached' })
    assert.equal(await l('.inspector').count(), 0)
  }
  await l('#agentTab-skills').click()
  await discover()
  const skill = l('.shelfCard').filter({ hasText: 'react-patterns' }).locator('.shelfFoot button')
  await skill.click()
  await onlyFizz()
  assert.ok(await skill.isEnabled())
  await skill.click()
  assert.ok(await menu.getByRole('menuitem', { name: /Only Fizz/ }).isDisabled())
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'detached' })
  await page.getByRole('button', { name: /^Installed\b/ }).click()
  assert.equal(await l('.shelfName').getByText('react-patterns').count(), 0)
  await l('#agentTab-mcp').click()
  const modal = l('.wideDialog')
  /** Fills in the form for a server and says who gets it. */
  const add = async (name, whom) => {
    await page.getByRole('button', { name: 'Add MCP', exact: true }).click()
    await modal.locator('[name=name]').fill(name)
    await modal.locator('[name=command]').fill('node')
    assert.ok(await modal.locator('button[type=submit]').isDisabled())
    await modal.locator('.installFor .pick').click()
    await l('.pickMenu').getByRole('menuitemradio', { name: whom }).click()
    await modal.locator('button[type=submit]').click()
    await modal.waitFor({ state: 'detached' })
  }
  // One that was added for the project is off until somebody turns it on.
  await add('team-docs', /Project ·/)
  await page.getByRole('button', { name: /^Installed\b/ }).click()
  const off = l('.shelfTable tr')
    .filter({ has: page.getByText('team-docs', { exact: true }) })
    .locator('.switch')
  await off.click()
  await onlyFizz()
  assert.equal(await off.getAttribute('aria-checked'), 'false')
  await discover()
  const preset = page.getByRole('button', {
    name: 'Add DeepWiki',
    exact: true,
  })
  await preset.click()
  await onlyFizz()
  assert.ok(await preset.isEnabled())
  await add('custom-tools', /Only Fizz/)
  await page.getByText('custom-tools · Installed for Fizz only').waitFor()
  await page.getByRole('button', { name: /^Installed\b/ }).click()
  await off.waitFor()
  assert.equal(await off.getAttribute('aria-checked'), 'false')
  assert.equal(
    await l('.shelfName')
      .filter({ hasText: /custom-tools|DeepWiki/ })
      .count(),
    0,
  )
  await l('#agentTab-team').click()
  await l('.person .open').nth(2).click()
  for (const name of [/^Skills/, /^MCP servers/]) await part(page, name)
  const names = ['react-patterns', 'team-docs', 'deepwiki', 'custom-tools']
  const row = (name) => l('.kitRow').filter({ has: page.getByText(name, { exact: true }) })
  for (const name of names)
    await row(name)
      .getByText(/Member only/)
      .waitFor()
  // Its files go away for good, so that is asked first.
  const ask = page.getByRole('dialog', { name: 'Remove team-docs?' })
  for (const answer of ['Cancel', 'Remove']) {
    await row('team-docs').hover()
    await row('team-docs').locator('.iconBtn').click()
    await ask.getByRole('button', { name: answer, exact: true }).click()
    await ask.waitFor({ state: 'detached' })
    assert.equal(await row('team-docs').count(), answer === 'Cancel' ? 1 : 0)
  }
  assert.equal(await l('.memberState').getByText('Undo').count(), 0)
  await l('.person .open').first().click()
  for (const name of names) assert.equal(await row(name).count(), 0)
})

test('the real project stays unchanged when installing a skill and builtin from Discover for one member', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const w = await home(t, { claude: "console.log('[]')" })
  await registry(t, w)
  const id = w.init('alpha')
  w.start()
  const { l, page, errors } = await openProject(browser, w)
  await l('#agentTab-team').click()
  await l('.first .set').first().click()
  await l('.person .open').nth(2).waitFor()
  const read = async () => (await w.ask({ op: 'teamRead', id })).members
  const before = await read()
  const discover = () => page.getByRole('button', { name: 'Discover', exact: true }).click()
  await l('#agentTab-skills').click()
  await discover()
  await l('.shelfCard').filter({ hasText: 'private-review' }).locator('.shelfFoot button').click()
  await l('.installMenu').getByText('Only Lens').click()
  await l('.installMenu').getByText('Installed for Lens only').waitFor()
  assert.equal(await l('.inspector').count(), 0)
  await l('#agentTab-mcp').click()
  await discover()
  await l('.shelfSearch input').fill('Broken links')
  await page.getByRole('button', { name: 'Turn on Broken links', exact: true }).click()
  await l('.installMenu').getByText('Only Lens').click()
  await l('.installMenu').getByText('Installed for Lens only').waitFor()
  const [first, lens, third] = await read()
  assert.deepEqual([first, third], [before[0], before[2]])
  assert.ok(lens.skills.packages['private-review'])
  assert.ok(lens.servers.keys['repo-links'])
  const [project] = (await w.ask({ op: 'list' })).agents
  assert.equal(project.freehand.routes.find((r) => r.name === 'repo-links').enabled, false)
  assert.ok(!project.kit.skills.some((s) => s.name === 'private-review'))
  await l('#agentTab-team').click()
  await l('.person .open').nth(1).click()
  await part(page, /^MCP servers/)
  const server = l('.kitRow').filter({ hasText: 'repo-links' })
  await server.locator('.toolsOf').click()
  await server.getByText('broken_links', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
})

test('the overview offers the same private choice and MCP still supports project-wide activation', async (t) => {
  const { l, page } = await open(t)
  await l('.first .set').first().click()
  await page.setViewportSize({ width: 1840, height: 1600 })
  await l('#agentTab-home').click()
  await page.getByRole('button', { name: 'Map', exact: true }).first().click()
  await l('[data-tip="Choose servers"]').click()
  await l('.whAdd input[type=search]').fill('DeepWiki')
  await l('.whAdd .nodeLine').filter({ hasText: 'DeepWiki' }).locator('.whQuick').click()
  const form = l('.whAdd .enableServer')
  assert.ok(await form.locator('.primary').isDisabled())
  await form.locator('.installFor .pick').click()
  await l('.pickMenu').getByText('Only Lens').click()
  await form.locator('.primary').click()
  await form.getByText('Installed for Lens only').waitFor()
  await l('#agentTab-mcp').click()
  await page.getByRole('button', { name: 'Discover', exact: true }).click()
  await page.getByRole('button', { name: 'Add DeepWiki', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Turn on File outline', exact: true }).click()
  await l('.installMenu')
    .getByText(/Project ·/)
    .click()
  await page.getByRole('button', { name: 'Turn off File outline', exact: true }).waitFor()
})

test('a team member moves in Sessions without hover and stops on reduced motion or idle', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const w = await home(t, { claude: busy })
  for (const key of Object.keys(w.env)) {
    if (/^FLEDGENT_(SESSION_|MCP_|TERMINAL)/.test(key)) delete w.env[key]
  }
  const id = w.init('alpha')
  w.start()
  const [project] = (await w.ask({ op: 'list' })).agents
  await w.ask({
    op: 'install',
    id,
    version: project.version,
    client: 'claude',
  })
  const { l, page, errors } = await openProject(browser, w)
  await l('#agentTab-team').click()
  await l('.first .set').first().click()
  await l('.person .open').first().waitFor()
  const [member] = (await w.ask({ op: 'teamRead', id })).members
  await w.ask({
    op: 'terminalStart',
    agent: id,
    client: 'claude',
    member: member.id,
  })
  await l('.sideItem').filter({ hasText: 'Sessions' }).first().click()
  await page.mouse.move(0, 0)
  const selector = '.slWho[data-mood="working"] .member'
  const working = l(selector)
  const idle = l('.slWho[data-mood="idle"] .member')
  await working.waitFor()
  const animations = (avatar) => avatar.evaluate((el) => el.getAnimations().length)
  assert.ok(await animations(working))
  const before = await working.evaluate((el) => getComputedStyle(el).transform)
  await page.waitForFunction(
    ({ selector, before }) => {
      const avatar = document.querySelector(selector)
      return avatar && getComputedStyle(avatar).transform !== before
    },
    { selector, before },
  )
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await animations(working), 0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  assert.ok(await animations(working))
  const dir = path.join(w.env.CLAUDE_CONFIG_DIR, 'sessions')
  const file = path.join(
    dir,
    fs.readdirSync(dir).find((name) => name.endsWith('.json')),
  )
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file)), status: 'idle' }))
  await idle.waitFor()
  assert.equal(await animations(idle), 0)
  assert.deepEqual(errors, [])
})

test('a session of a member stays with it after its terminal is closed', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const w = await home(t, { claude: busy })
  for (const key of Object.keys(w.env)) {
    if (/^FLEDGENT_(SESSION_|MCP_|TERMINAL)/.test(key)) delete w.env[key]
  }
  const id = w.init('alpha'),
    root = path.join(w.base, 'alpha')
  w.talk('aaaaaaaa-0000-4000-8000-000000000001', root, ['something of the user'])
  w.start()
  const [project] = (await w.ask({ op: 'list' })).agents
  await w.ask({
    op: 'install',
    id,
    version: project.version,
    client: 'claude',
  })
  const { l, page, errors } = await openProject(browser, w)
  await l('#agentTab-team').click()
  await l('.first .set').first().click()
  await l('.person .open').first().waitFor()
  const [member] = (await w.ask({ op: 'teamRead', id })).members
  const theirs = () =>
    w.ask({
      op: 'storageSessions',
      agent: id,
      member: member.id,
      own: true,
      count: 50,
    })
  const team = () => w.ask({ op: 'storageTeam', agent: id, each: 8 })
  assert.equal((await theirs()).total, 0)
  assert.deepEqual(await team(), {})
  assert.equal(await l('.lately').count(), 0)
  await w.ask({
    op: 'terminalStart',
    agent: id,
    client: 'claude',
    member: member.id,
  })
  const dir = path.join(w.env.CLAUDE_CONFIG_DIR, 'sessions')
  const file = await until(
    () => fs.existsSync(dir) && fs.readdirSync(dir).find((name) => name.endsWith('.json')),
    'the session',
  )
  const about = JSON.parse(fs.readFileSync(path.join(dir, file)))
  w.talk(about.sessionId, root, ['the invoice'])
  const card = l('.person').first(),
    line = card.locator('.lately button')
  await line.getByText('About the invoice').waitFor({ timeout: 20000 })
  assert.equal(await card.getAttribute('data-s'), 'working')
  fs.writeFileSync(path.join(dir, file), JSON.stringify({ ...about, status: 'idle' }))
  await card.getByText('Free', { exact: true }).waitFor({ timeout: 20000 })
  await line.getByLabel('Ready').waitFor()
  // Now it is only on the disk. The session of the user is not one of the member.
  const [terminal] = await w.ask({ op: 'terminalList' })
  assert.deepEqual(await team(), {}, 'the app has it in its own list')
  await w.ask({ op: 'terminalClose', id: terminal.id })
  const { total, list } = await theirs()
  assert.equal(total, 1)
  assert.deepEqual([list[0].key, list[0].member], [about.sessionId, member.id])
  assert.deepEqual((await team())[member.id].list[0].key, about.sessionId)
  assert.equal((await w.ask({ op: 'storageSessions', agent: id, count: 50 })).total, 2)
  await line.getByLabel('Ready').waitFor({ state: 'detached', timeout: 20000 })
  assert.deepEqual(await line.locator('.cut').allInnerTexts(), ['About the invoice'])
  await card.locator('.open').click()
  await page.locator('.memberWork .memberLine').getByText('About the invoice').click()
  await l('.tmPage').getByText('Done with the invoice').waitFor()
  assert.deepEqual(errors, [])
})

test(
  'a member with 300 sessions shows a few and leads to all of them',
  { timeout: 90000 },
  async (t) => {
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const w = await home(t, { claude: busy, codex: 'process.exit(1)' })
    const id = w.init('alpha'),
      root = path.join(w.base, 'alpha')
    const key = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`
    // Every second one is the same nightly request.
    for (let n = 0; n < 300; n++)
      w.talk(key(n), root, [n % 2 ? 'the nightly check' : 'invoice ' + n], n / 4)
    for (let n = 300; n < 340; n++) w.talk(key(n), root, ['my own work ' + n], n / 400)
    w.start()
    const { l, page, errors } = await openProject(browser, w)
    await l('#agentTab-team').click()
    await l('.first .set').first().click()
    await l('.person .open').first().waitFor()
    const [member] = (await w.ask({ op: 'teamRead', id })).members
    const db = new DatabaseSync(path.join(w.env.FLEDGENT_HOME, 'agents.db'))
    const bind = db.prepare(
      'INSERT INTO member_sessions(agent,client,session,member,name) VALUES(?,?,?,?,?)',
    )
    db.exec('PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE')
    for (let n = 0; n < 300; n++) bind.run(id, 'claude', key(n), member.id, member.name)
    db.exec('COMMIT')
    db.close()
    // Only a few of them travel, with the number of all.
    const team = await w.ask({ op: 'storageTeam', agent: id, each: 8 })
    assert.deepEqual(Object.keys(team), [member.id])
    assert.deepEqual([team[member.id].total, team[member.id].list.length], [300, 8])
    await l('#agentTab-skills').click()
    await l('#agentTab-team').click()
    const card = l('.person').first()
    await card.getByText('All 300 sessions').waitFor()
    assert.deepEqual(await card.locator('.lately .cut').allInnerTexts(), [
      'About invoice 0',
      'About the nightly check',
      'All 300 sessions',
    ])
    await card.locator('.open').click()
    const lines = l('.memberWork .memberLine')
    assert.equal(await lines.count(), 6)
    await lines.last().click()
    // The page of the sessions has only those of the member, and draws only what can be seen.
    const list = l('.tmList')
    await list.locator('.filtered').getByText(member.name).waitFor()
    await list.locator('.slRow[aria-current]').getByText('About invoice 0').waitFor()
    assert.ok((await list.locator('.slRow').count()) < 90)
    assert.equal(await list.getByText('my own work').count(), 0)
    const field = list.locator('input').first()
    await field.fill('invoice 298')
    await list.locator('.slRow').getByText('About invoice 298').click()
    await l('.tmPage').getByText('Done with invoice 298').waitFor()
    await field.fill('my own work')
    await list.locator('.slRow').getByText('About invoice 298').waitFor({ state: 'detached' })
    await list.locator('[role=status]').getByText('300').waitFor()
    assert.equal(await list.locator('.slRow, .tmRow').count(), 0)
    await field.fill('')
    await list.getByRole('button', { name: 'Remove filter' }).click()
    await list.getByText('About my own work 300').waitFor()
    assert.equal(await list.locator('.filtered').count(), 0)
    // The same button narrows it to the sessions without a member, to a client and to a time.
    const menu = l('.filterMenu')
    // Only the part that can be seen is drawn, so it goes through the whole list.
    const sum = () =>
      list.locator('.tmScroll').evaluate(async (box) => {
        const days = new Map()
        for (let y = 0; ; y += box.clientHeight / 2) {
          box.scrollTo(0, y)
          await new Promise((r) => setTimeout(r, 60))
          for (const x of box.querySelectorAll('.slGroup')) {
            const count = x.querySelector('em')?.textContent.replace(/\D/g, '')
            if (count)
              days.set(
                x.querySelector('b').textContent + x.querySelector('time')?.textContent,
                Number(count),
              )
          }
          if (y + box.clientHeight >= box.scrollHeight) break
        }
        box.scrollTo(0, 0)
        return [...days.values()].reduce((a, b) => a + b, 0)
      })
    await list.getByRole('button', { name: 'Filter sessions' }).click()
    await menu.getByRole('button', { name: 'Main', exact: true }).click()
    await until(async () => (await sum()) === 40, 'the 40 sessions of the user')
    await menu.getByRole('button', { name: 'Codex' }).click()
    await list.getByText('No session fits these filters.').waitFor()
    await list.getByRole('button', { name: 'Clear filters' }).click()
    await list.getByText('About my own work 300').waitFor()
    assert.equal(await list.locator('.filtered').count(), 0)
    // The search in the conversations follows the same filter.
    const said = async (which) => {
      const { list } = await w.ask({
        op: 'terminalSearch',
        text: 'Done with',
        agent: id,
        from: 0,
        ...which,
      })
      return list.map((x) => x.member ?? 'main')
    }
    assert.deepEqual([...new Set(await said({ member: 'main' }))], ['main'])
    assert.deepEqual([...new Set(await said({ member: member.id }))], [member.id])
    assert.deepEqual(await said({ client: 'codex' }), [])
    assert.deepEqual(await said({ after: Date.now() + 60000 }), [])
    assert.ok((await said({ before: Date.now() - 30 * 86400000 })).length > 0)
    const { total } = await w.ask({
      ...{ op: 'storageSessions', agent: id, own: true, count: 1 },
      after: new Date().setHours(0, 0, 0, 0) - 6 * 86400000,
    })
    await list.getByRole('button', { name: 'Filter sessions' }).click()
    await menu.getByRole('button', { name: 'Last 7 days' }).click()
    await until(async () => (await sum()) === total, total + ' sessions of a week')
    await page.keyboard.press('Escape')
    // What the user starts meanwhile is never missing in the list.
    await l('#agentTab-team').click()
    await card.getByText('All 300 sessions').click()
    await list.locator('.filtered').waitFor()
    await list.getByRole('button', { name: 'New session' }).click()
    await page.keyboard.type('something of my own')
    await page.keyboard.press('Control+Enter')
    await list.locator('.filtered').waitFor({ state: 'detached' })
    assert.equal(await list.locator('[aria-current]').count(), 1)
    // In a small window the list opens by itself, because it is what was asked for.
    await page.setViewportSize({ width: 760, height: 860 })
    await l('#agentTab-team').click()
    await card.getByText('All 300 sessions').click()
    await l('.filtered').getByText(member.name).waitFor()
    assert.deepEqual(errors, [])
  },
)

test('the panel keeps a text that could not be saved and says when a change counts', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const w = await home(t, { claude: busy })
  for (const key of Object.keys(w.env)) {
    if (/^FLEDGENT_(SESSION_|MCP_|TERMINAL)/.test(key)) delete w.env[key]
  }
  const id = w.init('alpha')
  w.start()
  const [project] = (await w.ask({ op: 'list' })).agents
  await w.ask({
    op: 'install',
    id,
    version: project.version,
    client: 'claude',
  })
  const { l, page, errors } = await openProject(browser, w)
  await l('#agentTab-team').click()
  await l('.first .set').first().click()
  await l('.person .open').first().click()
  await l('.memberSide').waitFor()
  const read = () => w.ask({ op: 'teamRead', id })
  // Another window changes the same team in the meantime.
  const { members, revision } = await read()
  const others = members.map((m, i) => (i ? { ...m, title: 'From another window' } : m))
  await w.ask({ op: 'teamSave', id, members: others, revision })
  const role = l('.memberRole textarea'),
    state = l('.memberState')
  await role.fill('Release manager')
  await page.keyboard.press('Enter')
  await state.getByText('Could not save this change. Try again.').waitFor()
  assert.equal(await role.inputValue(), 'Release manager')
  await role.press('Enter')
  await state.getByText('Saved', { exact: true }).waitFor()
  assert.deepEqual(
    (await read()).members.map((m) => m.title),
    ['Release manager', 'From another window', 'From another window'],
  )
  // A session that runs has read its instructions already. Its tab looks for new ones at once.
  await w.ask({
    op: 'terminalStart',
    agent: id,
    client: 'claude',
    member: members[0].id,
  })
  await l('#agentTab-agentTerminals').click()
  await l('.slWho[data-mood="working"]').waitFor()
  await l('#agentTab-team').click()
  await l('.person .open').first().click()
  await l('.memberPrompt [role=textbox]').fill('Get the release out.')
  await page.keyboard.press('Control+Enter')
  await state.getByText('Saved for new sessions').waitFor()
  await role.fill('Release lead')
  await page.keyboard.press('Enter')
  await state.getByText('Saved', { exact: true }).waitFor()
  await l('.memberWork [data-s=working]').click()
  await l('.tmPage').waitFor()
  assert.deepEqual(errors, [])
})

test('a failed skill check keeps the chosen recipient and waits for explicit review', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const w = await home(t, { claude: "console.log('[]')" })
  const pages = await registry(t, w)
  pages['/skills/v1/skills/audit/' + from.id] = {
    audits: [{ provider: 'Scanner', status: 'fail', summary: 'Needs review' }],
  }
  const id = w.init('alpha')
  w.start()
  const { l, page, errors } = await openProject(browser, w)
  await l('#agentTab-team').click()
  await l('.first .set').first().click()
  await l('.person .open').nth(2).waitFor()
  await l('#agentTab-skills').click()
  await page.getByRole('button', { name: 'Discover', exact: true }).click()
  await l('.shelfCard').filter({ hasText: 'private-review' }).locator('.shelfFoot button').click()
  await l('.installMenu').getByText('Only Lens').click()
  await l('.riskBox input').waitFor()
  assert.equal(await l('.installFor .pick').innerText(), 'Only Lens')
  assert.ok(await l('.installBar .primary').isDisabled())
  const read = async () => (await w.ask({ op: 'teamRead', id })).members
  assert.ok((await read()).every((m) => !m.skills.packages))
  await l('.riskBox input').check()
  await l('.installBar .primary').click()
  await l('.installFor [role=status]').filter({ hasText: 'Installed for Lens only' }).waitFor()
  assert.ok((await read())[1].skills.packages['private-review'])
  assert.deepEqual(errors, [])
})

test('the compact skill menu fits a narrow window and the project icon installs directly', async (t) => {
  const { l, page } = await open(t)
  await l('.first .set').first().click()
  await l('#agentTab-skills').click()
  await page.getByRole('button', { name: 'Discover', exact: true }).click()
  await page.setViewportSize({ width: 400, height: 740 })
  const card = l('.shelfCard').filter({ hasText: 'react-patterns' })
  await card.locator('.shelfFoot button').click()
  const menu = l('.installMenu')
  await menu.locator('.member').first().waitFor()
  const box = await menu.boundingBox()
  assert.ok(box.x >= 0 && box.x + box.width <= 400 && box.y >= 0 && box.y + box.height <= 740)
  await menu
    .getByRole('menuitem', { name: /Project ·/ })
    .locator('.avatar')
    .click()
  await card.locator('.isThere').waitFor()
  assert.equal(await l('.inspector').count(), 0)
  assert.equal(await menu.count(), 0)
})

test(
  'one notification opens the team chat across approvals and terminal cleanup',
  { timeout: 70000 },
  async (t) => {
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const w = await home(t, { claude: chatClient })
    const id = w.init('alpha', 'claude')
    w.start()
    const { l, page, errors } = await openProject(browser, w)
    await l('#agentTab-team').click()
    await l('.first .set').first().click()
    const send = async (text) => {
      await l('.ask textarea').fill(text)
      await l('.ask button[type=submit]:enabled').click()
    }
    await send('@Rivet Another conversation')
    await l('.asked[data-s=done]').waitFor({ timeout: 16000 })
    await l('.newQuestion').click()
    await send('Stream the preview')
    const get = async () => (await w.ask({ op: 'teamRead', id, history: true })).questions[0]
    const group = await until(
      async () => {
        const q = await get()
        return q.answers.length === 3 && q.answers.every((a) => a.session) && q
      },
      'all group sessions',
      18000,
    )
    const advance = (a) => w.ask({ op: 'terminalWrite', id: a.session, text: 'y' })
    await l('.askRow').filter({ hasText: 'Another conversation' }).click()
    await l('.thread')
      .getByText(/Another conversation/)
      .waitFor()
    await Promise.all(group.answers.map(advance))
    await until(async () => (await get()).answers.every((a) => a.partial), 'first progress', 10000)
    await Promise.all(group.answers.map(advance))
    await l('.toast').getByText('Team chat needs your answer').waitFor({ timeout: 18000 })
    await l('.noticeButton').click()
    const rows = l('.noticeRows button')
    assert.equal(await rows.filter({ hasText: /Open (session|chat)/ }).count(), 1)
    await rows.filter({ hasText: 'Open chat' }).click()
    await l('.thread').getByText('Stream the preview').waitFor()
    assert.equal(await l('.chatSessionPanel').count(), 0)
    await l('#agentTab-home').click()
    await Promise.all(group.answers.map(advance))
    await until(
      async () => !(await w.ask({ op: 'terminalList' })).length,
      'chat terminals released',
      10000,
    )
    const done = l('.toast').getByText('Team chat has new replies')
    await done.waitFor({ timeout: 18000 })
    await done.evaluate((el) =>
      Promise.all(
        el
          .closest('.toast')
          .getAnimations()
          .map((a) => a.finished),
      ),
    )
    const box = await done.boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await l('.thread').getByText('Stream the preview').waitFor()
    await l('.asked[data-s=done]').nth(2).waitFor()
    assert.deepEqual(errors, [])
  },
)
