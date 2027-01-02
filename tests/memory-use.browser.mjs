// The map of what sessions use, in the real app with a home of its own. It needs a build and Playwright.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import { home, until } from './home.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

const note = (name) =>
  `---\nname: ${name}\ndescription: "About ${name}"\nmetadata:\n  type: project\n---\n\nText of ${name}.\n`

test('the map shows use, replays it, and links what belongs together', { timeout: 90000 }, async (t) => {
  const w = await home(t, { claude: 'process.exit(0)' })
  w.init('atlas-demo')
  const root = path.join(w.base, 'atlas-demo'),
    folder = 'claude/projects/' + root.replace(/[^a-zA-Z0-9]/g, '-')
  const file = (name) => path.join(w.base, folder, 'memory', name + '.md')
  for (const name of ['prices', 'tax', 'colors', 'unused'])
    w.put(`${folder}/memory/${name}.md`, note(name))
  for (const [n, names] of [
    ['prices', 'tax'],
    ['prices', 'tax'],
    ['prices', 'tax', 'colors'],
    ['prices'],
  ].entries()) {
    const key = `aaaaaaaa-0000-4000-8000-00000000000${n}`
    const row = {
      ...{ type: 'assistant', sessionId: key, cwd: root },
      timestamp: new Date(Date.now() - (9 - n) * 86_400_000).toISOString(),
      message: {
        role: 'assistant',
        content: names.map((name) => ({
          ...{ type: 'tool_use', id: n + name, name: 'Read', input: { file_path: file(name) } },
        })),
      },
    }
    w.put(`${folder}/${key}.jsonl`, JSON.stringify(row) + '\n')
  }
  w.start()

  const browser = await chromium.launch()
  const p = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  t.after(async () => {
    await browser.close()
    assert.deepEqual(errors, [])
  })
  p.setDefaultTimeout(10000)
  await p.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (url.host !== 'localhost') return route.abort()
    if (url.pathname === '/rpc') return route.fulfill({ json: await w.reply(req.postDataJSON()) })
    if (req.method() !== 'GET') return route.fulfill({ json: {} })
    const name = url.pathname === '/' ? '/index.html' : url.pathname
    if (!/^\/(parts\/)?[\w.-]+\.(js|css|html)$/.test(name)) return route.abort()
    await route.fulfill({ path: 'dist/ui' + name })
  })
  await p.goto('http://localhost/')
  await p.locator('.projectOpen[aria-label*="atlas-demo"]').click()
  await p.locator('#agentTab-memory').click()

  // The list begins with what is used most, and says how often.
  const rows = p.locator('.memBook .memRow')
  await p.locator('.memTimes').first().waitFor()
  const texts = async () => (await rows.allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim())
  const list = await texts()
  assert.match(list[0], /^prices 4×/i)
  assert.match(list[1], /^tax 3×/i)
  assert.match(list.at(-1), /^unused/i)
  assert.ok(!list.at(-1).includes('×'))

  // The replay takes the place of the field, and can be led with the keys.
  await p.locator('.memReplay').click()
  const time = p.getByRole('slider')
  await time.focus()
  await p.keyboard.press('Home')
  const now = async () => [
    await time.getAttribute('aria-valuenow'),
    await time.getAttribute('aria-valuetext'),
  ]
  assert.equal((await now())[0], '0')
  await p.keyboard.press('End')
  await until(async () => (await now())[1].includes('8 times'), 'the end of the replay')
  await p.keyboard.press('Escape')
  await time.waitFor({ state: 'detached' })
  await p.locator('.memTell').waitFor()

  // An open memory leads to those that are opened with it, and a click links both.
  await rows.first().click()
  const mate = p.locator('.useMates li', { hasText: /tax/i })
  await mate.waitFor()
  await mate.locator('.iconBtn').click()
  await until(() => fs.readFileSync(file('prices'), 'utf8').includes('[[tax]]'), 'the link is written')
  await mate.locator('.iconBtn').waitFor({ state: 'detached' })
  await mate.locator('button').first().click()
  await p.locator('.useFigures', { hasText: /3\s*times opened/ }).waitFor()
})
