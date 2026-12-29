#!/usr/bin/env node
/*
 * Pages of a fixed size, written as one web page: slides for social networks, posters, flyers, menus,
 * invitations, a CV with its letter. Needs Node.js 22 or later and Chrome or Edge, nothing else.
 *
 *   page.mjs new NAME --format F [--landscape]   a page to start from, in pages/NAME
 *   page.mjs fonts ["TEXT"] [--all]              a picture of all fonts that can write this text
 *   page.mjs font DIR "NAME"                     puts a free font next to the page
 *   page.mjs check DIR                           problems that can be measured
 *   page.mjs look DIR [--at 1,3] [--real]        pictures of the pages, to look at
 *   page.mjs export DIR [--bleed 3] [--scale 2]  the final files, in DIR/out
 *
 * Formats: carousel (1080x1350), carousel-tall (1080x1440), carousel-square, story,
 * poster-, flyer-, menu-, invitation- with a2 a3 a4 a5 a6 dl square letter tabloid, cv-a4, cv-letter
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { fail, note, notes, openBrowser, report } from './browser.mjs'
import { addFont, bringFont, catalog, findFont, localFonts } from './fonts.mjs'
import { addMarks, openPdf, readLetters, readLines } from './pdf.mjs'

/** Ends with a message. The browser is closed first, see the end of this file. */
const stop = (text) => {
  throw Error(text)
}
let running

const here = import.meta.dirname
const [command, target, ...rest] = process.argv.slice(2)
const option = (name, fallback) => {
  const i = rest.indexOf('--' + name)
  return i < 0 ? fallback : (rest[i + 1] ?? '')
}
const flag = (name) => rest.includes('--' + name)
const short = (text, n = 44) => '"' + (text.length > n ? text.slice(0, n - 2) + '…' : text) + '"'
const nearby = (file) => path.relative('.', file)
const save = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, data)
  return file
}
const picture = (file, data) => save(file, Buffer.from(data, 'base64'))
const mm = 96 / 25.4
const points = (px) => String(Math.round(px * 7.5) / 10)

// ---------------------------------------------------------------- formats

const screens = {
  carousel: [1080, 1350],
  'carousel-tall': [1080, 1440],
  'carousel-square': [1080, 1080],
  story: [1080, 1920],
}
const papers = {
  a2: [420, 594],
  a3: [297, 420],
  a4: [210, 297],
  a5: [148, 210],
  a6: [105, 148],
  dl: [99, 210],
  square: [210, 210],
  letter: [215.9, 279.4],
  tabloid: [279.4, 431.8],
}
function format(name) {
  if (screens[name])
    return {
      size: screens[name].join('x') + 'px',
      kind: name === 'story' ? 'story' : 'social',
      from: 'social',
    }
  const [, use, paper] = /^(poster|flyer|menu|invitation|cv)-(\w+)$/.exec(name ?? '') ?? []
  if (!papers[paper] || (use === 'cv' && !['a4', 'letter'].includes(paper)))
    stop(
      `--format is one of: ${Object.keys(screens).join(', ')}, cv-a4, cv-letter, or poster, flyer, menu, invitation with a paper, such as poster-a3, flyer-a5, menu-a4. Papers: ${Object.keys(papers).join(', ')}.`,
    )
  const size = flag('landscape') ? papers[paper].toReversed() : papers[paper]
  return {
    size: size.join('x') + 'mm',
    kind: use === 'cv' ? 'doc' : 'print',
    from: use === 'cv' ? 'cv' : 'print',
  }
}

function create() {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(target ?? '')) stop('Give it a name such as bread-tips.')
  const dir = path.resolve('pages', target)
  if (fs.existsSync(path.join(dir, 'index.html'))) stop(dir + ' has a page already.')
  const { size, kind, from } = format(option('format'))
  let page = fs.readFileSync(path.join(here, `template-${from}.html`), 'utf8')
  if (kind === 'story') page = page.replace('padding: 120px', 'padding: 260px 120px')
  save(
    path.join(dir, 'index.html'),
    page.replaceAll('{size}', size).replaceAll('{kind}', kind).replaceAll('{name}', target),
  )
  fs.copyFileSync(path.join(here, 'pages.js'), path.join(dir, 'pages.js'))
  save(path.join(dir, 'fonts', 'fonts.css'), '')
  if (kind === 'doc') fs.copyFileSync(path.join(here, 'facts.md'), path.join(dir, 'facts.md'))
  console.log(`Made ${nearby(path.join(dir, 'index.html'))}  ${size}`)
  console.log(
    kind === 'doc'
      ? `Next: fill ${nearby(path.join(dir, 'facts.md'))} first. Every line of the CV comes from there.`
      : 'Next: name the style in data-style, choose fonts and colours for it, then design. Nothing of the template should be left.',
  )
}

// ---------------------------------------------------------------- the page in a browser

async function open() {
  if (!target) stop('Name the folder of the page, for example pages/bread-tips.')
  const dir = path.resolve(target),
    file = path.join(dir, 'index.html')
  if (!fs.existsSync(file)) stop('There is no index.html in ' + dir)
  fs.copyFileSync(path.join(here, 'pages.js'), path.join(dir, 'pages.js'))
  const browser = (running = await openBrowser())
  const tab = await browser.tab(pathToFileURL(file).href + '#plain', 1200, 1200)
  const info = await tab.run(`async () => window.pages && {
    missing: await pages.ready(), width: pages.width, height: pages.height, unit: pages.unit,
    kind: pages.kind, size: pages.size, list: pages.list, style: pages.style, faces: pages.faces(),
    colours: pages.colours() }`)
  if (!info) stop('The page has no <main> with a data-size, or it does not load pages.js at its end.')
  if (!info.list.length) stop('There are no pages: every page is a <section> directly in <main>.')
  for (const src of info.missing) note('This picture does not load: ' + decodeURIComponent(src))
  for (const f of info.faces)
    if (f.status === 'error') note(`The font file of "${f.family}" does not load.`)
  await tab.call('Emulation.setDeviceMetricsOverride', {
    width: Math.ceil(info.width),
    height: Math.ceil(info.height),
    deviceScaleFactor: 1,
    mobile: false,
  })
  const layout = (mode, bleed) => tab.run('(m, b) => pages.set(m, b)', mode, bleed)
  /** The picture of one page: JPEG with a quality, PNG without. */
  const shoot = async (i, { quality, scale = 1 } = {}) => {
    const clip = await tab.run(
      `(i) => {
        const r = document.querySelectorAll('main > section')[i].getBoundingClientRect()
        return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }
      }`,
      i,
    )
    const { data } = await tab.call('Page.captureScreenshot', {
      ...(quality ? { format: 'jpeg', quality } : { format: 'png' }),
      clip: { ...clip, scale },
      captureBeyondViewport: true,
    })
    return data
  }
  const print = async (ranges) => {
    const { data } = await tab.call('Page.printToPDF', {
      preferCSSPageSize: true,
      printBackground: true,
      generateTaggedPDF: true,
      generateDocumentOutline: info.kind === 'doc',
      ...(ranges && { pageRanges: ranges }),
    })
    return Buffer.from(data, 'base64')
  }
  return { dir, name: path.basename(dir), browser, tab, info, layout, shoot, print }
}
/** Pages with the same data-file belong into one PDF. Without it all pages are one file. */
function files(info) {
  const out = new Map()
  info.list.forEach((p, i) => out.set(p.file, [...(out.get(p.file) ?? []), i]))
  return [...out].map(([name, pages]) => ({ name, pages }))
}

// ---------------------------------------------------------------- check

const count = (texts) =>
  texts.filter((x) => !x.minor).reduce((n, x) => n + x.text.split(/\s+/).length, 0)
const where = (info, i) => `${/social|story/.test(info.kind) ? 'slide' : 'page'} ${i + 1}`

async function check() {
  const it = await open(),
    { info, tab, browser, dir } = it
  const { kind, height, list } = info,
    paper = kind === 'print' || kind === 'doc',
    all = []
  for (let i = 0; i < list.length; i++) all.push(await tab.run('(i) => pages.texts(i)', i))
  common(info, all, fs.readFileSync(path.join(dir, 'index.html'), 'utf8'))
  await fontsUsed(tab, info, all)
  for (const [i, texts] of all.entries()) {
    const at = where(info, i),
      seen = await tab.run(measure, await it.shoot(i, { quality: 90 }))
    await tab.run('() => pages.hide(true)')
    const contrast = await tab.run(contrasts, await it.shoot(i, { quality: 90 }), texts)
    await tab.run('() => pages.hide(false)')
    places(info, i, texts)
    texts.forEach((x, k) => {
      if (!x.edge && contrast[k] < (x.size >= height / 30 ? 3 : 4.5))
        note(`${at}: weak contrast (${contrast[k].toFixed(1)} : 1): ${short(x.text)}`)
    })
    if (seen.plain) note(`${at}: the page is empty.`)
    if (kind === 'print' && seen.loud > 0.06)
      note(
        `${at}: ${Math.round(seen.loud * 100)}% of the page is a bright green, blue or violet that ink can not reach. It will print duller. Choose a calmer tone or ask the printer for a special ink.`,
      )
    for (const habit of kind === 'doc' ? [] : await tab.run('(i) => pages.habits(i)', i))
      note(
        `${at}: ${habit}. Machines make this all the time. Keep it only if the named style really has it.`,
      )
    for (const p of await tab.run('(i) => pages.images(i)', i)) {
      const least = !paper ? 96 : p.share > 0.5 && height > 1500 ? 200 : 300
      if (p.dpi >= least - 1) continue
      note(
        paper
          ? `${at}: ${p.name} has ${Math.round(p.dpi)} dpi at this size, at least ${least} are needed. Show it smaller or take a larger file.`
          : `${at}: ${p.name} is shown larger than it is. It will look soft.`,
      )
    }
  }
  if (!paper) social(info, all)
  if (kind === 'print') await cut(it)
  if (kind === 'doc') await machine(it, all)
  await browser.close()
  console.log(
    `${list.length} ${list.length > 1 ? 'pages' : 'page'}, ${info.size.join('x')} ${info.unit}${kind === 'doc' ? '' : '. Style: ' + (info.style || '(not named)')}`,
  )
  list.forEach((p, i) => {
    const title = p.title || all[i][0]?.text.slice(0, 60) || '(no text)'
    console.log(`  ${i + 1}. ${title}   ${count(all[i])} words${p.file ? ', file ' + p.file : ''}`)
  })
  if (kind === 'social' && all[1])
    console.log(
      `Slide 2 is also shown alone, to people who passed the cover. It says: ${short(all[1].map((x) => x.text).join(' / '), 200)}`,
    )
  if (kind === 'print' && all.flat().length) {
    const large = Math.max(...all.flat().map((x) => x.large)) / mm,
      small = Math.min(...all.flat().map((x) => x.size))
    console.log(
      `The largest words are easy to read from about ${Math.max(1, Math.round(large * 0.7 * 0.12))} m. The smallest text has ${points(small)} pt.`,
    )
  }
  remarks()
  if (!notes.length) console.log('No problems found. Now look at the pictures.')
}

/** What belongs to the whole document: the named style, left-over samples, open gaps. */
function common(info, all, source) {
  if (info.kind !== 'doc' && info.style.length < 12)
    note(
      'No style is named. Write it into data-style of <main>: era, school and printing technique. See references/styles.md.',
    )
  if (info.colours.join() === '#fff,#222,#888')
    note('The colours are still the grey ones of the template. Take yours from the subject.')
  all.forEach((texts, i) => {
    for (const x of texts) {
      if (x.sample) note(`${where(info, i)}: this text comes from the template: ${short(x.text)}`)
      if (/\[(?:NEED|GAP)/i.test(x.text)) note(`${where(info, i)}: an open gap: ${short(x.text)}`)
    }
  })
  if (/lorem ipsum/i.test(source)) note('There is still "lorem ipsum" in the page.')
}

/** Prints what was found, without the lines of the browser that name no file. */
function remarks() {
  for (let i = notes.length; i--; ) if (/^A file did not load: *$/.test(notes[i])) notes.splice(i, 1)
  report()
}

/** Asks the browser which font every text really got, and whether its weight exists. */
async function fontsUsed(tab, info, all) {
  await tab.call('DOM.enable')
  await tab.call('CSS.enable')
  const { root } = await tab.call('DOM.getDocument', { depth: 0 })
  const generic = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-.*)$/
  const plain = (name) => name.toLowerCase().replace(/[\s"']/g, '')
  // The parts of one family, such as "Archivo Condensed", have names that begin alike.
  const same = (a, b) => plain(a).startsWith(plain(b)) || plain(b).startsWith(plain(a))
  const told = new Set()
  const once = (key, text) => told.has(key) || (told.add(key), note(text))
  for (const [i, x] of all.flatMap((texts, i) => texts.map((x) => [i, x])))
    for (const f of x.fonts) {
      const at = where(info, i),
        say = short(f.text),
        wanted = f.family.split(',')[0].trim().replace(/["']/g, ''),
        own = info.faces.filter((face) => face.family === wanted)
      const { nodeId } = await tab.call('DOM.querySelector', {
        nodeId: root.nodeId,
        selector: `[data-mark="${f.mark}"]`,
      })
      const { fonts } = await tab.call('CSS.getPlatformFontsForNode', { nodeId })
      if (!fonts.length) continue
      fonts.sort((a, b) => b.glyphCount - a.glyphCount)
      const main = fonts[0].familyName
      if (!generic.test(wanted) && !same(main, wanted) && !(own.length && fonts[0].isCustomFont))
        once(
          'font' + wanted,
          `${at}: the font "${wanted}" is not here, "${main}" is used instead: ${say}`,
        )
      const strange = fonts.slice(1).find((o) => !same(o.familyName, main))
      if (strange)
        once(
          'mix' + main + f.text,
          `${at}: "${main}" lacks some letters, they come from "${strange.familyName}": ${say}`,
        )
      if (!own.length) continue
      const fits = own.some((face) => {
        const range = face.weight.replace('normal', '400').replace('bold', '700').split(' ').map(Number)
        return f.weight >= range[0] - 100 && f.weight <= range.at(-1) + 100
      })
      if (!fits)
        once(
          'weight' + wanted + f.weight,
          `${at}: "${wanted}" has no weight ${f.weight}, so the browser smears or replaces it: ${say}`,
        )
      if (f.italic && !own.some((face) => face.style === 'italic'))
        once('slant' + wanted, `${at}: "${wanted}" has no italic here, so the browser slants it: ${say}`)
    }
}

/** Where texts stand: cut off, too near to the edge, on top of each other, too small. */
function places(info, i, texts) {
  const { width, height, kind } = info,
    at = where(info, i),
    paper = kind === 'print' || kind === 'doc'
  const free = { social: i ? 60 : 120, story: 60, doc: 10 * mm, print: 5 * mm }[kind],
    deep = kind === 'story' ? 250 : free,
    long = Math.max(width, height) / mm
  // Points for paper that people hold, and more for what hangs on a wall.
  const least = !paper
    ? 32
    : (kind === 'doc' ? 9 : long > 500 ? 14 : long > 400 ? 10 : long > 250 ? 8 : 7) / 0.75
  const small = paper ? 5.9 / 0.75 : 32
  const amount = (x) => (paper ? points(x) + ' pt' : Math.round(x) + ' px')
  texts.forEach((x, k) => {
    const [l, t, r, b] = x.box,
      say = short(x.text)
    // In running text a date may break. As a label beside or above something it may not.
    if (x.broken && kind === 'doc' && (x.tag !== 'P' || x.broken === x.text) && x.tag !== 'LI')
      note(
        `${at}: a date breaks into two lines: "${x.broken}". Make its column as wide as the longest date, with white-space: nowrap.`,
      )
    if (l < -2 || t < -2 || r > width + 2 || b > height + 2) {
      // Huge letters that leave the page on purpose are part of the picture.
      if (!x.minor || x.size < height / 12) note(`${at}: text runs over the edge: ${say}`)
    } else {
      const sides = [
        l < free - 1 && 'left',
        width - r < free - 1 && 'right',
        t < deep - 1 && 'top',
        height - b < deep - 1 && 'bottom',
      ].filter(Boolean)
      const need = sides.some((s) => /top|bottom/.test(s)) ? deep : free
      if (sides.length)
        note(
          `${at}: text is too near to the edge (${sides.join(', ')}), keep ${paper ? Math.round(need / mm) + ' mm' : need + ' px'} free: ${say}`,
        )
    }
    const limit = x.minor ? small : least
    if (x.size < limit - 0.3)
      note(`${at}: text is too small (${amount(x.size)}, at least ${amount(limit)}): ${say}`)
    if (/^(P|LI)$/.test(x.tag) && x.lines > 1 && x.last < 0.13 && !x.rotated)
      note(`${at}: a lonely word on the last line: ${short(x.text.split(' ').slice(-5).join(' '))}`)
    for (const y of texts.slice(k + 1)) {
      const w = Math.min(r, y.box[2]) - Math.max(l, y.box[0]),
        h = Math.min(b, y.box[3]) - Math.max(t, y.box[1])
      if (!x.rotated && !y.rotated && w > 4 && h > Math.min(b - t, y.box[3] - y.box[1]) * 0.3)
        note(`${at}: two texts overlap: ${say} and ${short(y.text)}`)
    }
  })
  if (kind === 'doc' || !texts.length) return
  const large = Math.max(...texts.map((x) => x.large)),
    main = texts.filter((x) => !x.minor)
  if (kind === 'print' && i === 0 && large < Math.min(width, height) * 0.075)
    note(`${at}: the largest text has only ${points(large)} pt. Nothing calls from a distance.`)
  const tiny = Math.min(...main.map((x) => x.size))
  // A few words that are all large need no second size.
  if (main.length > 1 && tiny < height / 16 && large / tiny < (kind === 'print' ? 3 : 1.6))
    note(`${at}: all texts are nearly the same size. Make one clearly larger.`)
}

function social(info, all) {
  const { kind, list } = info,
    n = list.length
  if (kind === 'social' && n > 1 && (n < 6 || n > 10)) note(`${n} slides. Six to ten work best.`)
  all.forEach((texts, i) => {
    const words = count(texts)
    if (i === 0 && words > 6 && kind === 'social')
      note(`slide 1: ${words} words on the cover. At most 6 stop a thumb.`)
    else if (words > 25) note(`slide ${i + 1}: ${words} words, at most 25. Cut it or make two slides.`)
    if (i === 0 && Math.max(0, ...texts.map((x) => x.large)) < 110)
      note('slide 1: the cover text is under 110 px. In the grid of a profile nobody can read it.')
  })
  if (all[1] && kind === 'social' && count(all[1]) < 4)
    note('slide 2 says nearly nothing. It is also shown alone, so it needs a message of its own.')
  // The same large text at the same place, slide after slide, puts people to sleep.
  const main = (texts) => texts?.toSorted((a, b) => b.large - a.large)[0]
  for (let i = 1, run = 1; i <= n; i++) {
    const a = main(all[i - 1]),
      b = main(all[i])
    const near = (k, most) => Math.abs(a.box[k] - b.box[k]) < most
    if (a && b && Math.abs(a.large - b.large) < 6 && near(0, 20) && near(1, 60)) run++
    else {
      if (run > 3)
        note(
          `slides ${i - run + 1} to ${i} have the same layout. Change size, place or kind of picture.`,
        )
      run = 1
    }
  }
}

/** Compares the pixels on both sides of the cut: a colour that ends there leaves a white line. */
async function cut({ info, tab, layout, shoot }) {
  await layout('bleed', 3)
  for (let i = 0; i < info.list.length; i++) {
    const found = await tab.run(
      `async (data, bleed) => {
        const picture = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
        const w = picture.width, h = picture.height, canvas = new OffscreenCanvas(w, h)
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        ctx.drawImage(picture, 0, 0)
        const all = ctx.getImageData(0, 0, w, h).data
        const at = ([x, y]) => { const i = ((y | 0) * w + (x | 0)) * 4; return [all[i], all[i + 1], all[i + 2]] }
        const apart = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 42
        const out = {}
        for (const [side, long, point] of [
          ['left', h, (s, d) => [bleed - d, s]], ['right', h, (s, d) => [w - 1 - bleed + d, s]],
          ['top', w, (s, d) => [s, bleed - d]], ['bottom', w, (s, d) => [s, h - 1 - bleed + d]],
        ]) {
          let bad = 0, n = 0, run = 0
          // Something ends at the cut when the colour changes there, but not just before or after,
          // on a stretch of more than 3 mm. Thin lines that cross the cut are fine.
          for (let s = bleed + 4; s < long - bleed - 4; s += 2) {
            n++
            const inside = at(point(s, -3)), outside = at(point(s, 3))
            const ends = apart(inside, outside) && !apart(at(point(s, -7)), inside) && !apart(at(point(s, 7)), outside)
            run = ends ? run + 1 : 0
            if (run === 6) bad += 6
            else if (run > 6) bad++
          }
          if (bad / n > 0.02) out[side] = Math.round((bad / n) * 100)
        }
        return out
      }`,
      await shoot(i),
      3 * mm,
    )
    for (const [side, share] of Object.entries(found))
      note(
        `page ${i + 1}: a colour or picture ends exactly at the cut (${side}, ${share}% of the edge). Let it run 3 mm further, for example with data-bleed.`,
      )
  }
  await layout('trim')
}

const known =
  /experience|employment|work history|education|skills|languages|certificat|projects|profile|summary|volunteer|publications|awards|kinh nghiệm|học vấn|kỹ năng|ngoại ngữ|chứng chỉ|dự án|mục tiêu|giới thiệu|hoạt động|berufserfahrung|ausbildung|kenntnisse|expérience|formation|compétences|langues|experiencia|formación|educación|habilidades|idiomas/i
const isLetter = (name) => /letter|anschreiben|lettre|carta|thu/i.test(name)
/** The text of each page of a PDF, read from top to bottom. */
const readPages = (bytes) =>
  readLetters(openPdf(bytes)).pages.map((p) => readLines(p, true).map((l) => l.text))

/** Reads the finished PDF the way the program of a company does, and compares it with the page. */
async function machine({ info, dir, print, tab }, all) {
  const { pages, drawn } = readLetters(openPdf(await print()))
  if (pages.length !== info.list.length)
    note(`The PDF has ${pages.length} pages for ${info.list.length} sections.`)
  const read = pages.map((p) => readLines(p, true).map((l) => l.text)),
    raw = pages.map((p) => readLines(p, false).map((l) => l.text))
  save(path.join(dir, 'look', 'read.txt'), read.map((p) => p.join('\n')).join('\n\n----\n\n') + '\n')
  if (drawn)
    note(
      'A font is stored in the PDF as drawings, because one file holds all its weights. Some programs stumble over that. Take one with a file for each weight, such as Be Vietnam Pro, Spectral or IBM Plex Sans Condensed.',
    )
  if (read.flat().some((l) => l.includes('\ufffd')))
    note('Some letters have no meaning in the PDF. Use another font.')
  const letters = (text) =>
    text
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}]/gu, '')
      .toLowerCase()
  all.forEach((texts, i) => {
    const at = `page ${i + 1}`,
      page = letters(texts.map((x) => x.text).join(''))
    const orders = [
      [raw[i], 'in the order of the file'],
      [read[i], 'from top to bottom'],
    ]
    for (const [lines, how] of orders) {
      const got = letters((lines ?? []).join(''))
      if (got === page) continue
      let k = 0
      while (got[k] === page[k]) k++
      note(
        `${at}: read ${how}, the text has another order than the page. The page goes on with "${page.slice(k, k + 24)}…", the file with "${got.slice(k, k + 24)}…".`,
      )
      break
    }
    for (const x of texts)
      if (x.spacing > 0.12)
        note(
          `${at}: letters with wide spaces fall apart when a program reads them. ${short(x.text)} becomes "${[...x.text.slice(0, 8)].join(' ')}…". Stay under 0.12em.`,
        )
    const tall = texts.filter((x) => x.lines > 1)
    const beside = (a, b) =>
      b.box[0] > a.box[2] && Math.min(a.box[3], b.box[3]) - Math.max(a.box[1], b.box[1]) > 20
    if (tall.some((a) => tall.some((b) => beside(a, b))))
      note(`${at}: two columns of text side by side. Programs mix their lines. Use one column.`)
  })
  for (const { name, pages: own } of files(info)) {
    const letter = isLetter(name),
      what = letter ? 'The letter' : 'The CV',
      most = letter ? 1 : 2,
      last = all[own.at(-1)]
    if (own.length > most) note(`${what} has ${own.length} pages, at most ${most}.`)
    if (!read[own[0]]?.slice(0, 6).some((l) => /\S+@\S+\.\S+/.test(l)))
      note(`${what} has no e-mail address in its first lines.`)
    const end = Math.max(0, ...last.map((x) => x.box[3])) / info.height
    if (own.length > 1 && end < 0.3)
      note(`${what}: the last page is nearly empty. Shorten it to ${own.length - 1}, or give it more.`)
    if (letter) {
      const words = count(all[own[0]])
      if (words > 380) note(`The letter has ${words} words. 200 to 350 get read.`)
      continue
    }
    if (!own.some((i) => all[i].some((x) => x.tag === 'H2' && known.test(x.text))))
      note('No h2 that a program knows, such as Experience, Education or Skills.')
    for (const i of own)
      if (/^H\d$/.test(all[i].at(-1)?.tag))
        note(`page ${i + 1} ends with a heading: ${short(all[i].at(-1).text)}`)
  }
  if (await tab.run(`() => !!document.querySelector('main table')`))
    note('There is a table. Programs read its cells in a strange order. Use paragraphs.')
  sources(dir, all)
}

/** Every line of a CV names the facts it comes from. Its numbers have to be in them. */
function sources(dir, all) {
  const file = path.join(dir, 'facts.md')
  if (!fs.existsSync(file))
    return note('There is no facts.md. Write down first what is known, one fact for each line.')
  const facts = new Map(),
    gaps = [],
    used = new Set()
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const [, id, text] = /^\s*(?:[-*]\s*)?(F\d+|GAP)\b[.:)]?\s*(.+)/.exec(line) ?? []
    if (id === 'GAP') gaps.push(text)
    else if (id) facts.set(id, text)
  }
  if (!facts.size)
    return note('facts.md has no facts yet. A fact is a line such as "F3 2021-03 to now: ...".')
  const numbers = (text) => text.match(/\d+(?:[.,:]\d+)*/g) ?? []
  all.forEach((texts, i) => {
    for (const x of texts) {
      const at = `page ${i + 1}`,
        say = short(x.text)
      if (x.fact === '-' || (x.tag === 'H2' && !x.fact)) continue
      if (!x.fact) {
        note(`${at}: a line without a source, data-fact is missing: ${say}`)
        continue
      }
      const ids = x.fact.split(/[\s,]+/).filter(Boolean),
        source = numbers(ids.map((id) => facts.get(id) ?? '').join(' '))
      for (const id of ids)
        facts.has(id) ? used.add(id) : note(`${at}: ${id} is not in facts.md: ${say}`)
      for (const n of numbers(x.text))
        if (!source.includes(n)) note(`${at}: the number ${n} is not in ${x.fact}: ${say}`)
    }
  })
  const left = [...facts.keys()].filter((id) => !used.has(id))
  if (left.length) console.log('Facts that are not used: ' + left.join(', '))
  for (const gap of gaps) console.log('Open gap, ask the user: ' + gap)
}

const pixels = `
  const picture = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + data)).blob())
  const w = picture.width, h = picture.height, canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(picture, 0, 0)
  const all = ctx.getImageData(0, 0, w, h).data
  const line = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
`
/** The contrast of every text against the part of its background that is worst for it. */
const contrasts = `async (data, texts) => {${pixels}
  const light = (r, g, b) => 0.2126 * line(r) + 0.7152 * line(g) + 0.0722 * line(b)
  return texts.map(({ box: [l, t, r, b], color }) => {
    const mine = light(...(color.match(/[\\d.]+/g) ?? [0, 0, 0]).map(Number).slice(0, 3)), list = []
    const dx = Math.max(1, (r - l) / 60), dy = Math.max(1, (b - t) / 30)
    for (let y = Math.max(0, t); y < Math.min(h, b); y += dy)
      for (let x = Math.max(0, l); x < Math.min(w, r); x += dx) {
        const i = ((y | 0) * w + (x | 0)) * 4, back = light(all[i], all[i + 1], all[i + 2])
        list.push((Math.max(mine, back) + 0.05) / (Math.min(mine, back) + 0.05))
      }
    return list.sort((a, b) => a - b)[Math.floor(list.length * 0.12)] ?? 21
  })
}`
const measure = `async (data) => {${pixels}
  let loud = 0, n = 0, least = 255, most = 0
  for (let i = 0; i < all.length; i += 4 * 37) {
    n++
    const [r, g, b] = [line(all[i]), line(all[i + 1]), line(all[i + 2])], grey = (all[i] + all[i + 1] + all[i + 2]) / 3
    least = Math.min(least, grey)
    most = Math.max(most, grey)
    // The colour in OKLab. Strong tones from green to violet are outside of what four inks can do.
    const L = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b), M = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b),
      S = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b)
    const x = 1.978 * L - 2.4286 * M + 0.4506 * S, y = 0.0259 * L + 0.7828 * M - 0.8087 * S
    const hue = (Math.atan2(y, x) * 180) / Math.PI
    if (Math.hypot(x, y) > 0.19 && (hue > 118 || hue < -40)) loud++
  }
  return { loud: loud / n, plain: most - least < 8 }
}`

// ---------------------------------------------------------------- look

/** Draws a page of pictures and labels, so that one look is enough. */
async function board(browser, width, html) {
  const tab = await browser.tab('about:blank', width, 400)
  const height = await tab.run(
    `async (html) => {
      document.body.innerHTML = html
      await Promise.all([...document.images].map((x) => x.decode()))
      return Math.ceil(document.body.getBoundingClientRect().height)
    }`,
    `<style>body{margin:0;padding:14px;box-sizing:border-box;width:${width}px;background:#16191b;color:#e8eeee;font:600 16px system-ui}img{display:block}.row{display:flex;gap:14px;align-items:flex-start}figure{margin:0}figcaption{padding:0 2px 6px}i{display:block}</style>${html}`,
  )
  await tab.call('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  })
  return tab.shoot()
}
const figure = (name, body) => `<figure><figcaption>${name}</figcaption>${body}</figure>`
const image = (src, width, style = '') => `<img src="${src}" width="${width}" style="${style}">`
const jpeg = (data) => 'data:image/jpeg;base64,' + data

async function look() {
  const it = await open(),
    { info, browser, shoot, dir } = it
  const out = path.join(dir, 'look'),
    n = info.list.length,
    wanted = option('at')
  if (wanted !== undefined)
    for (const k of wanted.split(',').map(Number)) {
      if (!info.list[k - 1]) stop(`--at looks like 1,3. There is no page "${k}".`)
      console.log(nearby(picture(path.join(out, `page-${k}.png`), await shoot(k - 1))))
    }
  else if (flag('real')) console.log(nearby(picture(path.join(out, 'real.png'), await real(it))))
  else {
    const wide = info.width > info.height
    const columns = n === 1 ? 1 : wide || n === 2 ? 2 : n < 5 ? n : 5
    const each = Math.round(n === 1 ? Math.min(1300, 1500 * (info.width / info.height)) : 1960 / columns)
    const list = []
    for (let i = 0; i < n; i++) {
      const data = await shoot(i, { quality: 88, scale: Math.min(1, each / info.width) })
      list.push(figure(i + 1, image(jpeg(data), each)))
    }
    const grid = `<div style="display:grid;grid-template-columns:repeat(${columns},${each}px);gap:14px">${list.join('')}</div>`
    const data = await board(browser, columns * (each + 14) + 14, grid)
    console.log(nearby(picture(path.join(out, 'sheet.png'), data)))
  }
  await browser.close()
  remarks()
}

/** The pages as people meet them: small, between other things, far away, or cut. */
async function real({ info, browser, shoot, layout, print }) {
  const { kind, width, height, list } = info,
    seen = []
  for (let i = 0; i < Math.min(list.length, 6); i++) seen.push(jpeg(await shoot(i, { quality: 90 })))
  const block = (w, h, colour, more = '') =>
    `<i style="width:${w}px;height:${h}px;background:${colour};${more}"></i>`
  const phone = (body) =>
    `<div style="width:390px;height:844px;overflow:hidden;background:#fff;border-radius:38px;position:relative">${body}</div>`
  const row = (all) => `<div class="row">${all.join('')}</div>`

  if (kind === 'social') {
    const grey = ['#c9cdd0', '#aeb4b8', '#dcdfe1', '#b9bec2', '#cfd3d6']
    const cells = Array.from({ length: 12 }, (_, k) =>
      k === 4
        ? image(seen[0], 129, 'height:172px;object-fit:cover')
        : block(129, 172, grey[(k * 3) % 5]),
    )
    const grid = `${block(390, 170, '#fff')}<div style="display:grid;grid-template-columns:repeat(3,129px);gap:1.5px">${cells.join('')}</div>`
    const post = (i) => {
      const dots = list.map((_, k) => block(6, 6, k === i ? '#2a7de1' : '#cfd3d6', 'border-radius:50%'))
      const head = block(32, 32, '#d5d8da', 'border-radius:50%') + block(120, 10, '#d5d8da')
      return `${block(390, 96, '#fff')}<div style="display:flex;align-items:center;gap:10px;padding:8px 14px">${head}</div>${image(seen[i], 390)}<div style="display:flex;justify-content:center;gap:5px;padding:12px">${dots.join('')}</div>${block(300, 10, '#e3e6e8', 'margin:4px 14px')}${block(210, 10, '#e3e6e8', 'margin:10px 14px')}`
    }
    return board(
      browser,
      1226,
      row([
        figure('In the grid of a profile, cut to 3:4', phone(grid)),
        figure('In the feed', phone(post(0))),
        ...(seen[1] ? [figure('Slide 2, shown alone', phone(post(1)))] : []),
      ]),
    )
  }
  if (kind === 'story') {
    const screen = (src, i) => {
      const bars = list.map(
        (_, k) => `<i style="flex:1;height:3px;background:${k <= i ? '#fff' : '#fff7'}"></i>`,
      )
      return phone(
        `${image(src, 390, 'position:absolute;top:60px')}<div style="position:absolute;top:70px;left:10px;right:10px;display:flex;gap:4px">${bars.join('')}</div><div style="position:absolute;top:84px;left:12px;display:flex;gap:9px;align-items:center">${block(32, 32, '#d5d8da', 'border-radius:50%')}${block(110, 10, '#fffc')}</div>${block(280, 42, 'none', 'position:absolute;left:14px;bottom:42px;border-radius:21px;border:1.5px solid #fffc;box-shadow:0 0 0 1px #0002')}`,
      )
    }
    const some = seen.slice(0, 4)
    return board(
      browser,
      some.length * 404 + 14,
      row(some.map((src, i) => figure(i + 1, screen(src, i)))),
    )
  }
  if (kind === 'doc') {
    const read = readPages(await print())
    const text = (i) =>
      `<pre style="margin:0;padding:18px;width:800px;box-sizing:border-box;background:#fff;color:#111;font:13px/1.45 ui-monospace,Consolas,monospace;white-space:pre-wrap">${read[i].join('\n').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`
    const rows = seen.map((src, i) =>
      row([
        figure(`Page ${i + 1} from a grey printer`, image(src, 700, 'filter:grayscale(1)')),
        figure('What a recruiting program reads', text(i)),
      ]),
    )
    return board(browser, 1542, `<div style="display:grid;gap:14px">${rows.join('')}</div>`)
  }
  await layout('bleed', 3)
  const raw = jpeg(await shoot(0, { quality: 90 }))
  await layout('trim')
  const w = 640,
    zoom = w / (width + 6 * mm)
  const line = (far, colour) =>
    `<i style="position:absolute;inset:${far * mm * zoom}px;border:1.5px dashed ${colour}"></i>`
  const bleed = `<div style="position:relative;width:${w}px">${image(raw, w)}${line(3, '#ff2f7d')}${line(8, '#2a9dff')}</div>`
  const wall = `<div style="width:560px;height:330px;background:linear-gradient(#b9b4ab,#a7a297);display:flex;align-items:center;justify-content:center">${image(seen[0], (width > height ? 1 : width / height) * 130, 'box-shadow:0 2px 5px #0005')}</div>`
  const chat = `<div style="width:300px;padding:20px;background:#e7ebee;box-sizing:border-box">${image(seen[0], 220, 'border-radius:12px')}</div>`
  return board(
    browser,
    w + 916,
    row([
      figure('With bleed. Pink: the cut. Blue: the safe area for text', bleed),
      `<div style="display:grid;gap:14px">${row([figure('On a wall, across the street', wall), figure('In a chat', chat)])}${row(
        [
          figure('Only light and dark', image(seen[0], 330, 'filter:grayscale(1)')),
          ...seen.slice(1, 3).map((src, i) => figure(`Page ${i + 2}`, image(src, i ? 180 : 330))),
        ],
      )}</div>`,
    ]),
  )
}

// ---------------------------------------------------------------- fonts

async function fonts() {
  const text = !target || target.startsWith('--') ? 'Đêm nhạc Ưỡng Phở KÝ ỨC 2027' : target,
    everything = process.argv.includes('--all'),
    names = Object.keys(catalog),
    local = localFonts(text + 'aeiou')
  const safe = (x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const list = []
  let css = ''
  const show = (name, more) =>
    list.push(
      `<div><small>${safe(name)} · ${more}</small><p style="font-family:'${name.replace(/['"\\]/g, '')}'">${safe(text)}</p></div>`,
    )
  if (everything) {
    console.log('Fetching the free fonts, about 10 MB the first time.')
    const all = await Promise.all(names.map((name) => bringFont(name, '')))
    all.forEach((font, i) => {
      for (const f of font.files)
        css += f.css.replace(`url('${f.name}')`, `url('${pathToFileURL(f.from).href}')`)
      show(names[i], 'free: ' + catalog[names[i]].note)
    })
  }
  for (const name of local) show(name, 'on this computer')
  const file = path.resolve('pages', 'fonts.html')
  save(
    file,
    `<!doctype html><meta charset="utf-8"><style>${css}body{margin:0;padding:20px;columns:3;column-gap:26px;width:1760px;background:#fff;color:#111;font:13px system-ui}div{break-inside:avoid;padding:6px 0 10px;border-top:1px solid #ccc;overflow:hidden}p{margin:2px 0 0;font-size:34px;line-height:1.4;white-space:nowrap}small{color:#555}</style>${list.join('')}`,
  )
  const browser = (running = await openBrowser()),
    tab = await browser.tab(pathToFileURL(file).href, 1800, 1000)
  // A few files have names that pages can not use. Those would show another font, so they go.
  const [height, shown] = await tab.run(`async () => {
    await document.fonts.ready
    const pen = document.createElement('canvas').getContext('2d')
    const wide = (font) => ((pen.font = '40px ' + font), pen.measureText('Việt Nam Mil 2027').width)
    for (const p of document.querySelectorAll('p')) {
      const name = p.style.fontFamily
      if (wide(name + ', monospace') !== wide(name + ', serif')) p.parentNode.remove()
    }
    return [Math.ceil(document.body.getBoundingClientRect().height), document.querySelectorAll('p').length]
  }`)
  await tab.call('Emulation.setDeviceMetricsOverride', {
    width: 1800,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  })
  picture(path.resolve('pages', 'fonts.png'), await tab.shoot())
  await browser.close()
  fs.rmSync(file)
  console.log(
    `${nearby(path.resolve('pages', 'fonts.png'))}  ${shown - (everything ? names.length : 0)} fonts of this computer have all these letters`,
  )
  if (everything) return
  console.log('Free fonts for "page.mjs font DIR NAME". With --all they are in the picture, too.')
  for (const name of names)
    console.log(`  ${name.padEnd(24)} ${String(catalog[name].kb).padStart(4)} KB  ${catalog[name].note}`)
}
async function font() {
  const dir = path.resolve(target ?? '')
  if (!target || !fs.existsSync(path.join(dir, 'index.html')))
    stop('Name the folder of the page first: page.mjs font pages/bread-tips "Archivo"')
  if (!rest.length) stop('Which font? One of: ' + Object.keys(catalog).join(', '))
  for (const x of rest) {
    const name = findFont(x)
    if (!name)
      stop(
        `"${x}" is not in the list: ${Object.keys(catalog).join(', ')}. Another font works too: put its file into the folder and write the @font-face yourself.`,
      )
    await addFont(name, dir)
    const { files } = catalog[name],
      weights = files.map((f) => f.weight.replace(' ', ' to ') + (f.style ? ' italic' : ''))
    console.log(
      `Added. font-family: '${name}'; weights ${weights.join(', ')}${files[0].stretch ? '; font-stretch ' + files[0].stretch.replace(' ', ' to ') : ''}`,
    )
  }
}

// ---------------------------------------------------------------- the final files

async function finish() {
  const it = await open(),
    { info, browser, shoot, layout, print, name, dir } = it
  const { kind, size, list } = info,
    out = path.join(dir, 'out'),
    n = list.length,
    american = size.some((x) => [215.9, 279.4].includes(x))
  const bleed = Number(option('bleed', american ? 3.175 : 3)),
    scale = Number(option('scale', kind === 'print' ? 2400 / Math.max(info.width, info.height) : 1))
  if (!(bleed >= 0 && bleed <= 10)) stop('--bleed is a number of millimetres from 0 to 10.')
  if (!(scale >= 0.2 && scale <= 6)) stop('--scale is a number from 0.2 to 6.')
  const tell = (file, more) =>
    console.log(`${nearby(file)}  ${more}, ${Math.ceil(fs.statSync(file).size / 1024)} KB`)
  fs.rmSync(out, { recursive: true, force: true })

  if (kind !== 'doc')
    for (let i = 0; i < n; i++) {
      const part = n > 1 ? '-' + String(i + 1).padStart(2, '0') : '',
        file = picture(path.join(out, name + part + '.png'), await shoot(i, { scale })),
        head = fs.readFileSync(file)
      tell(file, `${head.readUInt32BE(16)}x${head.readUInt32BE(20)}`)
    }
  for (const { name: part, pages } of files(info)) {
    const base = path.join(out, name + (part ? '-' + part : '')),
      bytes = await (/social|story/.test(kind)
        ? album(it, pages)
        : print(pages.map((i) => i + 1).join(','))),
      got = openPdf(bytes).pages.length
    if (got !== pages.length)
      note(`${path.basename(base)}.pdf has ${got} pages, expected ${pages.length}.`)
    tell(save(base + '.pdf', bytes), `${got} ${got > 1 ? 'pages' : 'page'}`)
    if (kind === 'doc')
      tell(
        save(
          base + '.txt',
          readPages(bytes)
            .map((p) => p.join('\n'))
            .join('\n') + '\n',
        ),
        'the same text, for forms',
      )
  }
  if (kind === 'print') {
    await layout('bleed', bleed)
    // The marks start outside of the bleed, so that none of them is left on the cut sheet.
    const marks = { bleed, room: bleed + 8, length: 5, gap: bleed + 1 },
      file = save(path.join(out, name + '-print.pdf'), addMarks(openPdf(await print()), marks))
    // Measured in the file itself, because this is what the printer gets.
    const made = openPdf(fs.readFileSync(file)),
      box = made.get(made.pages[0].node.TrimBox),
      after = [box[2] - box[0], box[3] - box[1]].map((x) => (x / 72) * 25.4)
    if (made.pages.length !== n)
      note(`${path.basename(file)} has ${made.pages.length} pages, expected ${n}.`)
    if (after.some((x, i) => Math.abs(x - size[i]) > 0.3))
      note(
        `After cutting it has ${after.map((x) => x.toFixed(1)).join(' x ')} mm, expected ${size.join(' x ')}.`,
      )
    tell(
      file,
      `for the printer: ${after.map((x) => x.toFixed(1)).join(' x ')} mm after cutting, ${bleed} mm bleed, crop marks`,
    )
    console.log(
      'The colours are RGB. The printer turns them into ink, and strong tones get calmer. Ask for a proof.',
    )
  }
  const left = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').match(/\[(?:NEED|GAP)[^\]]*\]/gi)
  if (left) note('These gaps are still in the files: ' + left.join(' '))
  await browser.close()
  remarks()
}

/** Slides for a screen as one PDF of pictures: it looks exactly like the slides and stays small. */
async function album({ browser, info, shoot }, pages) {
  const list = []
  for (const i of pages) list.push(jpeg(await shoot(i, { quality: 92, scale: 2 })))
  const { width, height } = info,
    tab = await browser.tab('about:blank', width, height)
  await tab.run(
    `async (html) => {
      document.documentElement.innerHTML = html
      await Promise.all([...document.images].map((x) => x.decode()))
    }`,
    `<style>@page{size:${width}px ${height}px;margin:0}body{margin:0}img{display:block;width:${width}px;height:${height}px;break-after:page}img:last-child{break-after:auto}</style>${list.map((src) => `<img src="${src}">`).join('')}`,
  )
  const { data } = await tab.call('Page.printToPDF', { preferCSSPageSize: true, printBackground: true })
  return Buffer.from(data, 'base64')
}

const commands = { new: create, fonts, font, check, look, export: finish }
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
  await running?.close().catch(() => {})
  fail(e.message)
}
process.exit(0)
