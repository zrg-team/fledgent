#!/usr/bin/env node
/*
 * Slides as one web page: to present in a browser and to send as a PDF. Needs Node.js 22 or later
 * and Chrome or Edge, nothing else.
 *
 *   deck.mjs new NAME [--size 1920x1080]   a page to start from, in decks/NAME
 *   deck.mjs check DIR                     text that is cut, small, weak or too much
 *   deck.mjs look DIR [--at 3,5]           pictures of the slides, to look at
 *   deck.mjs pdf DIR [--notes]             the PDF, and the speaker notes as text
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { fail, note, notes, openBrowser, report, sheet } from './browser.mjs'

const here = import.meta.dirname
const [command, target, ...rest] = process.argv.slice(2)
const option = (name, fallback) => {
  const i = rest.indexOf('--' + name)
  return i < 0 ? fallback : (rest[i + 1] ?? '')
}

function create() {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(target ?? '')) fail('Give it a name such as spring-plan.')
  const dir = path.resolve('decks', target)
  if (fs.existsSync(path.join(dir, 'index.html'))) fail(dir + ' has slides already.')
  const size = option('size', '1920x1080')
  if (!/^\d{3,4}x\d{3,4}$/.test(size)) fail('--size looks like 1920x1080.')
  fs.mkdirSync(dir, { recursive: true })
  const page = fs.readFileSync(path.join(here, 'template.html'), 'utf8')
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    page.replaceAll('{size}', size).replaceAll('{name}', target),
  )
  fs.copyFileSync(path.join(here, 'show.js'), path.join(dir, 'show.js'))
  console.log('Made ' + path.relative('.', path.join(dir, 'index.html')))
  console.log('Next: write the slides, then run check and look.')
}
async function open() {
  if (!target) fail('Name the folder of the slides, for example decks/spring-plan.')
  const dir = path.resolve(target),
    file = path.join(dir, 'index.html')
  if (!fs.existsSync(file)) fail('There is no index.html in ' + dir)
  fs.copyFileSync(path.join(here, 'show.js'), path.join(dir, 'show.js'))
  const browser = await openBrowser()
  const tab = await browser.tab(pathToFileURL(file).href + '#print', 1920, 1080)
  const info = await tab.run(`async () => window.deck && {
    width: deck.width, height: deck.height, slides: deck.slides, missing: await deck.ready() }`)
  if (!info) fail('The page has no <main> with sections, or it does not load show.js at its end.')
  if (!info.slides.length) fail('There are no slides: every slide is a <section> directly in <main>.')
  for (const src of info.missing) note('This picture does not load: ' + src)
  const metrics = { width: info.width, height: info.height, deviceScaleFactor: 1, mobile: false }
  await tab.call('Emulation.setDeviceMetricsOverride', metrics)
  /** Moves to a slide and takes its picture. */
  const shoot = async (i, quality) => {
    await tab.run(
      `async (y) => { scrollTo(0, y); await new Promise((ok) => requestAnimationFrame(ok)) }`,
      i * info.height,
    )
    return tab.shoot(quality)
  }
  return { dir, browser, tab, info, shoot }
}

async function check() {
  const { browser, tab, info, shoot } = await open()
  const { width, height, slides } = info
  const least = Math.round(height / 45),
    short = (text) => '"' + (text.length > 40 ? text.slice(0, 38) + '…' : text) + '"'
  for (const [i, slide] of slides.entries()) {
    const at = `slide ${i + 1}`
    const texts = await tab.run('(i) => deck.texts(i)', i)
    const data = await shoot(i, 80)
    const contrast = await tab.run(measure, data, texts)
    let words = 0
    texts.forEach((x, k) => {
      const [l, t, r, b] = x.box
      if (!x.minor) words += x.text.split(/\s+/).length
      if (l < -1 || t < -1 || r > width + 1 || b > height + 1)
        note(`${at}: text runs over the edge: ${short(x.text)}`)
      else if (Math.min(l, t, width - r, height - b) < height * 0.025)
        note(`${at}: text is very close to the edge: ${short(x.text)}`)
      if (x.size < least && !x.minor)
        note(
          `${at}: text is too small for a room (${Math.round(x.size)} px, at least ${least}): ${short(x.text)}`,
        )
      if (!x.edge && contrast[k] < (x.size >= height / 30 ? 3 : 4.5))
        note(`${at}: weak contrast (${contrast[k].toFixed(1)} : 1): ${short(x.text)}`)
      for (const y of texts.slice(k + 1)) {
        const w = Math.min(r, y.box[2]) - Math.max(l, y.box[0]),
          h = Math.min(b, y.box[3]) - Math.max(t, y.box[1])
        // Large letters have more room above and below than they use.
        const deep = h > Math.min(b - t, y.box[3] - y.box[1]) * 0.35
        if (w > 4 && deep) note(`${at}: two texts overlap: ${short(x.text)} and ${short(y.text)}`)
      }
    })
    if (words > 60)
      note(
        `${at}: ${words} words. People read or listen, not both. Split it or move words to the notes.`,
      )
    if (!slide.title && texts.length)
      note(`${at}: no heading. A heading that says the message helps everybody who reads it later.`)
    if (slides.findIndex((s) => s.title && s.title === slide.title) < i)
      note(`${at}: the same heading as an earlier slide: ${short(slide.title)}`)
  }
  const cut = await tab.run(`() => [...document.querySelectorAll('main > section')].flatMap((s, i) => {
    const base = s.getBoundingClientRect()
    return [...s.querySelectorAll('*')].some((el) => {
      const style = getComputedStyle(el)
      return !el.hidden && /hidden|clip/.test(style.overflow) && !(el instanceof SVGElement) && (el.scrollHeight > el.clientHeight + 3 || el.scrollWidth > el.clientWidth + 3) && el.textContent.trim()
    }) ? [i + 1] : []
  })`)
  for (const i of cut) note(`slide ${i}: a box is smaller than what is in it.`)
  await browser.close()
  console.log(`${slides.length} slides, ${width}x${height}`)
  slides.forEach((s, i) =>
    console.log(`  ${i + 1}. ${s.title || '(no heading)'}${s.notes ? '' : '   no notes'}`),
  )
  report()
  if (!notes.length) console.log('No problems found. Now look at the pictures.')
}
const measure = `async (data, texts) => {
  const picture = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + data)).blob())
  const w = picture.width, h = picture.height, canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(picture, 0, 0)
  const all = ctx.getImageData(0, 0, w, h).data
  const light = (...rgb) => {
    const [x, y, z] = rgb.map((c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * x + 0.7152 * y + 0.0722 * z
  }
  return texts.map(({ box: [l, t, r, b], color }) => {
    const own = color.match(/[\\d.]+/g).map(Number).slice(0, 3), mine = light(...own), around = []
    const dx = Math.max(1, Math.floor((r - l) / 80)), dy = Math.max(1, Math.floor((b - t) / 40))
    for (let y = Math.max(0, t | 0); y < Math.min(h, b); y += dy)
      for (let x = Math.max(0, l | 0); x < Math.min(w, r); x += dx) {
        const i = (y * w + x) * 4
        if (Math.abs(all[i] - own[0]) + Math.abs(all[i + 1] - own[1]) + Math.abs(all[i + 2] - own[2]) > 60)
          around.push(light(all[i], all[i + 1], all[i + 2]))
      }
    if (around.length < 12) return 1
    around.sort((a, b) => a - b)
    const back = around[Math.floor(around.length * (mine > 0.4 ? 0.75 : 0.25))]
    return (Math.max(mine, back) + 0.05) / (Math.min(mine, back) + 0.05)
  })
}`

async function look() {
  const { dir, browser, tab, info, shoot } = await open()
  const out = path.join(dir, 'look')
  fs.rmSync(out, { recursive: true, force: true })
  fs.mkdirSync(out, { recursive: true })
  const wanted = option('at')
  if (wanted)
    for (const n of wanted.split(',').map(Number)) {
      if (!info.slides[n - 1]) fail(`There is no slide ${n}.`)
      const file = path.join(out, `slide-${n}.png`)
      fs.writeFileSync(file, Buffer.from(await shoot(n - 1), 'base64'))
      console.log(path.relative('.', file))
    }
  else
    for (let from = 0; from < info.slides.length; from += 12) {
      const list = []
      for (let i = from; i < Math.min(from + 12, info.slides.length); i++)
        list.push({ name: String(i + 1), data: await shoot(i, 88) })
      const file = path.join(out, `sheet${from ? '-' + (from / 12 + 1) : ''}.png`)
      const columns = info.width >= info.height ? 3 : 5
      const image = await tab.run(
        sheet,
        list,
        info.width,
        info.height,
        columns,
        columns === 3 ? 620 : 330,
        null,
      )
      fs.writeFileSync(file, Buffer.from(image, 'base64'))
      console.log(path.relative('.', file))
    }
  await browser.close()
  report()
}

async function pdf() {
  const { dir, browser, tab, info } = await open()
  const name = path.basename(dir)
  const { data } = await tab.call('Page.printToPDF', {
    preferCSSPageSize: true,
    printBackground: true,
    generateTaggedPDF: true,
    generateDocumentOutline: true,
  })
  await browser.close()
  const file = path.join(dir, name + '.pdf'),
    bytes = Buffer.from(data, 'base64')
  fs.writeFileSync(file, bytes)
  const pages = bytes.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g)?.length ?? 0
  if (pages && pages !== info.slides.length)
    note(
      `The PDF has ${pages} pages for ${info.slides.length} slides. A slide is higher than it should be.`,
    )
  console.log(
    `${path.relative('.', file)}  ${info.slides.length} slides, ${(bytes.length / 1024).toFixed(0)} KB`,
  )
  if (rest.includes('--notes')) {
    const text = info.slides.map((s, i) => `## ${i + 1}. ${s.title}\n\n${s.notes || '-'}\n`).join('\n')
    fs.writeFileSync(path.join(dir, name + '-notes.md'), text)
    console.log(path.relative('.', path.join(dir, name + '-notes.md')))
  }
  report()
}

const commands = { new: create, check, look, pdf }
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
