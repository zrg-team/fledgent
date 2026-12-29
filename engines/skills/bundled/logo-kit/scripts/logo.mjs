#!/usr/bin/env node
/*
 * Checks logos and icons, shows them where they will be used, and makes every file a website or an
 * app needs. Needs Node.js 22 or later and Chrome or Edge, nothing else.
 *
 *   logo.mjs check FILE.svg...               problems in the drawing
 *   logo.mjs sheet FILE.svg... [--out PNG]   up to six logos: large, small, dark, in one colour
 *   logo.mjs icons DIR [--out PNG]           a set of icons side by side, and what differs
 *   logo.mjs letters TEXT --font FILE.ttf [--size 200] [--spacing 0]
 *                                            lettering as a path that needs no font
 *   logo.mjs kit FILE.svg --name NAME [--background #ffffff] [--out brand/web]
 *                                            favicon, app icons, manifest, large pictures
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { fail, note, notes, openBrowser, report } from './browser.mjs'
import { readFont, toPath } from './font.mjs'

const [command, ...given] = process.argv.slice(2)
const options = {},
  files = []
for (let i = 0; i < given.length; i++)
  given[i].startsWith('--') ? (options[given[i].slice(2)] = given[++i] ?? '') : files.push(given[i])
const relative = (file) => path.relative('.', file) || file
const write = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, data)
  console.log(relative(file))
}
const short = (file) => path.basename(file, '.svg')

function read(file) {
  if (!file || !/\.svg$/i.test(file) || !fs.existsSync(file)) fail('Name an SVG file. Got: ' + file)
  const text = fs.readFileSync(file, 'utf8')
  const root = text.match(/<svg\b[^>]*>/i)?.[0]
  if (!root) fail(file + ' has no <svg>.')
  const box = root
    .match(/viewBox\s*=\s*["']([^"']+)/)?.[1]
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  if (!box || box.length !== 4 || box.some(Number.isNaN) || box[2] <= 0 || box[3] <= 0)
    fail(file + ' needs a viewBox, for example viewBox="0 0 512 512".')
  return { file, name: short(file), text, root, width: box[2], height: box[3] }
}
/** What the text of the file already tells. */
function readText({ name, text, root }) {
  const has = (what, pattern) => pattern.test(text) && note(`${name}: ${what}`)
  if (!/xmlns=/.test(root)) note(`${name}: xmlns="http://www.w3.org/2000/svg" is missing in <svg>.`)
  has('live text. On another computer it gets another font. Use the letters command.', /<text\b/i)
  has('a pixel picture inside. A logo must stay sharp at any size.', /<image\b/i)
  has(
    'a link to another file. It will be missing elsewhere.',
    /(href|url)\s*[=(]\s*["']?(https?:|\/\/)/i,
  )
  has('a script or HTML inside. Remove it.', /<script\b|<foreignObject\b|\son\w+=/i)
  has('a shadow or blur. It turns to dirt when small.', /<filter\b/i)
  const points = [...text.matchAll(/\sd\s*=\s*["']([^"']+)/g)].reduce(
    (sum, m) => sum + (m[1].match(/[a-z]/gi)?.length ?? 0),
    0,
  )
  if (points > 500) note(`${name}: ${points} path steps. Simple shapes are easier to remember.`)
}

/** Functions for the page. They draw an SVG text at a size and measure the pixels. */
const page = `
  const picture = async ({ text, width, height }) => {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
    const bad = doc.querySelector('parsererror')
    if (bad) throw Error('The SVG is not valid: ' + bad.textContent.trim().split('\\n')[1])
    doc.documentElement.setAttribute('width', width)
    doc.documentElement.setAttribute('height', height)
    const img = new Image()
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(doc))
    await img.decode()
    return img
  }
  /* The logo in the middle of a square or a box, 'part' of its size, on a colour or on nothing. */
  const paint = async (svg, w, h, part = 1, back = null, one = null) => {
    const canvas = document.createElement('canvas')
    canvas.width = w; canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const scale = Math.min(w / svg.width, h / svg.height) * part
    const img = await picture({ ...svg, width: svg.width * scale, height: svg.height * scale })
    ctx.drawImage(img, (w - svg.width * scale) / 2, (h - svg.height * scale) / 2, svg.width * scale, svg.height * scale)
    if (one) { ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = one; ctx.fillRect(0, 0, w, h) }
    if (back) { ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = back; ctx.fillRect(0, 0, w, h) }
    return canvas
  }
  const light = (r, g, b) => {
    const [x, y, z] = [r, g, b].map((c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * x + 0.7152 * y + 0.0722 * z
  }
  const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
`
const measure = `async (svg) => {
  ${page}
  const scale = 512 / Math.max(svg.width, svg.height)
  const w = Math.round(svg.width * scale), h = Math.round(svg.height * scale)
  const px = (await paint(svg, w, h)).getContext('2d').getImageData(0, 0, w, h).data
  let l = w, t = h, r = 0, b = 0, full = 0, white = 0, dark = 0
  const colors = new Map()
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4
    if (px[i + 3] < 128) continue
    l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1)
    full++
    const mine = light(px[i], px[i + 1], px[i + 2])
    if (contrast(mine, 1) > 1.5) white++
    if (contrast(mine, light(18, 20, 24)) > 1.5) dark++
    const key = [0, 1, 2].map((c) => px[i + c] >> 5).join()
    colors.set(key, (colors.get(key) ?? 0) + 1)
  }
  if (!full) return null
  // At 16 pixels: how much of the shape is neither there nor gone.
  const small = (await paint(svg, 16, 16)).getContext('2d').getImageData(0, 0, 16, 16).data
  let some = 0, half = 0
  for (let i = 3; i < small.length; i += 4) if (small[i] > 25) { some++; if (small[i] < 140) half++ }
  return {
    box: [l / w, t / h, r / w, b / h], white: white / full, dark: dark / full, full: full / (w * h),
    colors: [...colors.values()].filter((n) => n > full * 0.02).length, soft: some ? half / some : 1,
  }
}`

/** Problems that only the drawn picture shows. */
function judge(svg, m) {
  const say = (text) => note(`${svg.name}: ${text}`)
  if (!m) return say('nothing is visible.')
  const [l, t, r, b] = m.box,
    square = svg.width / svg.height < 1.25 && svg.height / svg.width < 1.25
  const closed = m.full > 0.75
  if (square && !closed && Math.min(l, t, 1 - r, 1 - b) < 0.004)
    say('the drawing touches the edge of its viewBox. Is a part of it cut off?')
  if (square && Math.max(r - l, b - t) < 0.62)
    say(
      `a lot of empty room: the drawing fills ${Math.round(Math.max(r - l, b - t) * 100)}% of the side.`,
    )
  if (Math.abs(l - (1 - r)) > 0.08 || Math.abs(t - (1 - b)) > 0.08)
    say('it is not in the middle. Fine if the eye says so, otherwise move it or change the viewBox.')
  if (m.white < 0.5) say('it disappears on white. Make a version for light backgrounds.')
  if (m.dark < 0.5) say('it disappears on a dark background. Make a version for it.')
  if (m.colors > 5) say(`${m.colors} colours. Two or three are easier to print and to remember.`)
  if (square && m.soft > 0.5)
    say('at 16 pixels most lines are thinner than a pixel. Make them thicker or draw a simple version.')
}

async function inBrowser(work) {
  const browser = await openBrowser()
  try {
    return await work(await browser.tab('about:blank', 1280, 800))
  } finally {
    await browser.close()
  }
}
const finish = (good) => {
  report()
  if (!notes.length) console.log(good)
}

async function check() {
  const list = files.map(read)
  if (!list.length) fail('Name one or more SVG files.')
  await inBrowser(async (tab) => {
    for (const svg of list) {
      readText(svg)
      judge(svg, await tab.run(measure, svg))
    }
  })
  finish('No problems found. Now look at them with sheet.')
}

const look = `
  * { box-sizing: border-box; margin: 0 }
  body { width: max-content; height: max-content; padding: 26px; background: #eceef0; color: #30363c; font: 13px/1.3 system-ui, sans-serif }
  .logo { display: grid; grid-template-columns: 300px 220px 220px 250px 300px; gap: 12px; margin-bottom: 26px }
  h2 { grid-column: 1 / -1; font-size: 17px }
  .cell { position: relative; display: grid; place-items: center; height: 250px; border-radius: 8px; background: #fff }
  .cell > b { position: absolute; left: 12px; top: 9px; font-weight: 500; color: #8a939b }
  .dark { background: #121418 }
  img { display: block }
  .sizes { display: flex; align-items: flex-end; justify-content: center; gap: 12px; padding-top: 22px }
  .tiny { display: flex; align-items: center; justify-content: center; gap: 18px }
  .tiny img { image-rendering: pixelated; outline: 1px solid #dfe3e6 }
  .uses { align-content: center; justify-items: start; gap: 20px; padding: 34px 20px 14px; background: #dfe4e8 }
  .tabs { display: flex; align-items: center; gap: 9px; width: 230px; padding: 9px 13px; border-radius: 9px 9px 0 0; background: #fff; font-size: 13px }
  .tabs.night { background: #2b2f36; color: #e6eaee }
  .apps { display: flex; gap: 18px; align-items: center }
  .apps > img:first-child { border-radius: 22%; box-shadow: 0 2px 6px #0003 }
  .apps > img:nth-child(2) { border-radius: 50% }
`
const showLogos = `async (list, css) => {
  ${page}
  const img = (canvas, w, h = w) => '<img width="' + w + '" height="' + h + '" src="' + canvas.toDataURL() + '">'
  document.head.innerHTML = '<meta charset="utf-8"><style>' + css + '</style>'
  let html = ''
  for (const svg of list) {
    const wide = svg.width / svg.height, fit = (w, h) => [Math.min(w, h * wide), Math.min(h, w / wide)].map(Math.round)
    const draw = async (w, h, ...rest) => { const [a, b] = fit(w, h); return img(await paint(svg, a * 2, b * 2, 1, ...rest), a, b) }
    const back = svg.background
    let sizes = '', small = await paint(svg, 16, 16), smallDark = await paint(svg, 16, 16, 1, '#121418')
    for (const s of [64, 48, 32, 24, 16]) sizes += img(await paint(svg, s, s), s)
    const name = document.createElement('i')
    name.textContent = svg.title || svg.name
    html += '<section class="logo"><h2>' + name.innerHTML + '</h2>'
      + '<div class="cell">' + await draw(230, 190) + '</div>'
      + '<div class="cell dark">' + await draw(150, 150) + '</div>'
      + '<div class="cell"><b>One colour</b>' + await draw(150, 150, null, '#000') + '</div>'
      + '<div class="cell"><b>64, 48, 32, 24, 16 pixels</b><div class="sizes">' + sizes + '</div></div>'
      + '<div class="cell uses"><b>In use, and 16 pixels enlarged</b><div class="apps">' + img(await paint(svg, 144, 144, 0.68, back), 72)
      + img(await paint(svg, 112, 112, 0.62, back), 56) + '<span class="tiny">' + img(small, 80) + '</span></div>'
      + '<div class="tabs">' + img(small, 16) + name.innerHTML + '</div><div class="tabs night">' + img(await paint(svg, 16, 16), 16) + name.innerHTML + '</div></div></section>'
  }
  document.body.innerHTML = html
  await Promise.all([...document.images].map((i) => i.decode()))
  const { width, height } = document.body.getBoundingClientRect()
  return { width: Math.ceil(width), height: Math.ceil(height), html: '<!doctype html>' + document.documentElement.outerHTML }
}`
async function shootPage(tab, size, file) {
  await tab.call('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 1, mobile: false })
  write(file, Buffer.from(await tab.shoot(), 'base64'))
}
/** A colour behind the logo on which it can be seen. */
const backFor = (m) =>
  options.background ? options.background : m && m.white < 0.5 ? '#121418' : '#ffffff'

async function sheet() {
  const list = files.map(read)
  if (!list.length || list.length > 6) fail('Name one to six SVG files.')
  await inBrowser(async (tab) => {
    for (const svg of list) {
      readText(svg)
      const m = await tab.run(measure, svg)
      judge(svg, m)
      svg.background = backFor(m)
    }
    const { width, height } = await tab.run(showLogos, list, look)
    await shootPage(
      tab,
      { width, height },
      options.out || path.join(path.dirname(list[0].file), 'sheet.png'),
    )
  })
  finish('No problems found. Now open the picture.')
}

const showIcons = `async (list) => {
  ${page}
  document.head.innerHTML = '<style>*{box-sizing:border-box;margin:0}body{display:grid;grid-template-columns:repeat(' + Math.min(8, list.length) + ',150px);gap:10px;width:max-content;height:max-content;padding:20px;background:#eceef0;font:12px system-ui;color:#4a5259}figure{display:grid;grid-template-columns:auto auto;align-items:end;justify-content:center;gap:12px;height:142px;padding:16px 8px 10px;border-radius:8px;background:#fff}figcaption{grid-column:1/-1;max-width:134px;overflow:hidden;text-align:center;text-overflow:ellipsis;white-space:nowrap}</style>'
  document.body.replaceChildren(...await Promise.all(list.map(async (svg) => {
    const figure = document.createElement('figure'), name = document.createElement('figcaption')
    for (const s of [80, 24]) { const c = await paint(svg, s, s); figure.append(c) }
    name.textContent = svg.name
    figure.append(name)
    return figure
  })))
  const { width, height } = document.body.getBoundingClientRect()
  return { width: Math.ceil(width), height: Math.ceil(height) }
}`
async function icons() {
  const dir = files[0]
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory())
    fail('Name a folder with SVG files.')
  const list = fs
    .readdirSync(dir)
    .filter((f) => /\.svg$/i.test(f))
    .sort()
    .map((f) => read(path.join(dir, f)))
  if (!list.length || list.length > 160)
    fail(`${dir} has ${list.length} SVG files. 1 to 160 are possible.`)
  const odd = (what, value) => {
    const counts = new Map()
    for (const svg of list)
      for (const v of value(svg)) counts.set(v, [...(counts.get(v) ?? []), svg.name])
    const most = [...counts].sort((a, b) => b[1].length - a[1].length)
    for (const [v, names] of most.slice(1))
      note(`${names.slice(0, 6).join(', ')}: ${what} ${v}, most others have ${most[0][0]}.`)
  }
  const values = (name) => (svg) =>
    new Set(
      [...svg.text.matchAll(new RegExp(name + '\\s*[=:]\\s*["\']?([^"\';\\s>]+)', 'g'))].map(
        (m) => m[1],
      ),
    )
  odd('the size', (svg) => [`${svg.width}x${svg.height}`])
  odd('stroke-width', values('stroke-width'))
  odd('stroke-linecap', values('stroke-linecap'))
  odd('stroke-linejoin', values('stroke-linejoin'))
  await inBrowser(async (tab) => {
    const room = []
    for (const svg of list) {
      readText(svg)
      const m = await tab.run(measure, svg)
      if (!m) note(`${svg.name}: nothing is visible.`)
      else room.push([svg.name, Math.max(m.box[2] - m.box[0], m.box[3] - m.box[1])])
    }
    const middle = room.map((r) => r[1]).sort((a, b) => a - b)[room.length >> 1]
    for (const [name, size] of room)
      if (Math.abs(size - middle) > 0.14)
        note(`${name}: looks ${size > middle ? 'larger' : 'smaller'} than the others.`)
    await shootPage(tab, await tab.run(showIcons, list), options.out || path.join(dir, 'sheet.png'))
  })
  finish('One style. Now open the picture.')
}

async function letters() {
  const text = files.join(' '),
    size = Number(options.size ?? 200),
    spacing = Number(options.spacing ?? 0)
  if (!text || !options.font)
    fail('Use it like this: letters "Name" --font C:/Windows/Fonts/georgiab.ttf')
  if (!fs.existsSync(options.font)) fail('There is no font at ' + options.font)
  if (!(size > 0) || Number.isNaN(spacing)) fail('--size and --spacing are numbers.')
  const font = readFont(options.font, Number(options.face ?? 0))
  const all = [...text]
  // The browser knows how close two letters stand, which is spread over several tables of the font.
  const starts = await inBrowser((tab) =>
    tab.run(
      `async (text, data, size) => {
        const face = new FontFace('own', Uint8Array.from(atob(data), (c) => c.charCodeAt(0)))
        document.fonts.add(await face.load())
        const ctx = document.createElement('canvas').getContext('2d')
        ctx.font = size + 'px own'
        ctx.fontVariantLigatures = 'none'
        const all = [...text]
        return [...all.map((_, i) => ctx.measureText(all.slice(0, i + 1).join('')).width - ctx.measureText(all[i]).width), ctx.measureText(text).width]
      }`,
      text,
      fs.readFileSync(options.font).toString('base64'),
      size,
    ),
  ).catch(() => fail('The browser cannot load this font. Take a single font that ends in .ttf.'))
  const scale = size / font.units
  let d = ''
  all.forEach((c, i) => {
    if (!c.trim()) return
    const lines = font.glyph(c)
    if (!lines) return note(`The font has no "${c}".`)
    d += toPath(lines, starts[i] + i * spacing, size, scale)
  })
  const ys = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])])
  const [l, t, r, b] = [
    Math.floor(Math.min(...ys.map((p) => p[0]))),
    Math.floor(Math.min(...ys.map((p) => p[1]))),
    Math.ceil(Math.max(...ys.map((p) => p[0]))),
    Math.ceil(Math.max(...ys.map((p) => p[1]))),
  ]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${l} ${t} ${r - l} ${b - t}"><path d="${d}"/></svg>\n`
  options.out ? write(options.out, svg) : console.log(svg)
  console.error(`The line on which the letters stand is y = ${size}.`)
  report()
}

/** A Windows icon file with pictures of several sizes. */
function ico(list) {
  const head = Buffer.alloc(6 + list.length * 16)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(list.length, 4)
  let at = head.length
  list.forEach(({ size, data }, i) => {
    const p = 6 + i * 16
    head[p] = head[p + 1] = size % 256
    head.writeUInt16LE(1, p + 4)
    head.writeUInt16LE(32, p + 6)
    head.writeUInt32LE(data.length, p + 8)
    head.writeUInt32LE(at, p + 12)
    at += data.length
  })
  return Buffer.concat([head, ...list.map((x) => x.data)])
}
async function kit() {
  const svg = read(files[0]),
    name = options.name || svg.name,
    out = path.resolve(options.out || path.join(path.dirname(svg.file), 'web'))
  if (options.background && !/^#[0-9a-f]{6}$/i.test(options.background))
    fail('--background looks like #1b2a38.')
  if (svg.width !== svg.height) fail('Icons are square. Give it the sign alone, with a square viewBox.')
  await inBrowser(async (tab) => {
    readText(svg)
    const m = await tab.run(measure, svg)
    judge(svg, m)
    const back = backFor(m)
    const draw = async (size, part, color) =>
      Buffer.from(
        await tab.run(
          `async (svg, size, part, color) => { ${page}
            return (await paint(svg, size, size, part, color)).toDataURL().split(',')[1] }`,
          svg,
          size,
          part,
          color,
        ),
        'base64',
      )
    // The picture can fill its own square already. Then it needs no room around it.
    const closed = m.full > 0.75
    write(path.join(out, 'favicon.svg'), svg.text)
    const small = []
    for (const size of [16, 32, 48]) small.push({ size, data: await draw(size, 1, null) })
    write(path.join(out, 'favicon.ico'), ico(small))
    write(path.join(out, 'apple-touch-icon.png'), await draw(180, closed ? 1 : 0.72, back))
    write(path.join(out, 'icon-192.png'), await draw(192, 1, null))
    write(path.join(out, 'icon-512.png'), await draw(512, 1, null))
    write(path.join(out, 'icon-maskable-512.png'), await draw(512, closed ? 0.8 : 0.6, back))
    write(path.join(out, 'logo-2048.png'), await draw(2048, 1, null))
    const icon = (src, sizes, purpose) => ({
      src,
      sizes,
      type: 'image/png',
      ...(purpose && { purpose }),
    })
    const manifest = {
      name,
      short_name: name.length > 12 ? name.slice(0, 12).trim() : name,
      icons: [
        icon('icon-192.png', '192x192'),
        icon('icon-512.png', '512x512'),
        icon('icon-maskable-512.png', '512x512', 'maskable'),
      ],
      theme_color: back,
      background_color: back,
      display: 'standalone',
    }
    write(path.join(out, 'site.webmanifest'), JSON.stringify(manifest, null, 2) + '\n')
    write(
      path.join(out, 'head.html'),
      `<!-- Put these lines into <head>. The paths are for files in the root folder of the website. -->
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
`,
    )
    const shown = await tab.run(showLogos, [{ ...svg, title: name, background: back }], look)
    write(path.join(out, 'preview.html'), shown.html)
    console.log('Open it in a browser: ' + pathToFileURL(path.join(out, 'preview.html')).href)
  })
  report()
}

const commands = { check, sheet, icons, letters, kit }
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
