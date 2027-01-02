// Only the standalone demo is photographed. Build it in memory so a release needs no desktop build.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { folder } from './notes.mjs'
import { currentVersion, isReleaseVersion } from './version.mjs'

async function open() {
  const { chromium } = await import('playwright-core')
  for (const channel of [process.env.PLAYWRIGHT_CHANNEL, 'chrome', 'msedge'])
    try {
      return await chromium.launch({ channel })
    } catch {}
  throw Error('Install Chrome, Edge or Playwright Chromium to take screenshots.')
}

/** Share a browser and build across the pictures, but give each a fresh sample project. */
export async function pictures(shots) {
  const { buildPreview } = await import('./ui.mjs')
  const html = await buildPreview()
  const browser = await open()
  try {
    return await Promise.allSettled(shots.map((shot) => capture(browser, html, shot)))
  } finally {
    await browser.close()
  }
}

async function capture(
  browser,
  html,
  { tab, clicks = [], project = 'atlas-demo', width = 1280, height = 800, scene },
) {
  const page = await browser.newPage({
    viewport: { width, height },
    locale: 'en-US',
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(8000)
  const url = 'https://demo.invalid/'
  await page.route('**/*', (route) =>
    route.request().url() === url
      ? route.fulfill({ contentType: 'text/html', body: html })
      : route.abort(),
  )
  await page.goto(url)
  await page.addStyleTag({
    content: '.toast { display: none !important } * { caret-color: transparent !important }',
  })
  await page.locator(`.projectOpen[aria-label*="${project}"]`).click()
  const tabs = page.locator('[id^="agentTab-"]')
  await tabs.first().waitFor()
  const names = await tabs.evaluateAll((all) => all.map((x) => x.id.slice('agentTab-'.length)))
  if (!names.includes(tab)) throw Error(`Name a tab: ${names.join(', ')}`)
  if (scene === 'members' || scene === 'team') {
    await page.locator('#agentTab-team').click()
    await page.getByText('Small app', { exact: true }).first().click()
    await page.locator('.person').first().waitFor()
  }
  await page.locator('#agentTab-' + tab).click()
  if (scene === 'changes') {
    await page.locator('[data-port=source] .rnSpot').first().click()
    await page.locator('.rnPane .rnFold').first().waitFor()
  }
  if (scene === 'compare') {
    await page.getByRole('button', { name: 'Compare', exact: true }).first().click()
    await page.locator('.igCompare').waitFor()
  }
  if (scene === 'members') {
    await page
      .getByRole('group', { name: 'Grouped by' })
      .getByRole('button', { name: /^Members/ })
      .click()
  }
  for (const text of clicks) {
    await page.waitForTimeout(600)
    await page.getByLabel(text).or(page.getByText(text)).filter({ visible: true }).first().click()
  }
  await page.mouse.move(width / 2, 1)
  await page.waitForTimeout(2500)
  const devtools = await page.context().newCDPSession(page)
  const clip = { x: 0, y: 0, width, height, scale: 1.5 }
  const { data } = await devtools.send('Page.captureScreenshot', { format: 'webp', quality: 88, clip })
  return Buffer.from(data, 'base64')
}

async function take() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      as: { type: 'string' },
      version: { type: 'string' },
      project: { type: 'string' },
      size: { type: 'string', default: '1280x800' },
    },
  })
  const [tab, ...clicks] = positionals
  const version = values.version ?? currentVersion()
  if (!isReleaseVersion(version)) throw Error('Expected a version such as 0.25.0.')
  const [width, height] = values.size.split('x').map(Number)
  const [result] = await pictures([{ tab, clicks, project: values.project, width, height }])
  if (result.status === 'rejected') throw result.reason
  const file = `${folder(version)}/${values.as ?? tab}.webp`
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, result.value)
  console.log(
    `Wrote ${file}. Look at it, then put this below its text in CHANGELOG.md:\n\n![What is on the picture](${file})`,
  )
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  await take().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
