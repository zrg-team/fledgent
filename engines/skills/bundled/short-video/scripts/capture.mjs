#!/usr/bin/env node
/*
 * Takes sharp pictures of a website or an app for a film, and writes down where every button,
 * heading and card stands, with the colours and fonts. Needs Node.js 22 and Chrome or Edge.
 *
 *   capture.mjs URL --to videos/NAME/shots     the first screen, the page in parts, its sections, phone
 *
 *   --name typed        one more screen under this name, usually together with --do or --at
 *   --do "click #save"  a step before the picture; may be given several times, see below
 *   --at "#app"         scrolls until this element is at the top
 *   --pick ".card"      cuts single elements out, with their round corners and nothing around them
 *   --hide ".chat"      hides more in our copy
 *   --size 1440x900     the window        --phone  the width of a phone        --dark  dark colours
 *   --fonts             saves the fonts of the page (only for your own site or free fonts)
 *
 * Steps: click SELECTOR | click "Text on it" | type SELECTOR = words | press Enter | hover SELECTOR |
 *        scroll SELECTOR | wait 1.5
 * URL can be an address, localhost:5173 or a file.html. The pictures have twice the usual sharpness.
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { fail, note, notes, openBrowser, report, sheet } from './browser.mjs'

const args = process.argv.slice(2)
const known = ['to', 'name', 'do', 'at', 'pick', 'hide', 'size', 'phone', 'dark', 'fonts']
const all = (name) => args.flatMap((x, i) => (x === '--' + name ? [args[i + 1] ?? ''] : []))
const option = (name, fallback) => all(name).at(-1) ?? fallback
const has = (name) => args.includes('--' + name)
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))

if (!args[0] || args[0].startsWith('--')) {
  const text = fs.readFileSync(import.meta.filename, 'utf8').match(/\/\*([\s\S]*?)\*\//)[1]
  console.log(text.replace(/^ \* ?/gm, ''))
  process.exit(args.length ? 1 : 0)
}
for (const x of args)
  if (x.startsWith('--') && !known.includes(x.slice(2)))
    fail(`${x} is not an option. Start without anything to see all.`)
const url = address(args[0])
const out = path.resolve(option('to') || fail('Say where the pictures go: --to videos/NAME/shots'))
const [width, height] = has('phone') ? [390, 844] : option('size', '1440x900').split('x').map(Number)
if (!(width >= 300 && height >= 300)) fail('--size looks like 1440x900.')
const scale = has('phone') ? 3 : 2
const steps = all('do').map(parse)
const one = has('name') || has('do') || has('at') || has('phone')
const name = option('name', has('phone') ? 'phone' : has('do') || has('at') ? 'screen' : 'first')
if (!/^[a-z][a-z0-9-]*$/.test(name)) fail('--name is a short word such as typed.')

function address(text) {
  if (/^(https?|file):/i.test(text)) return text
  if (/^(localhost|127\.|\[::1\])/i.test(text)) return 'http://' + text
  const site = /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?\//i.test(text)
  if (fs.existsSync(text) || (/\.html?$/i.test(text) && !site)) {
    let file = path.resolve(text)
    if (fs.existsSync(path.join(file, 'index.html'))) file = path.join(file, 'index.html')
    if (!fs.existsSync(file)) fail('There is no file ' + file)
    return pathToFileURL(file).href
  }
  return 'https://' + text
}
function parse(text) {
  const [, verb, rest] = text.trim().match(/^(\w+)\s*(.*)$/s) ?? []
  if (!['click', 'type', 'press', 'hover', 'scroll', 'wait'].includes(verb))
    fail(`--do "${text}": a step starts with click, type, press, hover, scroll or wait.`)
  if (!rest) fail(`--do "${text}": the step needs one more word.`)
  if (verb !== 'type') return { verb, target: rest, text }
  const at = rest.indexOf(' = ')
  if (at < 0) fail(`--do "${text}": write it as: type #field = the words`)
  return { verb, target: rest.slice(0, at), words: rest.slice(at + 3), text }
}

// ---------------------------------------------------------------- functions that run in the page

/** Hides notices about cookies and chat bubbles in our copy. Nothing is accepted or refused. */
const hideNotices = `(more) => {
  const known = '#onetrust-consent-sdk,#CybotCookiebotDialog,#CybotCookiebotDialogBodyUnderlay,#usercentrics-root,#usercentrics-cmp-ui,#didomi-host,.qc-cmp2-container,[id^=sp_message_container],.osano-cm-window,#truste-consent-track,#hs-eu-cookie-confirmation,.cc-window,.cky-consent-container,#CookieConsent,#cookiescript_injected,.iubenda-cs-container,#axeptio_overlay,#cmpbox,.klaro,#tarteaucitronRoot'
  const chats = '#intercom-container,.intercom-lightweight-app,#hubspot-messages-iframe-container,.crisp-client,#drift-widget-container,#fc_frame,iframe[title*=chat i]'
  const found = []
  const hide = (el, why) => {
    if (getComputedStyle(el).display === 'none') return
    el.style.setProperty('display', 'none', 'important')
    found.push(why)
  }
  for (const el of document.querySelectorAll(known)) hide(el, 'cookies')
  for (const el of document.querySelectorAll(chats)) hide(el, 'chat')
  if (more) for (const el of document.querySelectorAll(more)) hide(el, 'asked')
  for (const el of document.querySelectorAll('body *')) {
    const style = getComputedStyle(el)
    const floats = style.position === 'fixed' || style.position === 'sticky'
    if (!floats && el.tagName !== 'DIALOG' && el.getAttribute('role') !== 'dialog') continue
    if (style.display === 'none' || el.closest('header, nav')) continue
    const text = el.innerText ?? '', named = /cookie|consent|gdpr/i.test(el.id + ' ' + el.className)
    const about = /cookie|consent|datenschutz|confidentialité/i.test(text)
    if (text.length < 1500 && (named || about) && el.querySelector('button, a, [role=button]')) hide(el, 'cookies')
  }
  if (found.length) for (const el of [document.documentElement, document.body])
    if (/hidden|clip/.test(getComputedStyle(el).overflowY)) el.style.setProperty('overflow', 'visible', 'important')
  return found
}`
/** Goes through the whole page once, so that late pictures load and effects on scrolling have run. */
const wake = `async (screens) => {
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))
  for (const img of document.images) img.loading = 'eager'
  const end = Math.min(document.documentElement.scrollHeight, innerHeight * screens)
  for (let y = 0; y < end; y += innerHeight * 0.7) {
    scrollTo({ top: y, behavior: 'instant' })
    await pause(110)
  }
  scrollTo({ top: 0, behavior: 'instant' })
  const loaded = [...document.images].map((img) => img.complete || new Promise((ok) => { img.onload = img.onerror = ok }))
  await Promise.race([Promise.all([...loaded, document.fonts.ready]), pause(6000)])
  return [...document.images].filter((img) => img.complete && !img.naturalWidth && img.offsetWidth > 20).length
}`
/** Ends every movement: what fades in is there, what repeats stands still. */
const calm = `async () => {
  if (!document.getElementById('capture-calm')) {
    const style = document.createElement('style')
    style.id = 'capture-calm'
    style.textContent = 'html{scroll-behavior:auto!important}*,*::before,*::after{caret-color:transparent!important;transition-duration:0s!important;transition-delay:0s!important}'
    document.head.append(style)
  }
  await new Promise((ok) => setTimeout(ok, 60))
  for (const a of document.getAnimations()) {
    try { a.finish() } catch { a.pause() }
  }
  for (const film of document.querySelectorAll('video')) film.pause()
  await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
}`
/** Takes bars that float over the page away, or brings them back. */
const still = `(off) => {
  if (!off) return document.getElementById('capture-still')?.remove()
  if (document.getElementById('capture-still')) return
  for (const el of document.querySelectorAll('body *')) {
    const { position } = getComputedStyle(el)
    if (position === 'fixed' || position === 'sticky') el.dataset.captureFloat = position
  }
  const style = document.createElement('style')
  style.id = 'capture-still'
  style.textContent = '[data-capture-float=fixed]{visibility:hidden!important}[data-capture-float=sticky]{position:relative!important;inset:auto!important}'
  document.head.append(style)
}`
/** Everything a film can point at inside of one area, with short names made from its text. */
const measure = `([left, top, w, h], most) => {
  const list = [], used = new Set(), seen = new Set()
  const paint = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
  const hex = (color, least = 128) => {
    paint.clearRect(0, 0, 1, 1)
    paint.fillStyle = color
    paint.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data
    return a < least ? null : '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')
  }
  /** The colour of what lies behind an element. */
  const under = (el) => {
    for (let x = el.parentElement; x; x = x.parentElement) {
      const color = hex(getComputedStyle(x).backgroundColor, 240)
      if (color) return color
    }
    return '#ffffff'
  }
  const slug = (text) => text.toLowerCase().replaceAll('đ', 'd').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 4).join('-').slice(0, 32)
  const kindOf = (el, style) => {
    const tag = el.tagName
    if (tag === 'BUTTON' || el.getAttribute('role') === 'button' || (tag === 'INPUT' && /submit|button/.test(el.type))) return 'button'
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return 'input'
    if (/^H[1-4]$/.test(tag)) return 'heading'
    if (tag === 'A') return hex(style.backgroundColor) ? 'button' : 'link'
    if (/^(IMG|VIDEO|CANVAS|PICTURE)$/i.test(tag) || (tag === 'svg' && el.clientWidth > 40)) return 'image'
    if (el.id && el.children.length) return 'area'
    const round = parseFloat(style.borderTopLeftRadius) > 3
    if (round && (hex(style.backgroundColor, 12) || parseFloat(style.borderTopWidth) > 0)) return 'card'
    if (tag === 'P' || tag === 'LI') return 'text'
  }
  for (const el of document.body.querySelectorAll('*')) {
    if (el.closest('svg') && el.tagName !== 'svg') continue
    const r = el.getBoundingClientRect()
    const box = [r.left + scrollX - left, r.top + scrollY - top, r.width, r.height].map((x) => Math.round(x * 10) / 10)
    if (box[2] < 14 || box[3] < 10 || box[0] < -2 || box[1] < -2 || box[0] + box[2] > w + 2 || box[1] + box[3] > h + 2) continue
    const style = getComputedStyle(el)
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) < 0.1) continue
    const kind = kindOf(el, style)
    if (!kind) continue
    const text = (el.value || el.innerText || el.getAttribute('aria-label') || el.alt || el.placeholder || '').trim().replace(/\\s+/g, ' ')
    const key = box.join()
    if (seen.has(key)) continue
    seen.add(key)
    const label = kind === 'area' ? el.id : kind === 'input' ? el.id || el.name || el.placeholder : text || el.id
    let id = slug(label ?? '') || kind
    if (used.has(id)) {
      let n = 2
      while (used.has(id + '-' + n)) n++
      id += '-' + n
    }
    used.add(id)
    const part = {
      id, kind, box, text: text.slice(0, 80),
      radius: Math.min(parseFloat(style.borderTopLeftRadius) || 0, box[3] / 2),
      color: hex(style.color), back: hex(style.backgroundColor), under: under(el), size: parseFloat(style.fontSize),
    }
    if (kind === 'input' && el.value) {
      // Where the typed words stand, so that a film can let them appear letter by letter.
      const ctx = new OffscreenCanvas(1, 1).getContext('2d')
      ctx.font = style.font
      part.ink = [parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth), Math.ceil(ctx.measureText(el.value).width) + 2]
    }
    list.push(part)
  }
  const order = ['button', 'input', 'heading', 'area', 'card', 'image', 'link', 'text']
  return list.map((x, i) => [x, i])
    .sort((a, b) => order.indexOf(a[0].kind) - order.indexOf(b[0].kind) || a[1] - b[1])
    .slice(0, most).map(([x]) => x)
}`
/** The colours and fonts that the page really uses, the most used first. */
const style = `() => {
  const paint = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
  const read = (color) => {
    paint.clearRect(0, 0, 1, 1)
    paint.fillStyle = color
    paint.fillRect(0, 0, 1, 1)
    return [...paint.getImageData(0, 0, 1, 1).data]
  }
  const hex = ([r, g, b]) => '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')
  const vivid = ([r, g, b, a]) => a > 200 && Math.max(r, g, b) - Math.min(r, g, b) > 70
  const backs = new Map(), inks = new Map(), strong = new Map(), fonts = { heading: new Map(), text: new Map() }
  const add = (map, key, n) => map.set(key, (map.get(key) ?? 0) + n)
  for (const el of [document.documentElement, ...document.querySelectorAll('body, body *')]) {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el), area = Math.min(r.width * r.height, 1e7)
    if (area < 60 || s.visibility === 'hidden') continue
    const back = read(s.backgroundColor)
    if (back[3] > 200) add(backs, hex(back), area)
    if (vivid(back) && el.matches('button, a, [role=button], span, i, b')) add(strong, hex(back), 40)
    const words = [...el.childNodes].filter((n) => n.nodeType === 3).reduce((n, x) => n + x.data.trim().length, 0)
    if (!words) continue
    const ink = read(s.color)
    add(inks, hex(ink), words)
    if (vivid(ink)) add(strong, hex(ink), words)
    add(fonts[/^H[1-4]$/.test(el.tagName) ? 'heading' : 'text'], s.fontWeight + ' ' + s.fontFamily, words)
  }
  const top = (map, n) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n).map(([key]) => key)
  return {
    colors: { back: top(backs, 5), ink: top(inks, 4), accent: top(strong, 4) },
    fonts: { heading: top(fonts.heading, 2), text: top(fonts.text, 2) },
  }
}`
/** The large parts of the page, from top to bottom. */
const sections = `(most) => {
  const list = [], whole = document.documentElement.scrollHeight
  const look = (el, deep) => {
    for (const x of el.children) {
      const r = x.getBoundingClientRect(), s = getComputedStyle(x)
      if (r.height < 120 || r.width < innerWidth * 0.6 || s.display === 'none') continue
      if (/fixed|sticky/.test(s.position) || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(x.tagName)) continue
      if (deep < 6 && r.height > innerHeight * 1.6 && r.height > whole * 0.5 && x.children.length) look(x, deep + 1)
      else list.push({
        box: [0, r.top + scrollY, innerWidth, Math.min(r.height, innerHeight * 2)].map(Math.round),
        text: (x.querySelector('h1, h2, h3')?.innerText ?? x.id ?? '').trim().replace(/\\s+/g, ' ').slice(0, 60),
      })
    }
  }
  look(document.body, 0)
  return list.slice(0, most)
}`

// ---------------------------------------------------------------- opening the page

/** Runs a function in the page, again if the page has just changed to another one. */
async function run(tab, code, ...more) {
  for (let i = 0; ; i++)
    try {
      return await tab.run(code, ...more)
    } catch (e) {
      if (i > 5 || !/context|navigat/i.test(e.message)) throw e
      await wait(400)
    }
}
async function settle(tab) {
  const end = Date.now() + 20000
  while (Date.now() < end && (await run(tab, '() => document.readyState')) !== 'complete')
    await wait(150)
}
async function open(browser, w, h, sharp, phone) {
  const tab = await browser.tab('about:blank', w, h)
  await tab.call('Emulation.setDeviceMetricsOverride', {
    width: w,
    height: h,
    deviceScaleFactor: sharp,
    mobile: !!phone,
  })
  await tab.call('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-color-scheme', value: has('dark') ? 'dark' : 'light' },
      { name: 'prefers-reduced-motion', value: 'reduce' },
    ],
  })
  const { errorText } = await tab.call('Page.navigate', { url })
  if (errorText) {
    const why = /REFUSED/.test(errorText)
      ? 'Nothing answers there. Start the project first, for example with npm run dev.'
      : /NOT_RESOLVED/.test(errorText)
        ? 'This address does not exist, or the computer is offline.'
        : errorText
    await browser.close()
    fail(`${url} does not open. ${why}`)
  }
  await settle(tab)
  await wait(500)
  const page = await run(
    tab,
    `() => ({ title: document.title, status: performance.getEntriesByType('navigation')[0]?.responseStatus || 200,
      words: document.body?.innerText.trim().length ?? 0, login: !!document.querySelector('input[type=password]') })`,
  )
  const wall = /^(just a moment|attention required|access denied|verify you are human)/i
  if (wall.test(page.title) || page.status === 403) {
    await browser.close()
    fail(
      `${url} refuses automatic visits. Use the project on this computer, or a page that the user saved.`,
    )
  }
  if (page.status >= 400) note(`The page answered with status ${page.status}. Is the address right?`)
  if (page.login)
    note(
      'This page asks for a password, and the browser of this script is signed in nowhere. Use the project on this computer.',
    )
  if (!page.words) note('The page has no text yet. Try --do "wait 3".')
  return { tab, title: page.title }
}
const said = new Set()
async function prepare(tab, screens) {
  const list = await run(tab, hideNotices, option('hide'))
  const count = (why) => list.filter((x) => x === why).length
  if (option('hide') && !count('asked')) note(`--hide "${option('hide')}" fits nothing on the page.`)
  const broken = await run(tab, wake, screens)
  if (broken) note(`${broken} picture(s) of the page do not load.`)
  await run(tab, calm)
  // Some notices come late.
  list.push(...(await run(tab, hideNotices, option('hide'))))
  if (count('cookies'))
    said.add(`Hid ${count('cookies')} cookie notice(s) in our copy. Nothing was accepted or refused.`)
  if (count('chat')) said.add(`Hid ${count('chat')} chat window(s) in our copy.`)
}

/** Finds an element by selector, or by the words on it, and gives its middle in the window. */
async function find(tab, target) {
  const spot = await run(
    tab,
    `(target) => {
      const words = target.match(/^["'“](.+)["'”]$/)?.[1]
      const said = (x) => (x.innerText || x.value || '').trim().toLowerCase()
      let list
      try {
        list = [...document.querySelectorAll(words ? 'button, a, [role=button], [role=tab], summary, label, input, li, div, span' : target)]
      } catch { return 'bad' }
      if (words) {
        // A row can have the same words as the button in it. The button comes first, then the smallest.
        const rank = (x) => (x.matches('button, a, [role=button], [role=tab], summary') ? 0 : 1e9) + x.offsetWidth * x.offsetHeight
        list = list.filter((x) => said(x) === words.toLowerCase()).sort((a, b) => rank(a) - rank(b))
      }
      const el = list.find((x) => x.offsetWidth && getComputedStyle(x).visibility !== 'hidden')
      if (!el) return null
      let r = el.getBoundingClientRect()
      if (r.top < 0 || r.bottom > innerHeight) {
        el.scrollIntoView({ block: 'center', behavior: 'instant' })
        r = el.getBoundingClientRect()
      }
      return [r.left + r.width / 2, r.top + Math.min(r.height / 2, innerHeight / 2)]
    }`,
    target,
  )
  if (spot === 'bad') fail(`"${target}" is not a selector. Write words on a button in quotes.`)
  return spot ?? fail(`Nothing on the page fits ${target}. Write words on a button in quotes.`)
}
const keys = {
  Enter: 13,
  Escape: 27,
  Tab: 9,
  Backspace: 8,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
}
async function act(tab, { verb, target, words }) {
  const mouse = (type, [x, y], more) => tab.call('Input.dispatchMouseEvent', { type, x, y, ...more })
  if (verb === 'wait') await wait(Math.min(20, Number(target) || 1) * 1000)
  if (verb === 'press') {
    if (!keys[target]) fail(`press ${target}: use one of ${Object.keys(keys).join(' ')}`)
    const key = { key: target, code: target, windowsVirtualKeyCode: keys[target] }
    if (target === 'Enter') key.text = '\r'
    await tab.call('Input.dispatchKeyEvent', { type: 'keyDown', ...key })
    await tab.call('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
  }
  if (['click', 'type', 'hover', 'scroll'].includes(verb)) {
    const spot = await find(tab, target)
    if (verb !== 'scroll') await mouse('mouseMoved', spot)
    if (verb === 'click' || verb === 'type')
      for (const type of ['mousePressed', 'mouseReleased'])
        await mouse(type, spot, { button: 'left', clickCount: 1 })
    if (verb === 'type') await tab.call('Input.insertText', { text: words })
  }
  await wait(350)
  await settle(tab)
  await run(tab, calm)
}

// ---------------------------------------------------------------- taking pictures

async function picture(tab, [x, y, w, h], file) {
  // Pictures larger than the window make the browser change its size for a moment, and movements
  // start again. So the page is scrolled instead, and only something very tall is taken that way.
  const fits = await run(
    tab,
    `async (y, h) => {
      if (h > innerHeight + 1) return false
      if (y < scrollY - 1 || y + h > scrollY + innerHeight + 1) scrollTo({ top: y, behavior: 'instant' })
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
      return true
    }`,
    y,
    h,
  )
  const { data } = await tab.call('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: !fits,
    clip: { x, y, width: w, height: h, scale: 1 },
  })
  fs.writeFileSync(path.join(out, file), Buffer.from(data, 'base64'))
  return file
}
/** One view for the film: its picture, cut into pieces if it is long, and what stands where. */
async function view(tab, id, box, more = {}) {
  const [x, y, w, h] = box.map(Math.round),
    tiles = [],
    tall = has('phone') || more.frame === 'phone' ? 844 : height
  for (let at = 0; at < h; at += tall) {
    const part = Math.min(tall, h - at)
    if (part < 2) break
    // A bar that stays at the top while scrolling belongs into the first picture only.
    if (at) await run(tab, still, true)
    const file = `${id}${h > tall ? '-' + (tiles.length + 1) : ''}.png`
    tiles.push({ file: await picture(tab, [x, y + at, w, part], file), y: at, h: part })
  }
  if (tiles.length > 1) await run(tab, still, false)
  const parts = await run(tab, measure, [x, y, w, h], 120)
  views[id] = { w, h, scale, dark: has('dark'), ...more, tiles, parts }
  await map(tab, id, [x, y, w, Math.min(h, 1800)], parts)
}
/** The same picture with the names of the parts on it, for the one who writes the film. */
async function map(tab, id, box, parts) {
  await run(
    tab,
    `([left, top], parts) => {
      const layer = document.createElement('div')
      layer.id = 'capture-map'
      layer.style.cssText = 'position:absolute;left:0;top:0;z-index:2147483647'
      const tint = { button: '#e6004c', input: '#7a00e6', heading: '#0057d9', area: '#00875a', card: '#b35c00', image: '#008299', link: '#c2008f' }
      for (const { id, kind, box: [x, y, w, h] } of parts) {
        const el = document.createElement('div'), label = document.createElement('b')
        el.style.cssText = 'position:absolute;outline:1.5px solid ' + tint[kind] + ';left:' + (x + left) + 'px;top:' + (y + top) + 'px;width:' + w + 'px;height:' + h + 'px'
        label.textContent = id
        label.style.cssText = 'position:absolute;left:0;top:0;transform:translateY(' + (h > 40 ? '0' : '-70%') + ');background:' + tint[kind] + ';color:#fff;font:600 10px/1.25 Arial;padding:1px 3px;white-space:nowrap'
        el.append(label)
        layer.append(el)
      }
      document.documentElement.append(layer)
    }`,
    box,
    parts.filter((x) => x.kind !== 'text'),
  )
  await picture(tab, box, 'map-' + id + '.png')
  await run(tab, `() => document.getElementById('capture-map')?.remove()`)
}
/** Single elements on nothing: everything else is invisible for a moment. */
async function cut(tab, selector) {
  const found = await run(
    tab,
    `(selector) => {
      let list
      try { list = [...document.querySelectorAll(selector)] } catch { return null }
      for (const el of document.querySelectorAll('[data-capture-cut]')) delete el.dataset.captureCut
      return list.filter((el) => el.getBoundingClientRect().width > 8 && getComputedStyle(el).visibility !== 'hidden').slice(0, 12).map((el, i) => {
        el.dataset.captureCut = i
        const text = String(el.id || el.innerText || el.getAttribute('class') || el.tagName).toLowerCase().replaceAll('đ', 'd').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
        return { i, id: text.replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 3).join('-').slice(0, 30) || 'part' }
      })
    }`,
    selector,
  )
  if (!found) fail(`--pick "${selector}" is not a selector.`)
  if (!found.length) note(`--pick "${selector}" fits nothing on the page.`)
  await tab.call('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
  for (const { i, id } of found) {
    let free = id
    for (let n = 2; made.has(free) || (cuts[free] && cuts[free].from !== name); n++) free = id + '-' + n
    made.add(free)
    const { box, solid, radius } = await run(
      tab,
      `(i) => {
        const el = document.querySelector('[data-capture-cut="' + i + '"]'), style = document.createElement('style')
        style.id = 'capture-cut'
        style.textContent = 'html,body{background:transparent!important}[data-capture-off]{visibility:hidden!important}[data-capture-cut="' + i + '"]{visibility:visible!important;box-shadow:none!important}'
        for (const x of document.querySelectorAll('body, body *')) if (x !== el && !el.contains(x)) x.dataset.captureOff = ''
        document.head.append(style)
        const r = el.getBoundingClientRect(), s = getComputedStyle(el)
        return {
          box: [r.left + scrollX, r.top + scrollY, r.width, r.height],
          solid: /^(svg|IMG|CANVAS|VIDEO)$/.test(el.tagName) || !/, 0\\)$|transparent/.test(s.backgroundColor) || s.backgroundImage !== 'none',
          radius: parseFloat(s.borderTopLeftRadius) || 0,
        }
      }`,
      i,
    )
    const file = await picture(tab, box, 'cut-' + free + '.png')
    cuts[free] = { file, w: Math.round(box[2]), h: Math.round(box[3]), scale, radius, from: name }
    if (!solid)
      note(`cut-${free} has no background of its own. It needs a surface behind it in the film.`)
    await run(
      tab,
      `() => {
        document.getElementById('capture-cut')?.remove()
        for (const x of document.querySelectorAll('[data-capture-off]')) delete x.dataset.captureOff
      }`,
    )
  }
  await tab.call('Emulation.setDefaultBackgroundColorOverride', {})
}
async function saveFonts(tab) {
  const list = await run(
    tab,
    `async () => {
      const list = []
      for (const sheet of document.styleSheets) {
        let rules
        try { rules = sheet.cssRules } catch { continue }
        for (const rule of rules) {
          if (!(rule instanceof CSSFontFaceRule)) continue
          const value = (name) => rule.style.getPropertyValue(name)
          const src = value('src').match(/url\\(["']?([^"')]+\\.woff2[^"')]*)/)?.[1]
          const family = value('font-family'), weight = value('font-weight') || '400'
          if (!src || !document.fonts.check(weight.split(' ')[0] + ' 20px ' + family)) continue
          try {
            const bytes = new Uint8Array(await (await fetch(new URL(src, sheet.href ?? location.href))).arrayBuffer())
            let text = ''
            for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768))
            list.push({ family, weight, range: value('unicode-range'), style: value('font-style') || 'normal', data: btoa(text) })
          } catch {}
          if (list.length > 11) return list
        }
      }
      return list
    }`,
  )
  if (!list.length)
    return note(
      'The page has no font files that can be read. Use a font of this computer that comes close.',
    )
  const css = list.map((x, i) => {
    fs.writeFileSync(path.join(out, `font-${i + 1}.woff2`), Buffer.from(x.data, 'base64'))
    const range = x.range ? ` unicode-range: ${x.range};` : ''
    return `@font-face { font-family: ${x.family}; font-weight: ${x.weight}; font-style: ${x.style}; src: url(font-${i + 1}.woff2);${range} }\n`
  })
  fs.writeFileSync(path.join(out, 'fonts.css'), css.join(''))
  said.add(
    `Saved ${list.length} font file(s) and fonts.css. Use them only if the font is yours or free.`,
  )
}

// ---------------------------------------------------------------- the order of things

fs.mkdirSync(out, { recursive: true })
const file = path.join(out, 'shots.json')
let shots = { views: {}, cuts: {} }
if (fs.existsSync(file))
  try {
    shots = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    fail(file + ' can not be read. Delete it and take the pictures again.')
  }
const { views, cuts } = shots
const before = new Set([...Object.keys(views), ...Object.keys(cuts)]),
  made = new Set(),
  started = Date.now()
const browser = await openBrowser()
try {
  const { tab, title } = await open(browser, width, height, scale, has('phone'))
  await prepare(tab, one ? 6 : 14)
  for (const step of steps) await act(tab, step)
  // The pointer would leave the button in the colour it has under the pointer.
  if (steps.length && steps.at(-1).verb !== 'hover')
    await tab.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: height - 1 })
  if (option('at')) {
    await find(tab, option('at'))
    await run(
      tab,
      `(s) => {
        // Always the same distance from the top, so that the picture does not jump when its content grows.
        const bar = [...document.querySelectorAll('body *')].find((x) => /fixed|sticky/.test(getComputedStyle(x).position) && x.offsetWidth > innerWidth * 0.8 && x.getBoundingClientRect().top < 5)
        const top = document.querySelector(s)?.getBoundingClientRect().top ?? 0
        scrollBy({ top: top - (bar?.offsetHeight ?? 0) - 32, behavior: 'instant' })
      }`,
      option('at'),
    )
    await wait(200)
  }
  await run(tab, calm)
  shots.url = url.startsWith('file:') ? path.basename(url) : url
  shots.title = title
  Object.assign(shots, await run(tab, style))
  const [left, top, whole] = await run(
    tab,
    '() => [scrollX, scrollY, document.documentElement.scrollHeight]',
  )
  await view(tab, name, [left, top, width, height], { frame: has('phone') ? 'phone' : 'browser' })
  for (const selector of all('pick')) await cut(tab, selector)
  if (has('fonts')) await saveFonts(tab)
  if (!one) {
    const screens = 10,
      long = Math.min(whole, height * screens)
    if (whole > long)
      note(`The page is ${Math.round(whole / height)} screens long. "page" has the first ${screens}.`)
    if (whole > height * 1.2) await view(tab, 'page', [0, 0, width, long], { frame: 'browser' })
    const list = await run(tab, sections, 9)
    for (const [i, s] of list.entries()) {
      await run(tab, still, true)
      await view(tab, 'section-' + (i + 1), s.box, { heading: s.text })
    }
    await run(tab, still, false)
    const hidden = await run(
      tab,
      `() => [...document.querySelectorAll('body *')].filter((el) =>
        getComputedStyle(el).opacity === '0' && el.innerText?.trim().length > 20 && el.offsetHeight > 40).length`,
    )
    if (hidden)
      note(
        `${hidden} part(s) of the page are still invisible. Take them with --name NAME --do "scroll SELECTOR".`,
      )
    const small = await open(browser, 390, 844, 3, true)
    await prepare(small.tab, 6)
    await view(small.tab, 'phone', [0, 0, 390, 844], { frame: 'phone', scale: 3 })
  }
  await finish(tab)
} catch (e) {
  fail(e.message)
}
await browser.close()

async function finish(tab) {
  const text = JSON.stringify(shots, null, 1)
  fs.writeFileSync(file, text)
  fs.writeFileSync(path.join(out, 'shots.js'), 'window.shots = ' + text + '\n')
  // One picture with everything, small.
  const list = [],
    W = 1440,
    H = 900
  for (const [id, w, h, src] of [
    ...Object.entries(views).map(([id, v]) => [id, v.w, v.h, v.tiles[0].file]),
    ...Object.entries(cuts).map(([id, c]) => ['cut: ' + id, c.w, c.h, c.file]),
  ]) {
    const data = await run(
      tab,
      `async (png, W, H) => {
        const picture = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob())
        const canvas = new OffscreenCanvas(W, H), ctx = canvas.getContext('2d')
        ctx.fillStyle = '#8b9296'
        ctx.fillRect(0, 0, W, H)
        const k = Math.min(W / picture.width, H / picture.height, 3)
        ctx.drawImage(picture, (W - picture.width * k) / 2, (H - picture.height * k) / 2, picture.width * k, picture.height * k)
        const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer())
        let text = ''
        for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768))
        return btoa(text)
      }`,
      fs.readFileSync(path.join(out, src)).toString('base64'),
      W,
      H,
    )
    list.push({ name: `${id}  ${w}x${h}`, data })
  }
  const data = await run(tab, sheet, list, W, H, 3, 560, null)
  fs.writeFileSync(path.join(out, 'sheet.png'), Buffer.from(data, 'base64'))
}

const here = path.relative('.', out) || '.'
for (const [id, v] of Object.entries(views)) {
  if (before.has(id) && id !== name) continue
  console.log(`${id}  ${v.w}x${v.h}${v.heading ? '  "' + v.heading + '"' : ''}`)
  if (id !== name) continue
  for (const x of v.parts.filter((x) => !['text', 'link'].includes(x.kind)).slice(0, 24))
    console.log(`    ${x.id.padEnd(26)} ${x.kind.padEnd(8)} ${x.box.map(Math.round).join(' ')}`)
}
for (const id of made) console.log(`cut: ${id}  ${cuts[id].w}x${cuts[id].h}`)
const { back, ink, accent } = shots.colors
console.log(`colours  back ${back.join(' ')}  ink ${ink.join(' ')}  accent ${accent.join(' ')}`)
console.log(`fonts    ${[shots.fonts.heading[0], shots.fonts.text[0]].filter(Boolean).join('  |  ')}`)
for (const text of said) console.log(text)
console.log(path.join(here, 'sheet.png') + '  all pictures')
console.log(path.join(here, 'map-' + name + '.png') + '  the names of the parts')
console.log(`Took ${((Date.now() - started) / 1000).toFixed(1)} s`)
// Problems of the page itself, such as a counter that does not load, are not ours.
notes.splice(0, notes.length, ...notes.filter((x) => !/^(Script error|A file did not load)/.test(x)))
report()
process.exit(0)
