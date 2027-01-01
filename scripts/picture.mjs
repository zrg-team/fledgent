// Takes a picture of the app for the notes of a version. It shows the sample projects of the demo, so
// nothing private is ever on it. It needs a build and Playwright. Usage:
//   npm run release:picture -- memory                      the Memory tab of a project
//   npm run release:picture -- running "May existing"      the same, after a click on this text
//   npm run release:picture -- running --as answer         with a name of its own
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { folder } from './notes.mjs'

const demo = 'dist/preview.html'
/** Messages that slide in would cover a part. */
const still = '.toast { display: none !important } * { caret-color: transparent !important }'

/** Playwright is not part of this project, so it can also be the one of the whole computer. */
function playwright() {
  const find = createRequire(import.meta.url)
  const all = () => {
    const { npm_execpath: npm } = process.env
    return npm
      ? execFileSync(process.execPath, [npm, 'root', '--global'], {
          encoding: 'utf8',
        }).trim()
      : '.'
  }
  for (const where of [() => 'playwright', () => path.resolve(all(), 'playwright')])
    try {
      return find(where()).chromium
    } catch {}
  throw Error('This needs Playwright. Get it with: npm install --global playwright')
}
/** Its own browser, or one that is on this computer. */
async function open(chromium) {
  let problem
  for (const channel of [undefined, 'chrome', 'msedge'])
    try {
      return await chromium.launch({ channel })
    } catch (error) {
      problem ??= error
    }
  throw problem
}

async function take() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      as: { type: 'string' },
      version: { type: 'string' },
      project: { type: 'string', default: 'atlas-demo' },
      size: { type: 'string', default: '1280x800' },
    },
  })
  const [tab, ...clicks] = positionals
  const version = values.version ?? readFileSync('CHANGELOG.md', 'utf8').match(/^## (\d+\.\d+\.\d+)/m)[1]
  const [width, height] = values.size.split('x').map(Number)
  if (!existsSync(demo)) throw Error('Build the app first: npm run build')
  const browser = await open(playwright())
  try {
    const page = await browser.newPage({
      viewport: { width, height },
      ...{ locale: 'en-US', colorScheme: 'dark', reducedMotion: 'reduce' },
    })
    page.setDefaultTimeout(10000)
    await page.goto(pathToFileURL(path.resolve(demo)).href)
    await page.addStyleTag({ content: still })
    await page.locator(`.projectOpen[aria-label*="${values.project}"]`).click()
    const tabs = page.locator('[id^="agentTab-"]')
    await tabs.first().waitFor()
    const names = await tabs.evaluateAll((all) => all.map((x) => x.id.slice('agentTab-'.length)))
    if (!names.includes(tab)) throw Error(`Name a tab: ${names.join(', ')}`)
    await page.locator('#agentTab-' + tab).click()
    for (const text of clicks) {
      await page.waitForTimeout(600)
      // A button can have only a label, and no text on it.
      await page.getByLabel(text).or(page.getByText(text)).filter({ visible: true }).first().click()
    }
    // Nothing is pointed at, and maps have come to rest.
    await page.mouse.move(width / 2, 1)
    await page.waitForTimeout(2500)
    const file = `${folder(version)}/${values.as ?? tab}.webp`
    mkdirSync(path.dirname(file), { recursive: true })
    // A fifth of a PNG, and nobody sees a difference. Every picture stays in Git forever.
    const devtools = await page.context().newCDPSession(page)
    const clip = { x: 0, y: 0, width, height, scale: 1.5 }
    const { data } = await devtools.send('Page.captureScreenshot', {
      format: 'webp',
      quality: 88,
      clip,
    })
    writeFileSync(file, data, 'base64')
    console.log(
      `Wrote ${file}. Look at it, then put this below its text in CHANGELOG.md:\n\n![What is on the picture](${file})`,
    )
  } finally {
    await browser.close()
  }
}
await take().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
