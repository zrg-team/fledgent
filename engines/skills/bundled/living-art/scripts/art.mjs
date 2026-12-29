#!/usr/bin/env node
/*
Pictures made by rules and chance: one HTML file for each piece, which works by double click. With a
number for each variant, sliders, and files for print, plotter and video. Needs Node.js 22 or later
and Chrome or Edge, nothing else.

  art.mjs new NAME --kind canvas|shader|lines [--size 1000x1250]   a piece to start from, in art/NAME
  art.mjs check DIR                      errors, empty pictures, chance that is not seeded, speed
  art.mjs look DIR                       six variants on one sheet, to look at
      --seeds 7,12,40                    these ones, or --seeds 12 for twelve new ones
      --seed 7                           one large picture
      --vary NAME                        one slider from its lowest to its highest value
      --moments                          eight moments of the loop
      --page                             the piece on its wall, on a desk and on a phone
  art.mjs export DIR [--seed 7]          the final files, in DIR/out: PNG, and SVG for a plotter
      --width 6000                       points across, for the PNG or the film
      --film [--fps 30]                  one round of the loop as MP4 without a visible seam
  With look and export: --set NAME=2,OTHER=0.5 sets the sliders.
*/
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import vm from 'node:vm'
import { fail, note, notes, openBrowser, report, sheet, text64 } from './browser.mjs'

/** Ends with a message. The browser is closed first, see the end of this file. */
const stop = (text) => {
  throw Error(text)
}
let running

const here = import.meta.dirname
const [command, target, ...rest] = process.argv.slice(2)
const flag = (name) => rest.includes('--' + name)
function option(name, fallback) {
  const i = rest.indexOf('--' + name)
  if (i < 0) return fallback
  if (rest[i + 1] === undefined || rest[i + 1].startsWith('--')) stop(`--${name} needs a value.`)
  return rest[i + 1]
}
function number(name, fallback, from, to) {
  const text = option(name)
  if (text === undefined) return fallback
  const n = Number(text)
  if (!Number.isInteger(n) || n < from || n > to)
    stop(`--${name} is a whole number from ${from} to ${to}.`)
  return n
}
const nearby = (file) => path.relative('.', file)
const seconds = (ms) => (ms / 1000).toFixed(ms < 950 ? 2 : 1) + ' s'
const marker =
  '    <!-- The tools of living-art. The script writes them again, so change nothing below. -->\n'
const templates = ['canvas', 'shader', 'lines']
const template = (kind) => fs.readFileSync(path.join(here, `template-${kind}.html`), 'utf8')

/** The piece as it was written, without the tools at its end. */
const own = (html) => {
  const i = html.indexOf(marker.trim())
  return i < 0 ? html.replace(/\s*<\/body>\s*<\/html>\s*$/i, '\n') : html.slice(0, i).trimEnd() + '\n'
}
/** The tools without their remarks: shorter, and nobody is tempted to work there. */
const kit = () => {
  const [, head, body] = /^(\/\*[\s\S]*?\*\/\n)([\s\S]*)$/.exec(
    fs.readFileSync(path.join(here, 'kit.js'), 'utf8'),
  )
  return head + body.replace(/^[ \t]*(?:\/\*[\s\S]*?\*\/|\/\/.*)\n/gm, '').replace(/^\s+/gm, '')
}
const withKit = (html) =>
  `${own(html)}${marker}    <script>\n${kit()}    </script>\n  </body>\n</html>\n`

function save(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, data)
  return file
}

function create() {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(target ?? '')) stop('Give it a name such as dry-garden.')
  const kind = option('kind')
  if (!templates.includes(kind))
    stop(
      '--kind is canvas (painting), shader (light and movement, every point computed) or lines (for a pen plotter).',
    )
  const size = option('size')
  if (size !== undefined && !/^[1-9]\d{1,4}x[1-9]\d{1,4}$/.test(size))
    stop('--size looks like 1000x1250. For lines it counts in millimetres, such as 210x297.')
  const file = path.resolve('art', target, 'index.html')
  if (fs.existsSync(file)) stop(nearby(file) + ' is there already.')
  let html = template(kind).replaceAll('{name}', target)
  if (size) html = html.replace(/size: \[.*?\]/, `size: [${size.replace('x', ', ')}]`)
  save(file, withKit(html))
  console.log(`Made ${nearby(file)}`)
  console.log('Next: write the piece at the top of this file. The picture in it is only a sample.')
}

// ---------------------------------------------------------------- opening a piece

function folder() {
  if (!target || target.startsWith('--'))
    stop('Name the folder of the piece, for example art/dry-garden.')
  const at = path.resolve(target),
    file = at.endsWith('.html') ? at : path.join(at, 'index.html')
  if (!fs.existsSync(file)) stop('There is no index.html in ' + at)
  return file
}

/** Reads the piece without running it: writing mistakes, and what makes a piece unreliable. */
function read(file) {
  const html = fs.readFileSync(file, 'utf8'),
    source = own(html),
    line = (i) => source.slice(0, i).split('\n').length
  const scripts = [...source.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
  if (!scripts.some((s) => s[1].includes('window.piece')))
    stop(nearby(file) + ' has no script with window.piece = { ... }. Start from "art.mjs new".')
  for (const s of scripts)
    try {
      new vm.Script(s[1], { filename: 'piece', lineOffset: line(s.index + s[0].indexOf(s[1])) - 1 })
    } catch (e) {
      const at = /piece:(\d+)/.exec(e.stack)?.[1]
      stop(`${nearby(file)}, line ${at}: ${e.message}\n  ${source.split('\n')[at - 1]?.trim() ?? ''}`)
    }
  const bare = source.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, (x) => x.replace(/[^\n]/g, ' '))
  const rules = [
    [/Math\.random\b/g, 'Math.random gives another picture each time. Use random() of the piece.'],
    [/\bDate\b|performance\.now/g, 'The time of the day changes the picture. Use t and loop.'],
    [
      /(?:src|href|url|fetch|import)\s*[=(:]\s*["'`]?\s*(?:https?:)?\/\//gi,
      'This loads something from the net. A piece is one file.',
    ],
    [/<script[^>]*\bsrc=/gi, 'This loads a script. A piece is one file.'],
  ]
  for (const [rule, text] of rules)
    for (const m of bare.matchAll(rule)) note(`line ${line(m.index)}: ${text}`)
  const kind = /kind:\s*['"](\w+)/.exec(source)?.[1]
  const plain = (x) => /draw\(|code:/.test(x) && x.slice(x.search(/\*?draw\(|code:/)).replace(/\s/g, '')
  if (templates.includes(kind) && plain(own(template(kind))) === plain(source))
    note('This is still the sample of the template. Draw something of your own.')
  save(file, withKit(html))
  const i = source.search(/code:\s*(?:\/\*.*?\*\/\s*)?`/)
  return { source, codeLine: i < 0 ? 1 : line(source.indexOf('`', i)) }
}

/** Names the line in the file for an error in the piece. */
function explain(e, { source, codeLine }) {
  const text = String(e.message ?? e),
    lines = source.split('\n'),
    show = (n) => `line ${n}: ${lines[n - 1]?.trim() ?? ''}`
  if (/The shader has an error/.test(text))
    return [...text.matchAll(/ERROR: \d+:(\d+): ([^\n]+)/g)]
      .slice(0, 6)
      .map((m) => `${m[2].trim()}\n  ${show(codeLine + Number(m[1]) - 1)}`)
      .join('\n')
      .replace(/^$/, text)
  const at = [...text.matchAll(/index\.html[^:\n]*:(\d+):\d+/g)]
    .map((m) => Number(m[1]))
    .find((n) => n <= lines.length)
  return text.split('\n')[0].replace(/^Uncaught /, '') + (at ? '\n  ' + show(at) : '')
}

async function open() {
  const file = folder(),
    known = read(file),
    browser = (running = await openBrowser()),
    url = pathToFileURL(file).href,
    tab = await browser.tab(url + '#plain', 1000, 800)
  const info = await tab.run('() => window.artwork?.info')
  if (!info) {
    report()
    stop('The piece does not start.')
  }
  if (!['canvas', 'shader', 'lines'].includes(info.kind)) stop('kind is "canvas", "shader" or "lines".')
  if (!(info.size?.[0] > 0 && info.size?.[1] > 0)) stop('size looks like [1000, 1250].')
  /** Runs one of the tools of the page and explains what goes wrong. */
  const ask = async (code, ...args) => {
    try {
      return await tab.run(code, ...args)
    } catch (e) {
      report()
      stop('The piece stops.\n' + explain(e, known))
    }
  }
  const dir = path.dirname(file),
    name = path.basename(dir)
  return { file, dir, name, url, browser, tab, info, ask }
}

/** The sliders from --set. */
function sliders(info) {
  const out = {},
    text = option('set')
  for (const part of text?.split(',') ?? []) {
    const [key, value] = part.split('='),
      s = info.sliders[key]
    if (!s)
      stop(
        `There is no slider "${key}". ${Object.keys(info.sliders).length ? 'There are: ' + Object.keys(info.sliders).join(', ') : 'The piece has none.'}`,
      )
    const n = Number(value)
    if (value === undefined || value === '' || !Number.isFinite(n))
      stop('--set looks like flow=0.5,gap=3.')
    if (n < s.min || n > s.max) stop(`${key} goes from ${s.min} to ${s.max}.`)
    out[key] = n
  }
  return out
}

// ---------------------------------------------------------------- check

const apart = (a, b) =>
  a.small.reduce((n, x, i) => n + Math.abs(x - b.small[i]), 0) / a.small.length / 255

async function check() {
  const piece = await open(),
    { info, browser, ask, tab } = piece,
    lines = info.kind === 'lines'
  const wide = info.size[0] > info.size[1] ? 640 : 480
  const measure = (o) => ask('(o) => artwork.measure(o)', { width: wide, sliders: {}, fine: 1, ...o })
  // From now on a call of Math.random is noticed, wherever it hides.
  await ask(`() => {
    const real = Math.random
    window.wild = 0
    Math.random = () => (window.wild++, real())
  }`)
  console.log(
    `${info.title || '(no title)'}: ${info.kind}, ${info.size.join(' x ')}${lines ? ' mm' : ''}, ${Object.keys(info.sliders).length} sliders${info.loop ? `, loop of ${info.loop} s` : ''}`,
  )
  if (!info.title) note('The piece has no title.')

  const seeds = [info.seed, ...[11, 222, 3333, 44444].filter((x) => x !== info.seed)],
    made = []
  for (const seed of seeds) made.push(await measure({ seed }))
  // The same fault in several seeds is one line, not five.
  const faults = new Map()
  made.forEach((m, i) => {
    const say = (key, text) =>
      (faults.get(key) ?? faults.set(key, { text, at: [] }).get(key)).at.push(seeds[i])
    if (m.clear > 0.001) say('clear', 'parts of the picture are transparent. Fill the ground first.')
    if (lines) {
      if (m.count < 15) say('few', `only ${m.count} lines.`)
      if (m.outside > 0.35)
        say('outside', `${Math.round(m.outside * 100)}% of the lines fall outside of the margin.`)
      if (m.tiny > m.count * 0.2)
        say(
          'tiny',
          `${m.tiny} lines are shorter than half a millimetre. A plotter only makes dots of them.`,
        )
      if (m.soaked > 12)
        say(
          'soaked',
          `at ${m.soaked} places the pen draws again and again on the same square millimetre. Paper tears there. Leave out lines.`,
        )
    } else {
      if (m.most > 0.97)
        say('empty', `the picture is nearly empty, ${Math.round(m.most * 100)}% has one colour.`)
      else if (m.spread < 0.03) say('flat', 'the picture is nearly flat: no light, no dark.')
    }
  })
  for (const { text, at } of faults.values())
    note(`${at.length === seeds.length ? 'every seed' : 'seed ' + at.join(', ')}: ${text}`)
  const again = await measure({ seed: seeds[0] })
  if (again.sum !== made[0].sum)
    note(
      `Seed ${seeds[0]} gives another picture the second time. Something is kept from one drawing to the next, or chance is not seeded.`,
    )
  if (await ask('() => window.wild'))
    note('Math.random is used while drawing. Use random() of the piece.')
  const near = made.slice(1).filter((m) => apart(m, made[0]) < 0.004).length
  if (near)
    note(
      `${near} of 4 other seeds look nearly the same as seed ${seeds[0]}. Let chance decide more than details.`,
    )

  // The same picture in small and in large: the units of the piece, not points of the screen.
  const [small, large] = [
      await measure({ seed: seeds[0], width: 240 }),
      await measure({ seed: seeds[0], width: 1000 }),
    ],
    drift = apart(small, large)
  if (drift > (lines ? 0.05 : 0.025))
    note(
      `The picture changes with its size (${(drift * 100).toFixed(1)}%). Something counts in points instead of the units of the piece: a filter, a shadow, ctx.canvas.width.`,
    )

  for (const [name, s] of Object.entries(info.sliders)) {
    if (!(s.min < s.max && s.value >= s.min && s.value <= s.max)) {
      note(`The slider "${name}" needs min, max and a value between them.`)
      continue
    }
    const ends = []
    for (const value of [s.min, s.max]) {
      const m = await measure({ seed: seeds[0], sliders: { [name]: value } })
      ends.push(m)
      if (lines ? m.count < 5 : m.most > 0.985)
        note(`The slider "${name}" at ${value} leaves an empty picture.`)
      if (m.ms > 12000) note(`The slider "${name}" at ${value} takes ${seconds(m.ms)}.`)
    }
    if (
      lines
        ? ends.every((m) => m.sum === made[0].sum)
        : Math.max(apart(ends[0], made[0]), apart(ends[1], made[0])) < 0.002
    )
      note(`The slider "${name}" changes nothing that one can see.`)
  }

  if (info.loop) {
    const n = Math.max(24, Math.round(info.loop * 12)),
      at = (t) => measure({ seed: seeds[0], t, width: 320 })
    const [a, b, last, half] = [await at(0), await at(1 / n), await at(1 - 1 / n), await at(0.5)],
      step = apart(a, b),
      seam = apart(last, a)
    if (Math.max(step, apart(a, half)) < 0.002) note('The piece has a loop, but nothing moves.')
    else if (seam > step * 2.5 + 0.002)
      note(
        `The loop jumps at its end: ${(seam * 100).toFixed(1)}% change instead of ${(step * 100).toFixed(1)}%. Use loop(), noise.loop() or whole turns of t.`,
      )
    if (step > 0.05) note('The piece moves very fast. A calm loop changes less from picture to picture.')
  }

  const usual = made.slice(1).map((m) => m.ms)
  const slowest = Math.max(...usual, large.ms)
  if (lines) {
    const m = made[0]
    console.log(
      `${m.count} lines, ${m.metres.toFixed(1)} m of ink, about ${Math.round(m.minutes)} minutes on a plotter`,
    )
    if (m.minutes > 240)
      note(
        `A plotter needs about ${(m.minutes / 60).toFixed(1)} hours. Fewer lines or fewer lifts are kinder.`,
      )
  }
  if (info.kind === 'shader') {
    const each = (large.ms / (1000 * ((1000 * info.size[1]) / info.size[0]))) * 1e6
    console.log(
      `One picture of 1000 points across takes ${seconds(large.ms)} without a graphics card, ${Math.round(each)} ns for each point. A graphics card is much faster.`,
    )
    if (info.loop && each > 1500)
      note(
        `Heavy for a moving piece (${Math.round(each)} ns for each point, better under 1500). Fewer octaves, fewer steps.`,
      )
  } else console.log(`Drawing takes ${seconds(slowest)} at most`)
  if (info.kind !== 'shader' && info.loop && slowest > 60)
    note(`Each picture takes ${seconds(slowest)}. For a moving piece it has to stay under 0.03 s.`)
  else if (info.kind !== 'shader' && slowest > 8000)
    note(`Drawing takes ${seconds(slowest)}. People wait three seconds, not more.`)

  // The page itself, on a desk and on a phone.
  for (const [w, h, name] of [
    [1366, 768, 'on a desk'],
    [390, 844, 'on a phone'],
  ]) {
    const view = await browser.tab(piece.url, w, h)
    const seen = await view.run(`async () => {
      await new Promise((ok) => setTimeout(ok, 700))
      const r = document.querySelector('.piece')?.getBoundingClientRect()
      return { wrong: document.querySelector('.wrong')?.textContent, across: document.documentElement.scrollWidth,
        piece: r && [r.left, r.top, r.right, r.bottom] }
    }`)
    if (seen.wrong) note(`${name}: ${seen.wrong}`)
    else if (seen.across > w + 1) note(`${name}: the page is wider than the screen.`)
    else if (!seen.piece || seen.piece[2] > w + 1 || seen.piece[3] > h + 1)
      note(`${name}: the picture does not fit on the screen.`)
  }
  await tab.run('() => 1')
  await browser.close()
  report()
  if (!notes.length) console.log('No problems found. Now look at the pictures.')
}

// ---------------------------------------------------------------- look

const bytes = `async (o) => (${text64})(await artwork.jpeg(o))`

async function look() {
  const piece = await open(),
    { info, browser, ask, dir, url } = piece,
    set = sliders(info),
    seed = number('seed', info.seed, 0, 999999999)
  const out = path.join(dir, 'look'),
    list = []
  const [w, h] = info.size,
    shape = w / h
  if (flag('page')) {
    for (const [name, x, y] of [
      ['desk', 1366, 768],
      ['phone', 390, 844],
    ]) {
      const hash = '#' + new URLSearchParams({ seed, ...set }),
        tab = await browser.tab(url + hash, x, y)
      await tab.run(`() => new Promise((ok) => setTimeout(ok, ${info.kind === 'lines' ? 6000 : 4000}))`)
      await tab.call('Emulation.setDeviceMetricsOverride', {
        width: x,
        height: y,
        deviceScaleFactor: 1,
        mobile: false,
      })
      console.log(nearby(save(path.join(out, name + '.png'), Buffer.from(await tab.shoot(), 'base64'))))
    }
  } else if (flag('seed')) {
    const wide = Math.round(shape > 1 ? 1500 : 1500 * shape)
    const data = await ask(bytes, { seed, sliders: set, width: wide, t: 0, fine: 2 })
    console.log(nearby(save(path.join(out, `seed-${seed}.jpg`), Buffer.from(data, 'base64'))))
  } else {
    const vary = option('vary')
    if (vary !== undefined) {
      const s = info.sliders[vary]
      if (!s)
        stop(
          `There is no slider "${vary}". There are: ${Object.keys(info.sliders).join(', ') || 'none'}`,
        )
      for (let i = 0; i < 6; i++) {
        const value = Number((s.min + ((s.max - s.min) * i) / 5).toFixed(3))
        list.push({ name: `${vary} ${value}`, o: { seed, sliders: { ...set, [vary]: value } } })
      }
    } else if (flag('moments')) {
      if (!info.loop) stop('This piece has no loop.')
      for (let i = 0; i < 8; i++)
        list.push({ name: ((info.loop * i) / 8).toFixed(1) + ' s', o: { seed, sliders: set, t: i / 8 } })
    } else {
      const text = option('seeds', '6')
      let seeds = text.split(',').map(Number)
      if (seeds.some((x) => !Number.isInteger(x) || x < 0))
        stop('--seeds looks like 7,12,40 or like 12.')
      if (seeds.length === 1) {
        if (seeds[0] < 1 || seeds[0] > 24) stop('--seeds with one number is how many, from 1 to 24.')
        seeds = Array.from({ length: seeds[0] }, (_, i) =>
          i ? 1 + ((i * 7919 + info.seed * 31) % 99999) : info.seed,
        )
      }
      for (const x of seeds.slice(0, 24)) list.push({ name: 'seed ' + x, o: { seed: x, sliders: set } })
    }
    const many = list.length,
      columns = shape > 1.3 ? (many > 6 ? 3 : 2) : many > 12 ? 6 : many > 6 ? 4 : 3,
      wide = Math.round(Math.min(1900 / columns, 620))
    const shots = []
    for (const { name, o } of list)
      shots.push({ name, data: await ask(bytes, { ...o, width: Math.round(wide * 1.5), fine: 1 }) })
    const data = await ask(sheet, shots, w, h, columns, wide)
    console.log(nearby(save(path.join(out, 'sheet.png'), Buffer.from(data, 'base64'))))
  }
  await browser.close()
  report()
}

// ---------------------------------------------------------------- the files

async function finish() {
  const piece = await open(),
    { info, browser, ask, tab, dir, name } = piece,
    set = sliders(info),
    seed = number('seed', info.seed, 0, 999999999),
    film = flag('film')
  if (film && !info.loop) stop('This piece has no loop. Give it loop: 12 and let it move with t.')
  const [w, h] = info.size,
    long = film ? 0 : 5000,
    wide = number(
      'width',
      film ? 1080 : Math.round(w >= h ? long : (long * w) / h),
      100,
      film ? 2160 : 14000,
    )
  if (!film && (wide * wide * h) / w > 2.6e8)
    stop(
      `${wide} points across are too many for a browser. The limit is about ${Math.floor(Math.sqrt((2.6e8 * w) / h) / 100) * 100}.`,
    )
  const fps = number('fps', 30, 12, 60)
  if (film) {
    // This browser runs without a graphics card, so a film takes its time. People should know before.
    const each = await ask(
      `(o) => { const from = performance.now(); for (let i = 1; i < 4; i++) artwork.measure({ ...o, t: i / 4 }); return (performance.now() - from) / 3 }`,
      { seed, sliders: set, width: wide, fine: 1 },
    )
    const count = Math.round(info.loop * fps),
      total = (count * each) / 60000
    console.log(
      `${count} pictures, about ${total < 1 ? 'one minute' : Math.ceil(total) + ' minutes'}.${total > 1.5 ? ' Quicker: --width 720, --fps 24, or the Film button on the page, which uses the graphics card.' : ''}`,
    )
  }
  const out = path.join(dir, 'out')
  const make = async (what) => {
    const started = Date.now()
    let told = 0
    const watch = setInterval(async () => {
      const part = Math.floor(((await tab.run('() => artwork.part ?? 0').catch(() => 0)) ?? 0) * 4)
      if (part > told && part < 4) console.log(`${(told = part) * 25}%`)
    }, 1500)
    const length = await ask('(what, o) => artwork.make(what, o)', what, {
      seed,
      sliders: set,
      width: wide,
      t: 0,
    })
    clearInterval(watch)
    const parts = []
    for (let at = 0; at < length; at += 3e6)
      parts.push(
        Buffer.from(
          await tab.run(`(a, b) => (${text64})(artwork.take(a, b))`, at, Math.min(length, at + 3e6)),
          'base64',
        ),
      )
    const file = save(path.join(out, `${name}-${seed}.${what}`), Buffer.concat(parts))
    return {
      file,
      facts: `${(length / 1024 / 1024).toFixed(1)} MB, took ${seconds(Date.now() - started)}`,
    }
  }
  if (film) {
    const { file, facts } = await make('mp4')
    // The finished file is opened again and compared with the piece.
    const proof = await tab.run(
      `async (src) => {
        const film = document.createElement('video')
        film.muted = true
        film.src = src
        await new Promise((ok, no) => { film.onloadeddata = ok; film.onerror = () => no(Error('The finished film does not play: ' + film.error?.message)) })
        const canvas = new OffscreenCanvas(film.videoWidth, film.videoHeight), ctx = canvas.getContext('2d'), list = []
        for (const part of [0, 0.25, 0.5, 0.75, 0.999]) {
          film.currentTime = part * film.duration
          await new Promise((ok) => (film.onseeked = ok))
          ctx.drawImage(film, 0, 0)
          const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })
          list.push({ name: film.currentTime.toFixed(1) + ' s', data: (${text64})(new Uint8Array(await blob.arrayBuffer())) })
        }
        return { list, width: film.videoWidth, height: film.videoHeight, length: film.duration }
      }`,
      pathToFileURL(file).href,
    )
    if (Math.abs(proof.length - info.loop) > 0.1)
      stop(`The film has ${proof.length} s, expected ${info.loop} s.`)
    const data = await tab.run(sheet, proof.list, proof.width, proof.height, 5, 360)
    console.log(
      `${nearby(file)}  ${proof.width}x${proof.height}, ${proof.length.toFixed(1)} s, ${facts}`,
    )
    console.log(
      nearby(save(path.join(dir, 'look', 'film.png'), Buffer.from(data, 'base64'))) +
        '  pictures from the finished film',
    )
  } else {
    const { file, facts } = await make('png'),
      tall = Math.round((wide * h) / w),
      dpi = info.kind === 'lines' ? wide / (w / 25.4) : 300
    console.log(
      `${nearby(file)}  ${wide}x${tall}, ${((wide / dpi) * 2.54).toFixed(0)} x ${((tall / dpi) * 2.54).toFixed(0)} cm at ${Math.round(dpi)} dpi, ${facts}`,
    )
    if (info.kind === 'lines') {
      const { file, facts } = await make('svg')
      console.log(
        `${nearby(file)}  ${w} x ${h} mm, ${info.pens.length} ${info.pens.length > 1 ? 'pens, one layer each' : 'pen'}, ${facts}`,
      )
    }
  }
  await browser.close()
  report()
}

const commands = { new: create, check, look, export: finish }
if (!commands[command]) {
  console.log(fs.readFileSync(import.meta.filename, 'utf8').match(/\/\*([\s\S]*?)\*\//)[1])
  process.exit(command ? 1 : 0)
}
try {
  await commands[command]()
} catch (e) {
  await running?.close().catch(() => {})
  fail(e.message)
}
process.exit(0)
