#!/usr/bin/env node
/*
 * Makes 3D scenes for the web with three.js. Needs Node.js 22 or later and Chrome or Edge. The first
 * run gets three.js once; `map` asks OpenStreetMap. Nothing else leaves the computer.
 *
 *   scene.mjs new NAME --kind scene|game|house|place   a scene to start from, in scenes/NAME
 *   scene.mjs plan DIR rooms.csv                        a table or JSON of rooms becomes the plan of a house
 *   scene.mjs map DIR "40.7074,-74.0113" --radius 300   streets and buildings of a real place
 *   scene.mjs check DIR                                 problems that can be measured
 *   scene.mjs look DIR [--view NAME] [--phone]          pictures from several cameras
 *   scene.mjs build DIR                                 index.html, one file that opens by double click
 *   scene.mjs glb DIR | usdz DIR                        the subject as a file for 3D programs and AR
 */
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { fail, note, notes, openBrowser, report, text64 } from './browser.mjs'
import { planText, readPlan } from './plan.mjs'
import { build } from './three.mjs'

const here = import.meta.dirname
const [command, target, ...rest] = process.argv.slice(2)
const option = (name, fallback) => {
  const i = rest.indexOf('--' + name)
  return i < 0 ? fallback : (rest[i + 1] ?? '')
}
const kinds = ['scene', 'game', 'house', 'place']
const shown = (file) => path.relative('.', file) || file
const big = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + ' million' : Math.round(n / 1000) + ' thousand')

function folder() {
  if (!target || target.startsWith('--'))
    fail('Name the folder of the scene, for example scenes/speaker.')
  const dir = path.resolve(target)
  if (!fs.existsSync(path.join(dir, 'main.js'))) fail(`There is no main.js in ${dir}.`)
  return dir
}

function create() {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(target ?? '')) fail('Give it a name such as desk-lamp.')
  const kind = option('kind', 'scene')
  if (!kinds.includes(kind)) fail('--kind is one of: ' + kinds.join(', '))
  const dir = path.resolve('scenes', target)
  if (fs.existsSync(path.join(dir, 'main.js'))) fail(dir + ' has a scene already.')
  fs.mkdirSync(dir, { recursive: true })
  // One by one: cpSync of Node 22 puts folders with accents in their name somewhere else on Windows.
  fs.mkdirSync(path.join(dir, 'kit'), { recursive: true })
  for (const name of fs.readdirSync(path.join(here, 'kit')))
    fs.copyFileSync(path.join(here, 'kit', name), path.join(dir, 'kit', name))
  for (const name of fs.readdirSync(path.join(here, 'start')).filter((x) => x.startsWith(kind + '.'))) {
    const to = { js: 'main.js', html: 'page.html', json: 'plan.json' }[name.split('.')[1]]
    const text = fs.readFileSync(path.join(here, 'start', name), 'utf8')
    fs.writeFileSync(path.join(dir, to), text.replaceAll('{name}', target))
  }
  console.log(`Made ${shown(dir)} with main.js and page.html. The building blocks are in kit/.`)
  if (kind === 'place') console.log(`Next: scene.mjs map ${shown(dir)} "LAT,LON" --radius 300`)
  else if (kind === 'house')
    console.log('Next: write the rooms into plan.json, then run check and look.')
  else console.log('Next: build your own subject in main.js, then run check and look.')
}

function plan() {
  const dir = folder()
  if (!rest[0])
    fail('Name the table: scene.mjs plan DIR rooms.csv, with the columns name, x, y, w, d in metres.')
  const { plan, said } = readPlan(path.resolve(rest[0])),
    file = path.join(dir, 'plan.json')
  fs.writeFileSync(file, planText(plan))
  console.log(
    `${shown(file)}  ${plan.rooms.length} rooms, ${plan.doors?.length ?? 0} doors, ${plan.windows?.length ?? 0} windows`,
  )
  for (const line of said) console.log(line.startsWith('CHECK') ? line : '  ' + line)
}

/** Windows may still hold a file of the closed browser. The pictures are done, so that is no failure. */
const shut = (browser) =>
  browser.close().catch((e) => {
    if (!/EBUSY|EPERM|ENOTEMPTY/.test(e.code)) throw e
  })

// ---------------------------------------------------------------- the page under test

const wide = { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }
const tall = { width: 390, height: 844, deviceScaleFactor: 1.5, mobile: true }

/** Builds the page and opens it without its clock. Every second passes because we say so. */
async function open(browser, dir, more) {
  const file = more ? path.join(tmpdir(), `scene-3d-${process.pid}.html`) : path.join(dir, 'index.html')
  const size = await build(dir, file, more)
  const tab = await browser.tab('about:blank', wide.width, wide.height)
  await tab.call('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.told = []
for (const kind of ['error', 'warn']) {
  const old = console[kind]
  console[kind] = (...all) => { told.push([kind, all.map((x) => x?.stack ?? String(x)).join(' ').slice(0, 3000)]); old(...all) }
}
addEventListener('error', (e) => told.push(['error', e.message]))
addEventListener('unhandledrejection', (e) => told.push(['error', e.reason?.stack ?? String(e.reason)]))`,
  })
  await tab.call('Page.navigate', { url: pathToFileURL(file).href + '#test' })
  const ready = await wait(
    tab,
    `() => document.documentElement?.dataset.stage === 'failed' ? 'failed' : window.scene3d && window.scene3d.ready.then(() => 'ready')`,
    90,
  )
  if (more) fs.rmSync(file)
  const told = await tab.run('() => window.told ?? []')
  tell(told)
  if (ready !== 'ready') {
    await shut(browser)
    report()
    fail(
      told.length
        ? 'The scene did not start.'
        : 'main.js never called run(). Without it nothing is drawn.',
    )
  }
  return { tab, size }
}
async function wait(tab, code, seconds) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; ) {
    const value = await tab.run(code).catch(() => undefined)
    if (value) return value
    await new Promise((ok) => setTimeout(ok, 120))
  }
}
/** What the browser complained about, with the line of our own file. */
function tell(list) {
  for (const [kind, text] of list) {
    if (/GPU stall due to ReadPixels|software WebGL|swiftshader|KHR_parallel_shader_compile/i.test(text))
      continue
    // A broken shader says its reason some lines below.
    const reason = text.match(/ERROR: \d+:\d+: [^\n]*/)?.[0] ?? '',
      lines = [text.split('\n')[0] + ' ' + reason, ...text.split('\n')],
      place = lines.find((x) => /(main|kit\/\w+)\.js:\d+/.test(x))?.match(/[\w/]+\.js:\d+/)?.[0]
    note(
      `${kind === 'error' ? 'Error' : 'Warning'}: ${lines[0].slice(0, 260)}${place ? ` (${place})` : ''}`,
    )
  }
}
const resize = async (tab, size) => {
  await tab.call('Emulation.setDeviceMetricsOverride', size)
  await tab.call('Emulation.setTouchEmulationEnabled', { enabled: size.mobile })
  await tab.run('() => new Promise((ok) => setTimeout(ok, 60))')
}
/** Draws, waits until it is on the screen, and gives a picture with its measures. */
async function shoot(tab, quality = 88) {
  const cost = await tab.run(`async () => {
    scene3d.draw()
    const { render, memory } = scene3d.stage.renderer.info
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
    return { calls: render.calls, triangles: render.triangles, textures: memory.textures, level: scene3d.stage.level }
  }`)
  return { ...cost, data: await tab.shoot(quality) }
}

/** The cameras of a scene. Without names of its own it is walked around once. */
async function cameras(tab) {
  const own = await tab.run('() => Object.keys(scene3d.stage.views)')
  return [
    'Start',
    ...(own.length
      ? own.filter((name) => name !== 'Start')
      : ['Turned left', 'Turned right', 'From behind', 'From above', 'Close']),
  ]
}
const aim = (tab, name) =>
  tab.run(
    `async (name) => {
      const { stage: s, put } = scene3d, own = s.views[name]
      if (own) {
        await own.before?.()
        if (own.from) (s.camera.clearViewOffset(), put(own.from, own.at ?? [0, 0, 0], own.fov))
        return
      }
      const f = scene3d.framed()
      if (!f) return
      const turn = { 'Turned left': 70, 'Turned right': -75, 'From behind': 180 }[name] ?? 0
      const up = new s.THREE.Vector3(0, 1, 0), from = f.from.clone()
      const use = (from, fill = f.fill, side = scene3d.first?.side) => s.frame(f.object, { from, fill, side, at: f.at })
      scene3d.first ??= { from, fill: f.fill, side: f.side }
      const old = scene3d.first
      if (name === 'Start') use(old.from, old.fill, old.side)
      else if (name === 'From above') use(new s.THREE.Vector3(old.from.x * 0.4, 1.5, old.from.z * 0.6))
      else if (name === 'Close') use(old.from, 1.9)
      else use(old.from.clone().applyAxisAngle(up, (turn * Math.PI) / 180))
    }`,
    name,
  )

// ---------------------------------------------------------------- look

/** One picture of all pictures. Phone pictures stand in the same row as wide ones. */
const together = `async (list, high) => {
  const gap = 12, head = 30, most = 1900
  let x = gap, y = gap, wide = 0
  for (const p of list) {
    p.w = Math.round((p.width * high) / p.height)
    if (x > gap && x + p.w + gap > most) { x = gap; y += high + head + gap }
    Object.assign(p, { x, y })
    x += p.w + gap
    wide = Math.max(wide, x)
  }
  const canvas = new OffscreenCanvas(wide, y + high + head + gap), ctx = canvas.getContext('2d')
  ctx.fillStyle = '#16191b'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  for (const p of list) {
    const blob = await (await fetch('data:image/jpeg;base64,' + p.data)).blob()
    ctx.drawImage(await createImageBitmap(blob), p.x, p.y + head, p.w, high)
    ctx.fillStyle = '#e8eeee'
    ctx.font = '600 16px system-ui, sans-serif'
    ctx.fillText(p.name, p.x + 2, p.y + 20, p.w)
  }
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  return (${text64})(new Uint8Array(await blob.arrayBuffer()))
}`

async function look() {
  const dir = folder(),
    browser = await openBrowser(),
    { tab } = await open(browser, dir)
  const out = path.join(dir, 'look'),
    list = []
  fs.mkdirSync(out, { recursive: true })
  const names = await cameras(tab),
    only = option('view')
  const add = async (name, size) => {
    const { data, calls, triangles } = await shoot(tab)
    list.push({
      name: `${name}   ${calls} draws, ${big(triangles)}`,
      data,
      width: size.width,
      height: size.height,
    })
  }
  if (only !== undefined) {
    const chosen = names.filter((n) =>
      only.split(',').some((x) => n.toLowerCase() === x.trim().toLowerCase()),
    )
    const unknown = only
      .split(',')
      .filter((x) => !names.some((n) => n.toLowerCase() === x.trim().toLowerCase()))
    if (unknown.length) {
      await shut(browser)
      fail(`There is no view "${unknown[0].trim()}". --view is one of: ${names.join(', ')}`)
    }
    const size = rest.includes('--phone') ? tall : wide
    if (size === tall) await resize(tab, tall)
    for (const name of chosen) {
      await aim(tab, name)
      const file = path.join(
        out,
        name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-') + (size === tall ? '-phone' : '') + '.png',
      )
      await shoot(tab)
      fs.writeFileSync(file, Buffer.from(await tab.shoot(), 'base64'))
      console.log(shown(file))
    }
  } else {
    if (await isGame(tab)) await film(tab, add)
    else {
      for (const name of names.slice(0, 14)) {
        await aim(tab, name)
        await add(name, wide)
      }
      await resize(tab, tall)
      await aim(tab, 'Start')
      await add('Phone', tall)
      const second = await tab.run(
        '() => scene3d.stage.phoneView ?? Object.keys(scene3d.stage.views)[0]',
      )
      if (second) {
        await aim(tab, second)
        await add('Phone, ' + second, tall)
      }
    }
    const file = path.join(out, 'sheet.png')
    fs.writeFileSync(file, Buffer.from(await tab.run(together, list, 348), 'base64'))
    console.log(shown(file) + '  open it as an image and judge it')
  }
  tell(await tab.run('() => told'))
  await shut(browser)
  report()
}

// ---------------------------------------------------------------- games

const isGame = (tab) => tab.run('() => !!scene3d.game')
const game = (tab) => tab.run('() => ({ state: scene3d.game.state, score: scene3d.game.score })')
/** A real key, as if somebody pressed it. */
async function press(tab, key = 'Enter') {
  const base = { key, code: key, windowsVirtualKeyCode: 13, text: '\r' }
  await tab.call('Input.dispatchKeyEvent', { type: 'keyDown', ...base })
  await tab.call('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: 13 })
  await tab.run('() => scene3d.pass(0.1)')
}
/** Plays for some seconds. `how` is bot, idle, or a test of the game. Ends early when it is over. */
const play = (tab, seconds, how) =>
  tab.run(
    `(seconds, how) => {
      const g = scene3d.game
      g.driver = how
      for (let t = 0; t < seconds && g.state === 'playing'; t += 0.1) scene3d.pass(0.1)
      g.driver = undefined
      return g.state
    }`,
    seconds,
    how,
  )
async function film(tab, add) {
  await add('Start', wide)
  await press(tab)
  for (const [name, seconds] of [
    ['After 1.5 s', 1.5],
    ['After 6 s', 4.5],
    ['After 15 s', 9],
    ['After 30 s', 15],
  ]) {
    const state = await play(tab, seconds, 'bot')
    if (state !== 'playing') break
    await add(name, wide)
  }
  for (const [goal, how] of [
    ['won', 'bot'],
    ['lost', 'lose'],
  ]) {
    if ((await game(tab)).state !== 'playing') await press(tab)
    if ((await play(tab, 240, how)) !== goal) continue
    await tab.run('() => scene3d.pass(1.2)')
    await add(goal === 'won' ? 'Won' : 'Lost', wide)
  }
  await resize(tab, tall)
  if ((await game(tab)).state !== 'playing') await add('Phone, end', tall)
  await press(tab)
  await play(tab, 3, 'bot')
  await add('Phone, playing', tall)
}
async function tryGame(tab) {
  const first = await game(tab)
  if (first.state !== 'ready')
    note(`The game is "${first.state}" when it opens. It should wait until somebody starts it.`)
  await press(tab)
  if ((await game(tab)).state !== 'playing') return note('The game does not start with the Enter key.')
  let state = await play(tab, 120, 'idle')
  if (state === 'playing') state = await play(tab, 60, 'lose')
  if (state !== 'lost')
    return note('The game can not be lost: doing nothing for two minutes and lose() both go on.')
  await tab.run('() => scene3d.pass(1.5)')
  await press(tab)
  const again = await game(tab)
  if (again.state !== 'playing') return note('After losing, the Enter key does not start a new round.')
  if (again.score) note(`A new round starts with ${again.score} points and not with 0.`)
  // The first screen is often the cheapest one, so the costs are measured in the middle of a round.
  const most = { calls: 0, triangles: 0 }
  let end = 'playing',
    ms = 0
  for (const seconds of [5, 15, 25, 195]) {
    const start = Date.now()
    end = await play(tab, seconds, 'bot')
    ms += Date.now() - start
    if (end !== 'playing') break
    const one = await shoot(tab, 80)
    for (const k of ['calls', 'triangles']) most[k] = Math.max(most[k], one[k])
  }
  const { score } = await game(tab)
  console.log(`  playing: ${most.calls} draw calls, ${big(most.triangles)} triangles at most`)
  if (most.calls > budget.phone.calls)
    note(
      `Playing takes ${most.calls} draw calls, a phone should have at most ${budget.phone.calls}. Use join() and copies(), and hide what is far away.`,
    )
  if (most.triangles > budget.phone.triangles)
    note(
      `Playing draws ${big(most.triangles)} triangles, a phone should have at most ${big(budget.phone.triangles)}. Use fewer round parts, and hide what is far away.`,
    )
  if (end === 'won') console.log(`  The bot wins with ${score} points.`)
  else if (score > 0)
    console.log(
      `  The bot reaches ${score} points and then has ${end === 'lost' ? 'lost' : 'not finished'}.`,
    )
  else note('The bot of the game gets no points. Either bot() is wrong or nobody can score.')
  if (ms > 60000) note('Playing is slow to calculate. Look for loops over everything in update().')
}

// ---------------------------------------------------------------- check

/** Light and dark in a picture, from 0 to 1. */
const measure = `async (data) => {
  const picture = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + data)).blob())
  const canvas = new OffscreenCanvas(160, 90), ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(picture, 0, 0, 160, 90)
  const p = ctx.getImageData(0, 0, 160, 90).data, light = [], rich = []
  for (let i = 0; i < p.length; i += 4) {
    light.push((0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]) / 255)
    rich.push(Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]))
  }
  light.sort((a, b) => a - b)
  const at = (x) => light[Math.floor(x * (light.length - 1))]
  return { low: at(0.04), middle: at(0.5), high: at(0.97), burnt: light.filter((x) => x > 0.985).length / light.length }
}`
/** Where the subject is in the picture, from -1 to 1, and how much text stands on it. */
const place = `() => {
  const { stage: s } = scene3d, { THREE, camera, subject } = s
  if (!subject.children.length) return null
  subject.updateWorldMatrix(true, true)
  camera.updateMatrixWorld()
  const v = new THREE.Vector3(), m = new THREE.Matrix4(), points = []
  subject.traverse((o) => {
    if (!o.geometry || !o.visible || o.userData.helper) return
    const p = o.geometry.attributes.position, step = Math.max(1, Math.floor(p.count / 400))
    const count = o.isInstancedMesh ? o.count : 1
    for (let k = 0; k < count; k += Math.max(1, Math.floor(count / 60))) {
      m.copy(o.matrixWorld)
      if (o.isInstancedMesh) { const one = new THREE.Matrix4(); o.getMatrixAt(k, one); m.multiply(one) }
      for (let i = 0; i < p.count; i += step) {
        v.fromBufferAttribute(p, i).applyMatrix4(m).project(camera)
        if (Math.abs(v.z) <= 1) points.push([v.x, v.y])
      }
    }
  })
  if (!points.length) return { gone: true }
  const x = points.map((p) => p[0]), y = points.map((p) => p[1])
  const least = (l) => l.reduce((a, b) => Math.min(a, b)), most = (l) => l.reduce((a, b) => Math.max(a, b))
  const texts = [...document.querySelectorAll('h1, h2, h3, p, button, a, li, [data-text]')].filter((e) => {
    const c = getComputedStyle(e)
    return !e.closest('[data-label]') && e.getClientRects().length && c.visibility !== 'hidden' && Number(c.opacity) > 0.3 && e.textContent.trim()
  })
  const covered = texts.map((e) => {
    const r = e.getBoundingClientRect()
    const inside = points.filter(([a, b]) => {
      const px = ((a + 1) / 2) * innerWidth, py = ((1 - b) / 2) * innerHeight
      return px > r.left && px < r.right && py > r.top && py < r.bottom
    }).length
    return { text: e.textContent.trim().slice(0, 40), part: inside / points.length }
  }).filter((t) => t.part > 0.06)
  return { left: least(x), right: most(x), low: least(y), high: most(y), covered }
}`
/** Text and buttons over the picture that do not fit. */
const overlay = `(phone) => {
  const out = [], seen = (e) => {
    const c = getComputedStyle(e)
    if (!e.getClientRects().length || c.visibility === 'hidden') return false
    for (let x = e; x; x = x.parentElement) if (Number(getComputedStyle(x).opacity) < 0.3) return false
    return true
  }
  for (const e of document.body.querySelectorAll('*')) {
    if (e.matches('script, style, canvas') || !seen(e)) continue
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()), r = e.getBoundingClientRect()
    const name = '"' + (e.textContent.trim() || e.getAttribute('aria-label') || e.className || e.tagName).slice(0, 40) + '"'
    if (own && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) && getComputedStyle(e).position !== 'static') out.push(name + ' is cut off by the edge')
    if (own && parseFloat(getComputedStyle(e).fontSize) < 12) out.push(name + ' has letters of less than 12 px')
    if (phone && e.matches('button, a[href], input') && (r.width < 40 || r.height < 40) && !e.closest('.credit, [data-label]')) out.push(name + ' is too small to touch, make it at least 44 px high')
    if (own && /[\u01a0-\u01b0\u1ea0-\u1ef9]/.test(e.textContent) && /^['"]?(georgia|trebuchet|gill|futura|didot)/i.test(getComputedStyle(e).fontFamily)) out.push(name + ' uses a font without Vietnamese letters, so some come from another one')
    if (e.scrollWidth > e.clientWidth + 2 && own && getComputedStyle(e).overflow === 'hidden') out.push(name + ' does not fit into its box')
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push('The page is wider than the window')
  return out
}`
const budget = {
  computer: { calls: 220, triangles: 1.2e6 },
  phone: { calls: 160, triangles: 7e5 },
}

function judge(name, m) {
  if (m.high - m.low < 0.05) note(`${name}: the picture is empty, everything has the same colour.`)
  else if (m.high < 0.3)
    note(
      `${name}: too dark, the lightest parts have ${Math.round(m.high * 100)} %. Raise exposure or add a lamp.`,
    )
  else if (m.burnt > 0.5)
    note(
      `${name}: burnt out, ${Math.round(m.burnt * 100)} % is pure white. Lower exposure or the light.`,
    )
  else if (m.low > 0.5 && m.high - m.low < 0.34)
    note(
      `${name}: washed out, nothing in it is dark. Lower envPower or fill, use a darker colour or more contrast.`,
    )
}

async function check() {
  const dir = folder(),
    browser = await openBrowser(),
    { tab, size } = await open(browser, dir)
  const kind = (await isGame(tab)) ? 'game' : 'scene'
  let names = await cameras(tab)
  if (kind === 'game') names = ['Start']
  for (const [device, screen] of [
    ['computer', wide],
    ['phone', tall],
  ]) {
    if (device === 'phone') await resize(tab, tall)
    let most = { calls: 0, triangles: 0 }
    for (const name of device === 'phone' ? names.slice(0, 2) : names.slice(0, 14)) {
      await aim(tab, name)
      const one = await shoot(tab, 80),
        where = `${name}${device === 'phone' ? ' on a phone' : ''}`
      judge(where, await tab.run(measure, one.data))
      for (const k of ['calls', 'triangles']) most[k] = Math.max(most[k], one[k])
      if (name !== 'Start' || kind === 'game') continue
      const p = await tab.run(place)
      if (p?.gone) note(`${where}: the subject is not in the picture.`)
      else if (p) {
        const cut = [
          p.left < -1.005 && 'left',
          p.right > 1.005 && 'right',
          p.high > 1.005 && 'top',
          p.low < -1.005 && 'bottom',
        ]
        if (cut.some(Boolean))
          note(`${where}: the subject is cut off (${cut.filter(Boolean).join(', ')}). Use frame().`)
        const part = Math.max((p.right - p.left) / 2, (p.high - p.low) / 2)
        if (part < 0.42)
          note(`${where}: the subject fills only ${Math.round(part * 100)} % of the picture. Go nearer.`)
        for (const c of p.covered) note(`${where}: "${c.text}" stands on the subject.`)
      }
    }
    for (const text of await tab.run(overlay, device === 'phone'))
      note(`${device === 'phone' ? 'Phone' : 'Computer'}: ${text}.`)
    const limit = budget[device]
    console.log(
      `  ${device}: ${most.calls} draw calls, ${big(most.triangles)} triangles at most (${screen.width}x${screen.height})`,
    )
    if (most.calls > limit.calls)
      note(
        `${most.calls} draw calls for one picture on a ${device}, at most ${limit.calls}. Use join() or instances.`,
      )
    if (most.triangles > limit.triangles)
      note(
        `${big(most.triangles)} triangles on a ${device}, at most ${big(limit.triangles)}. Use fewer or simpler parts.`,
      )
  }
  await resize(tab, wide)
  const cost = await tab.run(`() => {
    const { stage: s } = scene3d
    let lights = 0, throwing = 0, map = 0, pictures = 0
    const seen = new Set()
    s.scene.traverse((o) => {
      if (o.isLight && o.visible && !o.isHemisphereLight) { lights++; if (o.castShadow) { throwing++; map = Math.max(map, o.shadow.mapSize.x) } }
      for (const m of [o.material].flat().filter(Boolean)) for (const v of Object.values(m)) if (v?.isTexture && !seen.has(v)) { seen.add(v); pictures += (v.image?.width ?? 0) * (v.image?.height ?? 0) * 5.33 }
    })
    const from = performance.now()
    scene3d.pass(2)
    return { lights, throwing, map, textures: seen.size, memory: pictures / 1e6, update: (performance.now() - from) / 120 }
  }`)
  console.log(
    `  ${cost.lights} lights, ${cost.throwing} with shadows, ${cost.textures} textures with ${Math.round(cost.memory)} MB, ${cost.update.toFixed(1)} ms of code per picture`,
  )
  if (cost.lights > 8)
    note(
      `${cost.lights} lights shine at the same time, at most 8. Let things glow with paint.glow() and light only the near ones.`,
    )
  if (cost.throwing > 2)
    note(`${cost.throwing} lights throw shadows, at most 2. Every one draws the scene again.`)
  if (cost.map > 4096) note(`A shadow map has ${cost.map} px. 2048 is enough when cover() is small.`)
  if (cost.memory > 260)
    note(
      `The textures need ${Math.round(cost.memory)} MB on the graphics card, at most 260 MB. Phones close such a page.`,
    )
  if (cost.update > 5) note(`update() takes ${cost.update.toFixed(1)} ms for one picture, at most 5 ms.`)
  if (size > 12e6)
    note(`index.html has ${(size / 1e6).toFixed(1)} MB. Make pictures and sounds smaller.`)
  if (kind === 'game') await tryGame(tab)
  for (const text of await tab.run('() => scene3d.notes ?? []')) note(text)
  tell(await tab.run('() => told'))
  await shut(browser)
  console.log(`  index.html has ${(size / 1e6).toFixed(1)} MB`)
  report()
  if (!notes.length) console.log('No problems found. Now look at the pictures.')
}

// ---------------------------------------------------------------- files

async function make() {
  const dir = folder(),
    size = await build(dir)
  console.log(
    `${shown(path.join(dir, 'index.html'))}  ${(size / 1e6).toFixed(1)} MB, opens by double click and on any web server`,
  )
}
async function give(kind) {
  const dir = folder(),
    browser = await openBrowser()
  const { tab } = await open(browser, dir, ['app/kit/export.js'])
  const made = await tab.run(
    `async (kind) => {
      const { save } = await import('app/kit/export.js')
      const { bytes, size, triangles, left } = await save(scene3d.stage.subject, kind)
      return { size, triangles, left, data: (${text64})(bytes) }
    }`,
    kind,
  )
  await shut(browser)
  report()
  if (!made.data) fail('The subject is empty. Put what should be in the file into stage.subject.')
  const bytes = Buffer.from(made.data, 'base64'),
    file = path.join(dir, path.basename(dir) + '.' + kind)
  fs.writeFileSync(file, bytes)
  const size = made.size
    .map((x) => (x < 1 ? Math.round(x * 100) + ' cm' : x.toFixed(2) + ' m'))
    .join(' x ')
  console.log(
    `${shown(file)}  ${(bytes.length / 1e6).toFixed(2)} MB, ${big(made.triangles)} triangles, ${size} (width, height, depth)`,
  )
  if (made.left)
    console.log(`  Left out: ${made.left} parts with a material that only this page can draw.`)
}

const commands = {
  new: create,
  plan,
  check,
  look,
  build: make,
  glb: () => give('glb'),
  usdz: () => give('usdz'),
  map: async () =>
    (await import('./map.mjs')).map(
      folder(),
      rest[0],
      option('radius', '300'),
      option('server'),
      option('file'),
    ),
}
if (!commands[command])
  fail(
    'Use one of: new, plan, map, check, look, build, glb, usdz. For example: scene.mjs new speaker --kind scene',
  )
await commands[command]()
