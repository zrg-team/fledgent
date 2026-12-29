#!/usr/bin/env node
/*
 * Small tools as one HTML file that works without a server and without the network. Needs Node.js 22
 * or later and Chrome or Edge, nothing else.
 *
 *   tool.mjs new NAME                 a page to start from, in tools/NAME
 *   tool.mjs check DIR                what a person would miss, on a desktop and on a phone
 *   tool.mjs try DIR                  does the steps in DIR/steps.txt with real clicks and keys
 *   tool.mjs look DIR                 pictures of the page and of the steps, to look at
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { fail, note, notes, openBrowser, report } from './browser.mjs'
import { key, walk } from './steps.mjs'
import { board, desktop, measure, phone, survey } from './survey.mjs'

const here = import.meta.dirname
const [command, target] = process.argv.slice(2)
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const short = (text) => '"' + (text.length > 40 ? text.slice(0, 38) + '…' : text) + '"'

function create() {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(target ?? '')) fail('Give it a name such as split-the-bill.')
  const dir = path.resolve('tools', target)
  if (fs.existsSync(path.join(dir, 'index.html'))) fail(dir + ' has a page already.')
  fs.mkdirSync(dir, { recursive: true })
  for (const [from, to] of [['template.html', 'index.html'], ['template.txt', 'steps.txt']]) // prettier-ignore
    fs.writeFileSync(
      path.join(dir, to),
      fs.readFileSync(path.join(here, from), 'utf8').replaceAll('{name}', target),
    )
  console.log('Made ' + path.relative('.', path.join(dir, 'index.html')) + ' and steps.txt')
  console.log('Next: build the tool, write its steps, then run check, try and look.')
}

/** Opens the page as a user does: from the disk, with an empty memory. */
async function open() {
  if (!target) fail('Name the folder of the tool, for example tools/split-the-bill.')
  const given = path.resolve(target)
  const file = given.endsWith('.html') ? given : path.join(given, 'index.html')
  if (!fs.existsSync(file)) fail('There is no file ' + file)
  const browser = await openBrowser()
  const url = pathToFileURL(file).href,
    tab = await browser.tab(url, desktop.width, desktop.height)
  const size = async (screen, height = screen.height) => {
    await tab.call('Emulation.setDeviceMetricsOverride', {
      ...{ width: screen.width, height, mobile: screen.mobile, deviceScaleFactor: 1 },
    })
    await tab.call('Emulation.setTouchEmulationEnabled', { enabled: screen.mobile })
    await wait(120)
  }
  const colors = (scheme) =>
    tab.call('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-color-scheme', value: scheme },
        { name: 'prefers-reduced-motion', value: 'reduce' },
      ],
    })
  await colors('light')
  await wait(150)
  return { file, dir: path.dirname(file), browser, tab, url, size, colors }
}

async function check() {
  const { file, browser, tab, size, colors } = await open()
  const code = fs.readFileSync(file, 'utf8')
  const asked = new Set(code.match(/(?:src|href)\s*=\s*["']https?:\/\/[^"']+|url\(\s*["']?https?:\/\/[^)"']+|(?:fetch|import)\s*\(\s*["'`]https?:\/\/[^"'`]+|@import[^;]*https?:\/\/[^"');]+/gi)) // prettier-ignore
  // A link that the user follows is not a part of the page.
  for (const x of asked)
    if (
      !/^href/i.test(x) ||
      new RegExp(`<link[^>]*${x.slice(6).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(code)
    )
      // prettier-ignore
      note('The page loads something from the internet: ' + x.replace(/^[^h]*(?=http)/i, '').slice(0, 90))
  if (code.length > 2e6) note(`The file has ${(code.length / 1e6).toFixed(1)} MB. It opens slowly.`)
  if (/localStorage|indexedDB/.test(code) && !/\bdownload\b/.test(code))
    note('Data stays in this browser only. Add a way to save it to a file and to open that file again.')
  const spots = new Set()
  const once = (key, text) => spots.has(key) || (spots.add(key), note(text))
  let first
  for (const [name, screen, scheme] of [
    ['desktop', desktop, 'light'],
    ['desktop, dark', desktop, 'dark'],
    ['phone', phone, 'light'],
  ]) {
    await colors(scheme)
    await size(screen)
    let page = await tab.run(survey)
    first ??= page
    if (scheme === 'dark' && !page.dark) continue
    await size(screen, Math.min(6000, Math.max(screen.height, page.high)))
    page = await tab.run(survey)
    const contrast = await tab.run(measure, await tab.shoot(), page.texts)
    page.texts.forEach((x, i) => {
      const [l, , r] = x.box
      if (r > screen.width + 2 || l < -2)
        once('cut' + x.text, `${name}: text runs off the screen: ${short(x.text)}`)
      if (x.size < 12) once('small' + x.text, `${name}: small text (${x.size} px): ${short(x.text)}`)
      if (!x.off && contrast[i] < (x.size >= 24 ? 3 : 4.5))
        once(scheme + x.text, `${name}: weak contrast (${contrast[i].toFixed(1)} : 1): ${short(x.text)}`)
    })
    if (page.wide > screen.width + 2)
      note(`${name}: the page is ${page.wide} px wide, so it moves sideways on ${screen.width} px.`)
    for (const c of page.controls) {
      const [l, t, r, b] = c.box,
        what = `${c.tag}${c.type && c.tag === 'input' ? ' ' + c.type : ''}`
      if (!c.name)
        once('name' + c.box, `A ${what} has no name${c.hint ? ' (only the hint ' + short(c.hint) + ')' : ''}. Add a label or aria-label.`) // prettier-ignore
      if (screen.mobile && !c.flow && (b - t < 36 || r - l < 36))
        once('touch' + c.name, `phone: ${what} ${short(c.name || '?')} is only ${Math.round(r - l)}x${Math.round(b - t)} px. Fingers need about 44.`) // prettier-ignore
    }
  }
  if (!first.title) note('The page has no title.')
  if (!first.lang) note('<html> has no lang. Screen readers then read it in the wrong language.')
  if (!first.viewport) note('There is no viewport line, so a phone shows a tiny page.')
  if (!first.dark)
    note('No dark mode. With color-scheme: light dark and light-dark() it is little work.')
  // Someone who uses the keyboard must see where they are.
  await colors('light')
  await size(desktop)
  let blind
  for (let i = 0; i < Math.min(12, first.controls.length); i++) {
    await key(tab, 'Tab')
    blind ??= await tab.run(`() => {
      const el = document.activeElement
      if (!el || el === document.body) return
      const s = getComputedStyle(el), plain = s.outlineStyle === 'none' || parseFloat(s.outlineWidth) === 0
      return plain && s.boxShadow === 'none' ? el.tagName.toLowerCase() + ' ' + (el.innerText || el.name || el.id || '') : undefined
    }`)
  }
  if (blind) note(`With the keyboard nobody sees that this has the focus: ${blind.trim()}`)
  await browser.close()
  console.log(
    `${path.relative('.', file)}  ${(code.length / 1024).toFixed(0)} KB, ${first.controls.length} controls`,
  )
  if (!fs.existsSync(path.join(path.dirname(file), 'steps.txt')))
    note('There is no steps.txt. Without it nobody has tried whether the tool works.')
  report()
  if (!notes.length) console.log('No problems found. Now run try and look.')
}

async function save(opened, pictures, name) {
  const out = path.join(opened.dir, 'look')
  fs.mkdirSync(out, { recursive: true })
  const file = path.join(out, name)
  fs.writeFileSync(file, Buffer.from(await opened.tab.run(board, pictures), 'base64'))
  console.log(path.relative('.', file))
}

async function attempt() {
  const opened = await open()
  const { bad, pictures, count } = await walk(opened)
  if (bad) await save(opened, pictures.slice(-1), 'stopped.png')
  await opened.browser.close()
  report()
  if (bad) fail(`Step in line ${bad.number} did not work. Look at the picture, repair the page or the step.`) // prettier-ignore
  console.log(`All ${count} steps work.`)
}
async function look() {
  const opened = await open()
  const { tab, size, colors, dir } = opened
  const pictures = []
  const take = async (name, screen) =>
    pictures.push({ name, data: await tab.shoot(88), width: screen.width, height: screen.height })
  await take('New, on a desktop', desktop)
  if ((await tab.run(survey)).dark) {
    await colors('dark')
    await wait(150)
    await take('Dark', desktop)
    await colors('light')
  }
  await size(phone)
  await take('Phone', phone)
  await size(desktop)
  if (fs.existsSync(path.join(dir, 'steps.txt'))) {
    const { bad, pictures: more } = await walk(opened)
    pictures.push(...more)
    if (bad) note(`The step in line ${bad.number} did not work.`)
  } else note('Without steps.txt there are only pictures of the empty tool.')
  await save(opened, pictures, 'sheet.png')
  await opened.browser.close()
  report()
}

const commands = { new: create, check, try: attempt, look }
if (!commands[command]) {
  console.log(
    fs
      .readFileSync(import.meta.filename, 'utf8')
      .match(/\/\*([\s\S]*?)\*\//)[1]
      .replace(/^ \* ?/gm, ''),
  )
  process.exit(command ? 1 : 0)
}
try {
  await commands[command]()
} catch (e) {
  fail(e.message)
}
process.exit(0)
