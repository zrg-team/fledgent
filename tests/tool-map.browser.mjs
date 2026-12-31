// Optional, like tasks.browser.mjs. Build the app first and provide Playwright with Chromium.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const preview = pathToFileURL(resolve('dist/preview.html')).href

/** The tool map of the first project, opened from one of the two cards. */
async function map(t, { card = 0, ...options } = {}) {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({
    ...{ locale: 'en-US', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' },
    ...options,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  t.after(() => assert.deepEqual(errors, []))
  page.setDefaultTimeout(9000)
  await page.goto(preview, { waitUntil: 'commit' })
  await page.locator('.sideAgents .sideItem').first().click()
  await page.locator('#agentTab-features').click()
  await page.locator('.feature').nth(card).locator('footer button').click()
  await page.locator('.mainNode').waitFor()
  const number = async (what) => Number((await what.textContent()).replace(/\D/g, ''))
  return {
    page,
    row: (name) => page.locator('.nodeRow', { has: page.getByText(name, { exact: true }) }),
    turn: (i) => page.locator('.barSwitch').getByRole('switch').nth(i).click(),
    screen: page.locator('.mainNode .screen'),
    state: page.locator('.mainTop em'),
    panel: page.locator('.inspector'),
    total: () => number(page.locator('.hub > strong')),
    /** Where every node is on the screen. The last line of the servers and skills may come and go. */
    places: () =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-move], .nodeRow[data-port]')].map((el) => {
          const { x, y, width } = el.getBoundingClientRect()
          return [el.dataset.move ?? el.dataset.port, x, y, width].join(' ')
        }),
      ),
  }
}

test('the map follows both switches at once, and nothing on it moves', async (t) => {
  const { page, turn, state, total, places, row } = await map(t)
  // The preview starts with both.
  await state.getByText('Bash, find and call').waitFor()
  const both = await total(),
    before = await places()
  await turn(1)
  await state.getByText('Two tools: find, call').waitFor()
  const demand = await total()
  await turn(0)
  await state.getByText('Off', { exact: true }).waitFor()
  const native = await total()
  await page.locator('.barFacts').getByText('tools in each session').waitFor()
  assert.deepEqual(await places(), before)
  await turn(1)
  await state.getByText('One tool: Bash').waitFor()
  const bash = await total()
  assert.deepEqual(await places(), before)
  assert.ok(both < demand && demand < native && both < bash && bash < native)
  // Bash takes the same tools away with and without the other one.
  assert.equal(native - bash, demand - both)
  const facts = page.locator('.barFacts')
  assert.match(await facts.textContent(), new RegExp(`^${native}\\+? tools become ${bash}\\+?`))
  // What has nothing to do now keeps its place.
  assert.equal(await row('Built-in tools').getAttribute('data-idle'), 'true')
})

test('pointing at something shows how a session of this client uses it', async (t) => {
  const { page, turn, row, screen } = await map(t)
  await row('github').hover()
  await screen.getByText('find {"server":"github"}').waitFor()
  await screen.getByText(/^call \{"server":"github","tool":"search_issues"/).waitFor()
  await turn(0)
  // Not the same point again: a node that comes to a resting pointer does not count as pointed at.
  await row('github').hover({ position: { x: 40, y: 20 } })
  await screen.getByText('mcp__github__search_issues').waitFor()
  await row('Find files and text').hover()
  await screen.getByText("rg -n 'TODO' src").waitFor()
  await turn(1)
  await row('Find files and text').hover({ position: { x: 40, y: 20 } })
  await screen.getByText('its own tool in Claude Code').first().waitFor()
  // A client that reads its skills when it needs them goes on with that.
  await turn(0)
  await page.locator('.barTools select').selectOption('codex')
  await row('Installed skills').getByText('Codex already reads a skill only when it needs it.').waitFor()
})

test('servers and skills are looked after beside the map', async (t) => {
  const { page, panel, row, turn, total } = await map(t)
  await page.locator('.node button.nodeHead', { hasText: 'MCP & Skills' }).click()
  await panel.getByRole('heading', { name: 'MCP & Skills' }).waitFor()
  const line = panel.locator('.supplyList .openRow', { hasText: 'github' })
  await line.getByRole('switch', { name: 'Turn off github' }).click()
  await line.getByText('Off', { exact: true }).waitFor()
  // The map has it no more, and the switch brings it back.
  await row('github').waitFor({ state: 'detached' })
  await line.getByRole('switch', { name: 'Turn on github' }).click()
  await row('github').waitFor()

  // Its details take the place of the list and lead back to it as it was.
  await panel.getByLabel('Find a server or skill').fill('git')
  await line.locator('.rowOpen').click()
  await panel.getByRole('heading', { name: 'github' }).waitFor()
  await panel.getByText('A session looks its tools up when it needs them.').waitFor()
  await panel.getByRole('button', { name: 'MCP & Skills' }).click()
  assert.equal(await panel.getByLabel('Find a server or skill').inputValue(), 'git')
  await panel.getByLabel('Find a server or skill').fill('')

  // Skills that this project does not use only cost something while the client lists them.
  await panel.getByRole('button', { name: /^Installed skills/ }).click()
  assert.equal(await panel.getByRole('button', { name: /^Turn off \d+ skill/ }).count(), 0)
  await turn(0)
  const tools = await total()
  await panel.getByRole('button', { name: /^Turn off \d+ skill/ }).click()
  await panel.getByRole('button', { name: /^Turn off \d+ skill/ }).waitFor({ state: 'detached' })
  await panel.locator('.supplyList').getByText('Off', { exact: true }).first().waitFor()
  // Skills are no tools.
  assert.equal(await total(), tools)

  await panel.getByRole('button', { name: 'Open Skills' }).click()
  assert.equal(await page.locator('#agentTab-skills').getAttribute('aria-selected'), 'true')
})

for (const width of [1100, 820, 520, 400])
  test(`the numbers and both switches are there at ${width} pixels`, async (t) => {
    const { page } = await map(t, { viewport: { width, height: 760 }, locale: 'vi-VN' })
    const open = page.locator('.node button.nodeHead')
    for (const beside of [false, true]) {
      if (beside) await open.click()
      const bad = await page.evaluate(() => {
        const box = (el) => el.getBoundingClientRect()
        const stage = box(document.querySelector('.universe')),
          fact = document.querySelector('.barFacts > span'),
          tools = [...document.querySelectorAll('.barTools > *')].map(box)
        const crossed = tools.some((x, i) =>
          tools
            .slice(i + 1)
            .some((y) => x.right > y.left && y.right > x.left && x.bottom > y.top && y.bottom > x.top),
        )
        return {
          ...(crossed && { crossed }),
          ...(tools.some((x) => x.right > stage.right + 1) && { outside: true }),
          ...(fact.scrollWidth > fact.clientWidth + 1 && { cut: fact.textContent }),
        }
      })
      assert.deepEqual(bad, {}, String(beside))
    }
  })
