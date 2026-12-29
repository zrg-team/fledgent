#!/usr/bin/env node
/*
 * Turns a web page into a video. Needs Node.js 22 or later and Chrome or Edge, nothing else:
 * the browser draws every picture, encodes it, and mixes the sound. Nothing is sent anywhere.
 *
 *   reel.mjs new NAME [--size 1080x1920]      a page to start from, in videos/NAME
 *            [--kind film|story]              with the pieces for a launch film or a story
 *   reel.mjs speak DIR [--voice ID]           reads the data-say lines aloud (needs uv)
 *   reel.mjs check DIR [--for all]            problems that can be measured
 *   reel.mjs look DIR [--at 1.5,4]            pictures of the video, to look at
 *            [--strip 3-4.5]                  pictures close together, to judge a movement
 *   reel.mjs render DIR [--fps 30] [--draft]  the MP4, its captions and a check of the result
 *
 * check, look and render take --size 1920x1080 to show the same page in another format.
 * A recording is prepared with cut.mjs, pictures of a website with capture.mjs.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { fail, note, notes, openBrowser, report, sheet, text64 } from './browser.mjs'

const here = import.meta.dirname
const [command, target, ...rest] = process.argv.slice(2)
const option = (name, fallback) => {
  const i = rest.indexOf('--' + name)
  return i < 0 ? fallback : (rest[i + 1] ?? '')
}
const seconds = (t) => t.toFixed(1) + ' s'

// ---------------------------------------------------------------- the page

function folder() {
  if (!target) fail('Name the folder of the video, for example videos/launch.')
  const dir = path.resolve(target)
  if (!fs.existsSync(path.join(dir, 'index.html'))) fail('There is no index.html in ' + dir)
  bring(dir, fs.readFileSync(path.join(dir, 'index.html'), 'utf8'))
  return dir
}
/** The page always runs with the player and the pieces that this version was tested with. */
function bring(dir, page) {
  for (const name of ['stage.js', 'film.js', 'cast.js'])
    if (name === 'stage.js' || page.includes(`src="${name}"`))
      fs.copyFileSync(path.join(here, name), path.join(dir, name))
}
/** The other format that --size asks for, as a part of the address and of the file names. */
function otherSize() {
  const size = option('size')
  if (size === undefined) return ''
  if (!/^\d{3,4}x\d{3,4}$/.test(size)) fail('--size looks like 1080x1920.')
  return size
}
async function openPage(browser, dir) {
  const size = otherSize()
  const url = pathToFileURL(path.join(dir, 'index.html')).href + '#render' + (size && '&size=' + size)
  const first = await browser.tab(url, 1080, 1920)
  const info = await first.run(`async () => window.reel && {
    width: reel.width, height: reel.height, length: reel.length, scenes: reel.scenes, says: reel.says,
    groups: reel.groups, missing: await reel.ready(), heard: reel.files.length + reel.sounds.length,
    talks: reel.files.some((f) => f.voice || f.music), problems: reel.problems }`)
  if (!info) fail('The page has no <main> with sections, or it does not load stage.js at its end.')
  for (const src of info.missing) note('This picture or video does not load: ' + src)
  for (const text of info.problems) note(text)
  const screen = { width: info.width, height: info.height, deviceScaleFactor: 1, mobile: false }
  await first.call('Emulation.setDeviceMetricsOverride', screen)
  return { url, first, info }
}
/** Shows the video at one moment. */
const show = (tab, t) =>
  tab.run('async (t) => { await reel.seek(t); await new Promise((ok) => requestAnimationFrame(ok)) }', t)

/** One picture with all of `list`, and the area without buttons if there is a `zone`. */
async function together(tab, list, { width, height }, zone) {
  let line = null
  if (zone) {
    const [left, top, right, bottom, narrow] = zone,
      turn = Math.min(840, bottom)
    line = [
      [left, top],
      [right, top],
      [right, turn],
      [narrow, turn],
      [narrow, bottom],
      [left, bottom],
    ]
  }
  const size = height > width ? [5, 324] : [3, 560]
  return Buffer.from(await tab.run(sheet, list, width, height, ...size, line), 'base64')
}

// ---------------------------------------------------------------- commands

function create() {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(target ?? '')) fail('Give it a name such as coffee-tip.')
  const dir = path.resolve('videos', target)
  if (fs.existsSync(path.join(dir, 'index.html'))) fail(dir + ' has a video already.')
  const kind = option('kind', 'plain')
  if (kind === 'recording') fail('For a recording start with: cut.mjs words FILE --name ' + target)
  if (!['plain', 'film', 'story'].includes(kind)) fail('--kind is film or story.')
  const size = otherSize() || (kind === 'plain' ? '1080x1920' : '1920x1080')
  fs.mkdirSync(dir, { recursive: true })
  const page = fs.readFileSync(
    path.join(here, kind === 'plain' ? 'template.html' : kind + '.html'),
    'utf8',
  )
  const [width, height] = size.split('x')
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    page.replaceAll('{width}', width).replaceAll('{height}', height).replaceAll('{name}', target),
  )
  bring(dir, page)
  fs.mkdirSync(path.join(dir, 'voice'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'voice', 'voice.js'), 'window.voice = []\n')
  console.log('Made ' + path.relative('.', path.join(dir, 'index.html')))
  console.log('Next: write the scenes, then run check and look.')
}

const voices = {
  en: 'en_US-ljspeech-high',
  vi: 'vi_VN-vais1000-medium',
  de: 'de_DE-thorsten-high',
  fr: 'fr_FR-siwis-medium',
  es: 'es_ES-davefx-medium',
}
const speaker = `
import json, re, sys, wave
import numpy as np
from pathlib import Path
from piper import PiperVoice
from piper.config import SynthesisConfig
from piper.download_voices import download_voice
job = json.load(sys.stdin)
place = Path(job["place"]); place.mkdir(parents=True, exist_ok=True)
voices = {}
for line in job["lines"]:
    name = line["voice"]
    if name not in voices:
        if not (place / (name + ".onnx")).exists(): download_voice(name, place)
        voices[name] = PiperVoice.load(str(place / (name + ".onnx")))
    # A higher rate in the file lifts the whole voice. Speaking slower keeps the pace.
    how = SynthesisConfig(length_scale=line["pitch"] / line["speed"])
    # A sentence of one or two words comes out badly when it stands alone, so it joins the next one.
    text = re.sub(r"(^|[.!?…] +)((?:[^\\s.!?…]+ ?){1,2})[.!…](?= +\\S)", r"\\1\\2,", line["text"])
    text = re.sub(r"(, +)((?:[^\\s.!?…,]+ ?){1,2})[.!…](?= +\\S)", r"\\1\\2,", text)
    best = None
    for again in range(4):
        with wave.open(line["file"], "wb") as out: voices[name].synthesize_wav(text, out, how)
        with wave.open(line["file"], "rb") as made: rate, data = made.getframerate(), made.readframes(made.getnframes())
        sound = np.frombuffer(data, dtype=np.int16)
        size = rate // 100
        parts = sound[: len(sound) // size * size].reshape(-1, size).astype(np.float32)
        loud = np.sqrt((parts**2).mean(axis=1))
        heard = loud > max(60, np.percentile(loud, 95) * 0.03)
        where = np.flatnonzero(heard)
        if not len(where): continue
        # Without the silence at both ends, and with short pauses inside.
        keep, quiet = [], 0
        for i in range(max(0, where[0] - 4), min(len(parts), where[-1] + 9)):
            quiet = 0 if heard[i] else quiet + 1
            if quiet < 55: keep.append(parts[i])
        clean = np.concatenate(keep).astype(np.int16)
        if best is None or len(clean) < len(best): best = clean
        # Sometimes a voice stretches a word without end. Then it has to try again.
        if len(best) / rate * line["speed"] / line["pitch"] < 0.9 + len(line["text"].split()) * 0.62: break
    if best is None: sys.exit("The voice " + name + " says nothing for: " + line["text"])
    with wave.open(line["file"], "wb") as out:
        out.setnchannels(1); out.setsampwidth(2); out.setframerate(round(rate * line["pitch"])); out.writeframes(best.tobytes())
print("DONE")
`
/**
 * The shape of the mouth, 25 times a second, from the sound alone: x closed, m nearly closed,
 * a open, e wide, o round, s teeth.
 */
function mouths(file) {
  const wav = fs.readFileSync(file),
    rate = wav.readUInt32LE(24),
    start = wav.indexOf('data', 12, 'latin1') + 8,
    size = Math.round(rate / 25),
    count = Math.floor((wav.length - start) / 2 / size)
  const bands = [
    [250, 700],
    [700, 1200],
    [1800, 3200],
    [4500, 7500],
  ]
  const list = Array.from({ length: count }, (_, k) => {
    const x = Array.from({ length: size }, (_, i) => wav.readInt16LE(start + (k * size + i) * 2) / 32768)
    const power = bands.map(([low, high]) => {
      let sum = 0
      for (let f = low; f < high; f += 150) {
        const turn = 2 * Math.cos((2 * Math.PI * f) / rate)
        let a = 0,
          b = 0
        for (const v of x) [a, b] = [v + turn * a - b, a]
        sum += a * a + b * b - turn * a * b
      }
      return sum / size
    })
    return { loud: Math.sqrt(x.reduce((n, v) => n + v * v, 0) / size), power }
  })
  const top = list.map((x) => x.loud).sort((a, b) => a - b)[Math.floor(count * 0.92)] || 1
  const codes = list.map(({ loud, power: [low, middle, high, hiss] }) => {
    const level = loud / top
    if (level < 0.07) return 'x'
    if (hiss > (low + middle + high) * 0.6) return 's'
    if (level < 0.24) return 'm'
    if (high > (low + middle) * 0.16) return 'e'
    return middle > low * 0.42 ? 'a' : 'o'
  })
  return { length: (wav.length - start) / 2 / rate, mouth: codes.join('') }
}
async function speak() {
  const dir = folder()
  const page = fs.readFileSync(path.join(dir, 'index.html'), 'utf8')
  const language = page.match(/<html[^>]*\blang="([a-z]+)/)?.[1] ?? 'en'
  const usual = option('voice', voices[language])
  const browser = await openBrowser()
  const { info } = await openPage(browser, dir)
  await browser.close()
  const lines = info.says.map(({ scene, part, text, who, voice, pitch, speed }) => ({
    scene,
    part,
    text,
    who,
    voice: voice ?? usual,
    pitch: Number(pitch ?? 1),
    speed: Number(speed ?? 1),
  }))
  if (!lines.length) fail('No section has a data-say text.')
  for (const { voice, pitch, speed, text } of lines) {
    if (!voice)
      fail(
        `There is no default voice for "${language}". Choose one with --voice, for example it_IT-paola-medium. The list: https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md`,
      )
    if (!/^[\w-]+$/.test(voice)) fail('A voice looks like en_US-ljspeech-high.')
    if (!(pitch >= 0.6 && pitch <= 1.7)) fail(`data-pitch is between 0.6 and 1.7: "${text}"`)
    if (!(speed >= 0.5 && speed <= 2)) fail(`data-speed is between 0.5 and 2: "${text}"`)
  }
  const out = path.join(dir, 'voice')
  fs.mkdirSync(out, { recursive: true })
  for (const line of lines)
    line.file = path.join(
      out,
      String(line.scene + 1).padStart(2, '0') + (line.part ? '-' + line.part : '') + '.wav',
    )
  const job = { place: path.join(homedir(), '.cache', 'reel-voices'), lines }
  const args = [
    'run',
    '--no-project',
    '--python',
    '3.13',
    '--with',
    'piper-tts==1.9.2',
    'python',
    '-c',
    speaker,
  ]
  const used = [...new Set(lines.map((x) => x.voice))].join(', ')
  console.log(`Reading ${lines.length} lines with ${used}. The first time downloads the voice.`)
  await new Promise((ok) => {
    const child = spawn('uv', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONUTF8: '1' },
    })
    let log = ''
    child.stdout.resume()
    child.stderr.on('data', (data) => (log += data))
    child.on('error', () =>
      fail('uv was not found. It is needed for the voice: https://docs.astral.sh/uv'),
    )
    child.on('exit', (code) => (code ? fail('The voice did not work:\n' + log.slice(-900)) : ok()))
    child.stdin.end(JSON.stringify(job))
  })
  const list = lines.map(({ scene, part, who, text, file }) => {
    const { length, mouth } = mouths(file)
    return {
      scene,
      ...(part && { part }),
      ...(who && { who }),
      text,
      src: 'voice/' + path.basename(file),
      length: Math.round(length * 100) / 100,
      mouth,
    }
  })
  fs.writeFileSync(path.join(out, 'voice.js'), 'window.voice = ' + JSON.stringify(list, null, 2) + '\n')
  list.forEach((x, i) =>
    console.log(
      `@${i + 1}  scene ${x.scene + 1}: ${seconds(x.length)}  ${x.who ? x.who + ': ' : ''}${x.text}`,
    ),
  )
  if (!page.includes('voice/voice.js'))
    fail('The page does not load its voice. Put <script src="voice/voice.js"></script> before stage.js.')
  console.log('Every scene now lasts at least as long as its line. Run check again.')
}

async function check() {
  const dir = folder(),
    browser = await openBrowser()
  const { first, info } = await openPage(browser, dir)
  await inspect(first, info)
  await browser.close()
  overview(info)
}
function overview(info) {
  console.log(`${info.width}x${info.height}, ${seconds(info.length)}, ${info.scenes.length} scenes`)
  info.scenes.forEach((s, i) => {
    console.log(
      `  ${i + 1}. ${s.from.toFixed(1)}-${s.to.toFixed(1)}  ${s.id || ''} ${s.say ? '"' + s.say + '"' : ''}`,
    )
    info.says.forEach((x, n) => {
      if (x.scene === i && x.part)
        console.log(`       @${n + 1} ${x.from.toFixed(1)}  ${x.who ? x.who + ': ' : ''}"${x.text}"`)
    })
  })
  report()
  if (!notes.length) console.log('No problems found. Now look at the pictures.')
}

/** Tells whether nearly nothing in a picture is brighter than dark grey. */
const dim = `async (data) => {
  const picture = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + data)).blob())
  const canvas = new OffscreenCanvas(picture.width, picture.height), ctx = canvas.getContext('2d')
  ctx.drawImage(picture, 0, 0)
  const all = ctx.getImageData(0, 0, picture.width, picture.height).data
  let bright = 0
  for (let i = 0; i < all.length; i += 4) if (Math.max(all[i], all[i + 1], all[i + 2]) > 46) bright++
  return bright < all.length / 4 * 0.03
}`
/** Mistakes in the staging of a story: faces that are covered or cut, and words over somebody. */
function staging(people, texts, { width, height }) {
  const found = []
  people.forEach((a, i) => {
    if (a.free) return
    const [x, y, r] = a.head
    const inside = x > -r && x < width + r && y > -r && y < height + r
    if (!inside) return
    if (x < r * 0.55 || x > width - r * 0.55 || y < r * 0.55 || y > height - r * 0.4)
      found.push([`cut ${a.name}`, `The edge cuts the face of ${a.name}`])
    for (const b of people.slice(i + 1)) {
      const near = ([u, v]) => Math.hypot(u - x, v - y) < r * 0.85
      if (b.hands.some(near))
        found.push([`arm ${a.name}`, `An arm of ${b.name} covers the face of ${a.name}`])
      else if (Math.abs(b.head[0] - x) < b.wide * 0.8 && y > b.top && y < b.foot)
        found.push([`body ${a.name}`, `${b.name} stands in front of the face of ${a.name}`])
    }
    for (const text of texts) {
      const [l, t, right, b] = text.box
      const low = text.caption ? y + r * 0.8 : a.foot
      const wide = text.caption ? r : Math.max(r, a.wide)
      if (l < x + wide && right > x - wide && t < low && b > Math.min(a.top, y - r))
        found.push([
          `words ${text.caption ? 'captions' : text.text} ${a.name}`,
          text.caption
            ? `The captions cover the face of ${a.name}`
            : `The words "${text.text}" lie over ${a.name}`,
        ])
    }
  })
  return found
}

/** What can be measured: places, sizes, contrast, reading time, and stretches without motion. */
async function inspect(tab, info) {
  const { width, height, length, scenes } = info
  const place = option('for', 'all'),
    tall = height > width
  const zones = await tab.run('() => reel.zones')
  if (tall && !zones[place]) fail('--for is one of: ' + Object.keys(zones).join(', '))
  const zone = tall && width === 1080 && height === 1920 ? zones[place] : undefined
  const least = Math.round(Math.min(width, height) * 0.037)
  const short = (text) => '"' + (text.length > 34 ? text.slice(0, 32) + '…' : text) + '"'
  if (tall && length > 180) note(`It is ${seconds(length)} long. Shorts end at 180 s.`)
  if (tall && scenes[0]?.to > 5 && !scenes[0].cut)
    note(`The first scene lasts ${seconds(scenes[0].to)}. Show something new within 3 s.`)
  const step = Math.max(0.5, length / 80)
  let before, quietSince
  await show(tab, 0)
  if (await tab.run(dim, await tab.shoot(80, { width, height, scale: 0.25 })))
    note(
      'The first picture is almost black. Players and lists show it as the picture of the file. Start with something to see.',
    )
  const crowd = new Map()
  const said = new Set()
  const once = (key, text) => said.has(key) || (said.add(key), note(text))
  for (let t = 0.05; t < length; t += step) {
    await show(tab, t)
    const texts = await tab.run('() => reel.texts()')
    const data = await tab.shoot(80, { width, height, scale: 0.5 })
    const seen = await tab.run(
      `async (data, texts) => {
        const blob = await (await fetch('data:image/jpeg;base64,' + data)).blob()
        const picture = await createImageBitmap(blob), w = picture.width, h = picture.height
        const canvas = new OffscreenCanvas(w, h), ctx = canvas.getContext('2d', { willReadFrequently: true })
        ctx.drawImage(picture, 0, 0)
        const all = ctx.getImageData(0, 0, w, h).data
        const light = (r, g, b) => {
          const [x, y, z] = [r, g, b].map((c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
          return 0.2126 * x + 0.7152 * y + 0.0722 * z
        }
        const contrast = texts.map(({ box, color }) => {
          const [l, t, r, b] = box.map((x) => x / 2)
          const own = color.match(/[\\d.]+/g).map(Number), mine = light(...own), around = []
          const dx = Math.max(1, Math.floor((r - l) / 60)), dy = Math.max(1, Math.floor((b - t) / 30))
          for (let y = Math.max(0, t | 0); y < Math.min(h, b); y += dy)
            for (let x = Math.max(0, l | 0); x < Math.min(w, r); x += dx) {
              const i = (y * w + x) * 4
              if (Math.abs(all[i] - own[0]) + Math.abs(all[i + 1] - own[1]) + Math.abs(all[i + 2] - own[2]) > 90)
                around.push(light(all[i], all[i + 1], all[i + 2]))
            }
          if (around.length < 12) return 1
          around.sort((a, b) => a - b)
          const back = around[Math.floor(around.length * (mine > 0.4 ? 0.8 : 0.2))]
          return (Math.max(mine, back) + 0.05) / (Math.min(mine, back) + 0.05)
        })
        const small = []
        for (let y = 4; y < h; y += 12) for (let x = 4; x < w; x += 12) {
          const i = (y * w + x) * 4
          small.push((all[i] + all[i + 1] + all[i + 2]) / 3)
        }
        const old = window.reelOld
        window.reelOld = small
        const mean = small.reduce((n, x) => n + x, 0) / small.length
        return {
          contrast,
          moved: old ? small.filter((x, i) => Math.abs(x - old[i]) > 9).length / small.length : 1,
          plain: small.every((x) => Math.abs(x - mean) < 6),
        }
      }`,
      data,
      texts,
    )
    // Somebody may walk past for a moment. What stays is a mistake.
    const now = staging((await tab.run('() => reel.cast')) ?? [], texts, info)
    for (const [key, text] of now) if (crowd.has(key)) once('stage' + key, `${text} at ${seconds(t)}.`)
    crowd.clear()
    for (const [key] of now) crowd.set(key, true)
    if (seen.plain)
      once(
        'plain' + (t < 1),
        t < 1
          ? 'The first picture is empty. It is what people see while they decide to stay.'
          : `The picture at ${seconds(t)} is empty.`,
      )
    if (seen.moved < 0.002) {
      quietSince ??= before
      if (t - quietSince > 3.4)
        once('quiet' + quietSince, `Nothing moves from ${seconds(quietSince)} to ${seconds(t)}.`)
    } else quietSince = undefined
    before = t
    texts.forEach((x, i) => {
      const [l, top, r, b] = x.box,
        where = `${short(x.text)} at ${seconds(t)}`
      const name = x.caption ? 'captions' : x.text
      if (l < -2 || top < -2 || r > width + 2 || b > height + 2)
        once('cut' + name, `Text is cut off by the edge: ${where}`)
      else if (zone && !x.free) {
        const right = b > 840 ? zone[4] : zone[2]
        const sides = [
          l < zone[0] - 3 && 'left',
          top < zone[1] - 3 && 'top',
          r > right + 3 && 'right',
          b > zone[3] + 3 && 'bottom',
        ].filter(Boolean)
        if (sides.length)
          once('zone' + name, `The buttons of the app cover text (${sides.join(', ')}): ${where}`)
      }
      if (x.size < least)
        once(
          'small' + name,
          `Text is too small for a phone (${Math.round(x.size)} px, at least ${least}): ${where}`,
        )
      if (seen.contrast[i] < 3 && !x.edge && x.opacity > 0.9)
        once(
          'contrast' + name,
          `Weak contrast (${seen.contrast[i].toFixed(1)} : 1, at least 3): ${where}`,
        )
      for (const y of texts.slice(i + 1)) {
        const w = Math.min(r, y.box[2]) - Math.max(l, y.box[0]),
          h = Math.min(b, y.box[3]) - Math.max(top, y.box[1])
        // Large letters have more room above and below than they use.
        const deep = h > Math.min(b - top, y.box[3] - y.box[1]) * 0.35
        if (w > 4 && deep)
          once(
            'over' + name + y.text,
            `Two texts overlap: ${short(x.text)} and ${short(y.text)} at ${seconds(t)}`,
          )
      }
    })
  }
  for (const [i, s] of scenes.entries()) {
    await show(tab, Math.max(s.from, s.to - 0.4))
    const words = (await tab.run('() => reel.texts()'))
      .filter((x) => !x.caption)
      .flatMap((x) => x.text.split(/\s+/)).length
    if (words / (s.to - s.from) > 4.5)
      note(`Scene ${i + 1} shows ${words} words in ${seconds(s.to - s.from)}. Nobody reads that fast.`)
  }
}

async function look() {
  const dir = folder(),
    browser = await openBrowser()
  const { first, info } = await openPage(browser, dir)
  const out = path.join(dir, 'look'),
    suffix = otherSize() && '-' + otherSize()
  fs.mkdirSync(out, { recursive: true })
  const wanted = option('at')
  if (wanted) {
    for (const t of wanted.split(',').map(Number)) {
      if (!(t >= 0)) fail('--at looks like 1.5,4')
      await show(first, Math.min(t, info.length - 0.02))
      const file = path.join(out, t.toFixed(1) + suffix + '.png')
      fs.writeFileSync(file, Buffer.from(await first.shoot(), 'base64'))
      console.log(path.relative('.', file))
    }
  } else if (option('strip') !== undefined) {
    const [from, to] = option('strip').split('-').map(Number)
    if (!(to > from && from >= 0)) fail('--strip looks like 3-4.5.')
    const list = []
    for (let i = 0; i < 15; i++) {
      const t = Math.min(from + ((to - from) * i) / 14, info.length - 0.02)
      await show(first, t)
      list.push({ name: t.toFixed(2) + ' s', data: await first.shoot(85) })
    }
    const file = path.join(out, 'strip' + suffix + '.png')
    fs.writeFileSync(file, await together(first, list, info))
    console.log(path.relative('.', file))
  } else {
    // The first picture, and of each scene its start, middle and end. Long scenes get more.
    const times = [0]
    const per = info.scenes.length > 7 ? [0.3, 0.92] : [0.12, 0.5, 0.92]
    const every = Math.max(2.2, info.length / 24)
    for (const s of info.scenes) {
      const long = s.to - s.from,
        n = Math.floor(long / every)
      const parts = n > per.length ? Array.from({ length: n }, (_, i) => (i + 0.5) / n) : per
      for (const part of parts) times.push(s.from + long * part)
    }
    // A long video gets pictures at even distances instead of losing its end.
    const chosen =
      times.length > 30 ? times.filter((_, i) => i % Math.ceil(times.length / 30) === 0) : times
    const list = []
    for (const t of chosen) {
      await show(first, t)
      list.push({ name: seconds(t), data: await first.shoot(85) })
    }
    const zones = await first.run('() => reel.zones')
    const zone = info.width === 1080 && info.height === 1920 ? zones[option('for', 'all')] : null
    const file = path.join(out, 'sheet' + suffix + '.png')
    fs.writeFileSync(file, await together(first, list, info, zone))
    console.log(path.relative('.', file) + '  the dashed line is the area without buttons')
  }
  await browser.close()
  report()
}

// ---------------------------------------------------------------- the file

/**
 * Turns a picture into the colours of video: BT.709 with the limited range that every player and
 * every platform expects. Browsers do this step in different ways, so it is done here.
 */
const converter = `onmessage = async ({ data: { i, blob } }) => {
  const picture = await createImageBitmap(blob), w = picture.width, h = picture.height, n = w * h
  const canvas = new OffscreenCanvas(w, h), ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(picture, 0, 0)
  picture.close()
  const p = ctx.getImageData(0, 0, w, h).data, out = new Uint8Array(n * 1.5)
  for (let k = 0, a = 0; k < n; k++, a += 4)
    out[k] = (1048576 + 524288 / 16 + p[a] * 11966 + p[a + 1] * 40254 + p[a + 2] * 4064) >> 16
  let u = n, v = n * 1.25
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2) {
      const a = (y * w + x) * 4, b = a + w * 4
      const r = p[a] + p[a + 4] + p[b] + p[b + 4], g = p[a + 1] + p[a + 5] + p[b + 1] + p[b + 5],
        l = p[a + 2] + p[a + 6] + p[b + 2] + p[b + 6]
      out[u++] = (33554432 + 131072 - r * 6596 - g * 22189 + l * 28785) >> 18
      out[v++] = (33554432 + 131072 + r * 28785 - g * 26145 - l * 2640) >> 18
    }
  postMessage({ i, w, h, bytes: out }, [out.buffer])
}`
const encoder = `async ({ width, height, fps, rate, converter }) => {
  const level = (width / 16) * (height / 16) > 8200 ? '32' : '28'
  const base = { width, height, framerate: fps, bitrate: rate, avc: { format: 'avc' }, latencyMode: 'quality' }
  let config
  for (const kind of ['6400', '4d00', '42e0']) {
    const next = { ...base, codec: 'avc1.' + kind + level }
    if ((await VideoEncoder.isConfigSupported(next)).supported) { config = next; break }
  }
  if (!config) return false
  const made = (window.made = { list: [], wait: new Map(), next: 0, sent: 0 })
  made.encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const bytes = new Uint8Array(chunk.byteLength)
      chunk.copyTo(bytes)
      made.list.push({ bytes, key: chunk.type === 'key', at: chunk.timestamp })
      if (meta?.decoderConfig) made.head = [...new Uint8Array(meta.decoderConfig.description)]
    },
    error: (e) => (made.error = String(e)),
  })
  made.encoder.configure(config)
  const colorSpace = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false }
  const url = URL.createObjectURL(new Blob([converter]))
  made.workers = Array.from({ length: 4 }, () => {
    const worker = new Worker(url)
    worker.onerror = (e) => (made.error = e.message)
    worker.onmessage = ({ data }) => {
      made.wait.set(data.i, data)
      for (let x = made.wait.get(made.next); x; x = made.wait.get(made.next)) {
        made.wait.delete(made.next)
        const frame = new VideoFrame(x.bytes, {
          format: 'I420', codedWidth: x.w, codedHeight: x.h, colorSpace,
          timestamp: Math.round((x.i * 1e6) / fps), duration: Math.round(1e6 / fps),
        })
        made.encoder.encode(frame, { keyFrame: x.i % (fps * 2) === 0 })
        frame.close()
        made.next++
      }
    }
    return worker
  })
  return config.codec
}`
const feed = `async (i, data) => {
  const blob = await (await fetch('data:image/jpeg;base64,' + data)).blob()
  made.workers[i % 4].postMessage({ i, blob })
  made.sent++
  while ((made.sent - made.next > 8 || made.encoder.encodeQueueSize > 6) && !made.error)
    await new Promise((ok) => setTimeout(ok, 2))
  if (made.error) throw Error(made.error)
}`
/** Hands over what is encoded so far, so that the page never holds the whole video. */
const collect = `async (end) => {
  while (end && made.next < made.sent && !made.error) await new Promise((ok) => setTimeout(ok, 2))
  if (made.error) throw Error(made.error)
  if (end) await made.encoder.flush()
  const to64 = ${text64}
  const list = made.list.splice(0).map((c) => ({ ...c, bytes: to64(c.bytes) }))
  return { list, head: made.head }
}`
/** Mixes the sound, brings it to the usual loudness, and encodes it. */
const sound = `async (files, calm) => {
  const rate = 48000, ctx = new OfflineAudioContext(2, Math.ceil(reel.length * rate), rate)
  await reel.mix(ctx, async (src) => {
    if (!files[src]) throw Error('Missing sound: ' + src)
    return (await fetch('data:application/octet-stream;base64,' + files[src])).arrayBuffer()
  })
  const buffer = await ctx.startRendering(), sides = [buffer.getChannelData(0), buffer.getChannelData(1)]
  // Loudness after ITU-R BS.1770, with its two filters for 48 kHz.
  const weigh = (x) => {
    const y = new Float64Array(x.length)
    let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0
    for (let i = 0; i < x.length; i++) {
      const s = 1.53512485958697 * x[i] - 2.69169618940638 * a + 1.19839281085285 * b + 1.69065929318241 * c - 0.73248077421585 * d
      b = a; a = x[i]; d = c; c = s
      const z = s - 2 * e + f + 1.99004745483398 * g - 0.99007225036621 * h
      f = e; e = s; h = g; g = z
      y[i] = z
    }
    return y
  }
  const loudness = () => {
    const parts = sides.map(weigh), size = rate * 0.4, powers = []
    for (let i = 0; i + size <= buffer.length; i += size / 4) {
      let sum = 0
      for (const y of parts) for (let k = i; k < i + size; k++) sum += y[k] * y[k]
      powers.push(sum / size)
    }
    const db = (p) => -0.691 + 10 * Math.log10(p), mean = (l) => l.reduce((n, x) => n + x, 0) / l.length
    const loud = powers.filter((p) => db(p) > -70)
    if (!loud.length) return -70
    const gate = db(mean(loud)) - 10
    return db(mean(loud.filter((p) => db(p) > gate)))
  }
  const before = loudness(), top = 0.85
  let gain = 10 ** ((-14 - before) / 20)
  if (calm) gain = Math.min(gain, 1.6)
  if (before <= -70) gain = 1
  // A limiter that looks 5 ms ahead keeps the peaks below -1 dB.
  const ahead = 240, need = new Float32Array(buffer.length + ahead).fill(1)
  for (let i = 0; i < buffer.length; i++)
    need[i] = Math.min(1, top / Math.max(1e-6, gain * Math.max(Math.abs(sides[0][i]), Math.abs(sides[1][i]))))
  let level = 1
  const least = []
  for (let i = 0; i < buffer.length; i++) {
    while (least.length && need[least.at(-1)] >= need[i + ahead - 1]) least.pop()
    least.push(i + ahead - 1)
    if (least[0] < i) least.shift()
    const goal = need[least[0]]
    level = goal < level ? level + (goal - level) * 0.03 : level + (goal - level) * 0.0003
    const g = gain * Math.min(level, need[i])
    sides[0][i] *= g
    sides[1][i] *= g
  }
  const after = loudness(), list = [], out = {}
  for (const codec of ['mp4a.40.2', 'opus']) {
    const config = { codec, sampleRate: rate, numberOfChannels: 2, bitrate: 192000 }
    if (!(await AudioEncoder.isConfigSupported(config)).supported) continue
    const encoder = new AudioEncoder({
      output: (chunk, meta) => {
        const bytes = new Uint8Array(chunk.byteLength)
        chunk.copyTo(bytes)
        list.push({ bytes, length: chunk.duration })
        if (meta?.decoderConfig?.description) out.head = [...new Uint8Array(meta.decoderConfig.description)]
      },
      error: (e) => (out.error = String(e)),
    })
    encoder.configure(config)
    for (let i = 0; i < buffer.length; i += 4800) {
      const n = Math.min(4800, buffer.length - i), data = new Float32Array(n * 2)
      data.set(sides[0].subarray(i, i + n), 0)
      data.set(sides[1].subarray(i, i + n), n)
      const piece = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / rate) * 1e6), data })
      encoder.encode(piece)
      piece.close()
    }
    await encoder.flush()
    if (out.error) throw Error(out.error)
    const to64 = ${text64}
    return { ...out, codec, before, after, list: list.map((c) => ({ ...c, bytes: to64(c.bytes) })) }
  }
  throw Error('This browser can not encode sound.')
}`

const u8 = (...n) => Buffer.from(n)
const u16 = (n) => u8((n >> 8) & 255, n & 255)
const u32 = (n) => {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n >>> 0)
  return b
}
const box = (name, ...parts) => {
  const body = Buffer.concat(parts)
  return Buffer.concat([u32(body.length + 8), Buffer.from(name, 'latin1'), body])
}
const full = (name, version, flags, ...parts) => box(name, u32((version << 24) | flags), ...parts)
const matrix = Buffer.concat([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32))
/** Writes an MP4 whose index comes first, so that it starts playing while it loads. */
function mp4(file, tracks) {
  const scale = 1000,
    total = Math.max(...tracks.map((t) => (t.times.reduce((n, x) => n + x, 0) / t.scale) * scale))
  // About one second of each track at a time.
  const pieces = []
  for (const track of tracks) {
    track.chunks = []
    let at = 0,
      piece
    track.samples.forEach((bytes, i) => {
      if (!piece || at - piece.at >= track.scale) {
        piece = { track, at, time: at / track.scale, samples: [] }
        track.chunks.push(piece)
        pieces.push(piece)
      }
      piece.samples.push(bytes)
      at += track.times[i]
    })
  }
  pieces.sort((a, b) => a.time - b.time)
  const runs = (list) => {
    const out = []
    for (const x of list) out.at(-1)?.[1] === x ? out.at(-1)[0]++ : out.push([1, x])
    return out
  }
  const index = (start) => {
    let at = start
    for (const p of pieces) {
      p.offset = at
      at += p.samples.reduce((n, b) => n + b.length, 0)
    }
    const traks = tracks.map((t, i) => {
      const long = t.times.reduce((n, x) => n + x, 0),
        stts = runs(t.times)
      const stsc = []
      t.chunks.forEach(
        (c, k) => stsc.at(-1)?.[1] !== c.samples.length && stsc.push([k + 1, c.samples.length]),
      )
      const keys = t.keys?.flatMap((key, k) => (key ? [k + 1] : []))
      return box(
        'trak',
        full(
          'tkhd',
          0,
          3,
          u32(0),
          u32(0),
          u32(i + 1),
          u32(0),
          u32(Math.round((long / t.scale) * scale)),
          u32(0),
          u32(0),
          u16(0),
          u16(0),
          u16(t.video ? 0 : 0x100),
          u16(0),
          matrix,
          u32((t.width ?? 0) * 65536),
          u32((t.height ?? 0) * 65536),
        ),
        box(
          'mdia',
          full('mdhd', 0, 0, u32(0), u32(0), u32(t.scale), u32(long), u16(0x55c4), u16(0)),
          full(
            'hdlr',
            0,
            0,
            u32(0),
            Buffer.from(t.video ? 'vide' : 'soun'),
            u32(0),
            u32(0),
            u32(0),
            Buffer.from((t.video ? 'Video' : 'Sound') + '\0'),
          ),
          box(
            'minf',
            t.video ? full('vmhd', 0, 1, u32(0), u32(0)) : full('smhd', 0, 0, u32(0)),
            box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
            box(
              'stbl',
              full('stsd', 0, 0, u32(1), t.entry),
              full('stts', 0, 0, u32(stts.length), ...stts.flat().map(u32)),
              ...(keys ? [full('stss', 0, 0, u32(keys.length), ...keys.map(u32))] : []),
              full(
                'stsc',
                0,
                0,
                u32(stsc.length),
                ...stsc.flatMap(([k, n]) => [u32(k), u32(n), u32(1)]),
              ),
              full('stsz', 0, 0, u32(0), u32(t.samples.length), ...t.samples.map((b) => u32(b.length))),
              full('stco', 0, 0, u32(t.chunks.length), ...t.chunks.map((c) => u32(c.offset))),
            ),
          ),
        ),
      )
    })
    return box(
      'moov',
      full(
        'mvhd',
        0,
        0,
        u32(0),
        u32(0),
        u32(scale),
        u32(Math.round(total)),
        u32(0x10000),
        u16(0x100),
        Buffer.alloc(10),
        matrix,
        Buffer.alloc(24),
        u32(tracks.length + 1),
      ),
      ...traks,
    )
  }
  const type = box('ftyp', Buffer.from('isom'), u32(512), Buffer.from('isomiso2avc1mp41'))
  const size = index(0).length,
    bytes = pieces.reduce((n, p) => n + p.samples.reduce((m, b) => m + b.length, 0), 0)
  const out = fs.openSync(file, 'w')
  fs.writeSync(out, type)
  fs.writeSync(out, index(type.length + size + 8))
  fs.writeSync(out, u32(bytes + 8))
  fs.writeSync(out, Buffer.from('mdat'))
  for (const p of pieces) for (const b of p.samples) fs.writeSync(out, b)
  fs.closeSync(out)
}
function pictureEntry(width, height, head) {
  const name = Buffer.alloc(32)
  const nclx = box('colr', Buffer.from('nclx'), u16(1), u16(1), u16(1), u8(0))
  return box(
    'avc1',
    Buffer.alloc(6),
    u16(1),
    Buffer.alloc(16),
    u16(width),
    u16(height),
    u32(0x480000),
    u32(0x480000),
    u32(0),
    u16(1),
    name,
    u16(24),
    u16(0xffff),
    box('avcC', Buffer.from(head)),
    nclx,
  )
}
function soundEntry({ codec, head }) {
  const base = [Buffer.alloc(6), u16(1), Buffer.alloc(8), u16(2), u16(16), u32(0), u32(48000 * 65536)]
  if (codec === 'opus')
    return box('Opus', ...base, box('dOps', u8(0, 2), u16(312), u32(48000), u16(0), u8(0)))
  const part = (tag, ...body) => {
    const b = Buffer.concat(body)
    return Buffer.concat([u8(tag, 0x80, 0x80, 0x80, b.length), b])
  }
  const config = part(4, u8(0x40, 0x15, 0, 0, 0), u32(192000), u32(192000), part(5, Buffer.from(head)))
  return box('mp4a', ...base, full('esds', 0, 0, part(3, u16(2), u8(0), config, part(6, u8(2)))))
}

const stamp = (t) => {
  const ms = Math.round(t * 1000),
    two = (n) => String(n).padStart(2, '0')
  return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`
}

async function render() {
  const dir = folder(),
    draft = rest.includes('--draft'),
    fps = Number(option('fps', draft ? 15 : 30))
  if (![15, 24, 25, 30, 50, 60].includes(fps)) fail('--fps is 24, 25, 30, 50 or 60.')
  const started = Date.now()
  const browser = await openBrowser()
  const { url, first, info } = await openPage(browser, dir)
  const { width, height, length } = info
  if (width % 2 || height % 2) fail('Width and height must be even numbers.')
  const count = Math.round(length * fps)
  const rate = Math.round(width * height * Math.sqrt(fps / 30) * (draft ? 1.6 : 5.4))
  const codec = await first.run(encoder, { width, height, fps, rate, converter })
  if (!codec) fail('This browser can not write H.264. Install Google Chrome or Microsoft Edge.')

  // Some tabs take pictures at the same time. The first tab puts them in order and encodes them.
  const workers = Math.min(4, Math.max(1, Math.ceil(count / 40)))
  const tabs = await Promise.all(Array.from({ length: workers }, () => browser.tab(url, width, height)))
  await Promise.all(tabs.map((tab) => tab.run('() => reel.ready()')))
  const ready = new Map(),
    video = { samples: [], keys: [], times: [], video: true, width, height, scale: fps * 512 }
  let next = 0,
    fed = 0,
    head,
    told = 0
  const take = async (end) => {
    const got = await first.run(collect, end)
    head ??= got.head
    for (const c of got.list) {
      video.samples.push(Buffer.from(c.bytes, 'base64'))
      video.keys.push(c.key)
      video.times.push(512)
    }
  }
  let feeding = false
  async function drain() {
    if (feeding) return
    feeding = true
    while (ready.has(fed)) {
      const data = ready.get(fed)
      ready.delete(fed)
      await first.run(feed, fed, data)
      fed++
      if (fed % 60 === 0) await take(false)
      const part = Math.floor((fed / count) * 4)
      if (part > told && part < 4) console.log(`${(told = part) * 25}%`)
    }
    feeding = false
  }
  await Promise.all(
    tabs.map(async (tab) => {
      while (next < count) {
        const i = next++
        await show(tab, (i + 0.5) / fps)
        ready.set(i, await tab.shoot(draft ? 80 : 96))
        await drain()
        while (ready.size > 24) await new Promise((ok) => setTimeout(ok, 10))
      }
    }),
  )
  while (fed < count) await drain()
  await take(true)
  if (video.samples.length !== count)
    fail(`${count} pictures went in and ${video.samples.length} came out.`)
  video.entry = pictureEntry(width, height, head)
  const tracks = [video]

  let level
  if (info.heard) {
    const files = {}
    for (const { src } of await first.run('() => reel.files')) {
      const file = path.resolve(dir, decodeURIComponent(src))
      if (!fs.existsSync(file)) fail('Missing sound file: ' + src)
      files[src] = fs.readFileSync(file).toString('base64')
    }
    const made = await first.run(sound, files, !info.talks)
    level = made.after
    tracks.push({
      samples: made.list.map((c) => Buffer.from(c.bytes, 'base64')),
      times: made.list.map((c) => (made.codec === 'opus' ? Math.round(c.length * 0.048) : 1024)),
      scale: 48000,
      entry: soundEntry(made),
    })
  } else note('The video has no sound. Most people expect a voice, music or at least effects.')

  const size = otherSize(),
    name = path.basename(dir) + (size && '-' + size),
    file = path.join(dir, name + (draft ? '-draft' : '') + '.mp4')
  mp4(file, tracks)
  if (info.groups.length)
    fs.writeFileSync(
      path.join(dir, name + '.srt'),
      info.groups.map((g, i) => `${i + 1}\n${stamp(g.from)} --> ${stamp(g.to)}\n${g.text}\n`).join('\n'),
    )

  // The finished file is opened again, so the pictures below are the ones that people will see.
  const proof = await first.run(
    `async (src, times) => {
      const film = document.createElement('video')
      film.muted = true
      film.src = src
      await new Promise((ok, no) => { film.onloadeddata = ok; film.onerror = () => no(Error('The finished file does not play: ' + film.error?.message)) })
      const canvas = new OffscreenCanvas(film.videoWidth, film.videoHeight), ctx = canvas.getContext('2d'), list = []
      const to64 = ${text64}
      for (const t of times) {
        film.currentTime = t
        await new Promise((ok) => (film.onseeked = ok))
        ctx.drawImage(film, 0, 0)
        const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 })
        list.push({ t, data: to64(new Uint8Array(await blob.arrayBuffer())) })
      }
      return { list, width: film.videoWidth, height: film.videoHeight, length: film.duration }
    }`,
    pathToFileURL(file).href,
    [0, ...info.scenes.map((s) => s.from + (s.to - s.from) * 0.6)].slice(0, 15),
  )
  const picture = path.join(dir, 'look', 'result' + (size && '-' + size) + '.png')
  fs.mkdirSync(path.dirname(picture), { recursive: true })
  fs.writeFileSync(
    picture,
    await together(
      first,
      proof.list.map((x) => ({ ...x, name: seconds(x.t) })),
      info,
    ),
  )
  fs.writeFileSync(
    path.join(dir, name + '-cover.jpg'),
    Buffer.from(proof.list[1]?.data ?? proof.list[0].data, 'base64'),
  )
  await browser.close()
  if (proof.width !== width || proof.height !== height || Math.abs(proof.length - length) > 0.2)
    fail(
      `The file has ${proof.width}x${proof.height} and ${seconds(proof.length)}, expected ${width}x${height} and ${seconds(length)}.`,
    )
  const bytes = fs.statSync(file).size / 1024 / 1024
  console.log(
    `${path.relative('.', file)}  ${width}x${height}, ${fps} fps, ${seconds(proof.length)}, ${bytes.toFixed(1)} MB`,
  )
  if (level !== undefined) console.log(`Loudness ${level.toFixed(1)} LUFS`)
  console.log(path.relative('.', picture) + '  pictures from the finished file, look at them')
  console.log(`Took ${seconds((Date.now() - started) / 1000)}`)
  report()
}

const commands = { new: create, speak, check, look, render }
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
