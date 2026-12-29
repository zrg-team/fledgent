#!/usr/bin/env node
/*
 * Edits a recording by its words. Needs Node.js 22 or later, Chrome or Edge, and uv.
 * Everything runs on this computer.
 *
 *   cut.mjs words FILE --name NAME [--language en] [--model small] [--prompt "names, words"]
 *       writes down what is said, and makes videos/NAME with clip.mp4, sound.wav and edit.txt
 *   cut.mjs cut DIR [--pause 0.3]
 *       follows edit.txt: writes cut.js, cut.wav and, the first time, index.html for reel.mjs
 *   cut.mjs short DIR 4-6 --name NAME [--size 1080x1920]
 *       a new video from some lines of a recording, for example an upright one
 *
 * The first run loads auto-editor 31.13.0 (about 15 MB, Unlicense) from PyPI and one Whisper model
 * (MIT) from huggingface.co into ~/.cache/reel-models: base 60 MB, small 190 MB, turbo 574 MB.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { availableParallelism, homedir } from 'node:os'
import path from 'node:path'
import { fail, note, report } from './browser.mjs'

const here = import.meta.dirname
const [command, target, ...rest] = process.argv.slice(2)
const option = (name, fallback) => {
  const i = rest.indexOf('--' + name)
  return i < 0 ? fallback : (rest[i + 1] ?? '')
}
const source =
  'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/'
const models = {
  base: ['ggml-base-q5_1.bin', 60, '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898'],
  small: [
    'ggml-small-q5_1.bin',
    190,
    'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb',
  ],
  turbo: [
    'ggml-large-v3-turbo-q5_0.bin',
    574,
    '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2',
  ],
}
const clock = (t) =>
  `${Math.floor(t / 60)}:${(Math.floor(t * 10) / 10 - Math.floor(t / 60) * 60).toFixed(1).padStart(4, '0')}`
/** Seconds from 75.2 or 1:15.2. */
const moment = (text) => text.split(':').reduce((n, x) => n * 60 + Number(x), 0)

// ---------------------------------------------------------------- tools

/** Runs auto-editor, a program with all video formats in it. Without `what` a failure is only an error. */
function editor(args, what) {
  const all = [
    'run',
    '--no-project',
    '--python',
    '3.13',
    '--with',
    'auto-editor==31.13.0',
    'auto-editor',
    ...args,
  ]
  return new Promise((ok, no) => {
    const child = spawn('uv', all, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONUTF8: '1' },
    })
    let out = '',
      log = ''
    child.stdout.on('data', (data) => (out += data))
    child.stderr.on('data', (data) => (log += data))
    child.on('error', () =>
      fail('uv was not found. It is needed for recordings: https://docs.astral.sh/uv'),
    )
    child.on('exit', (code) => {
      if (!code) return ok(out)
      if (!what) return no(Error(log))
      fail(`${what} did not work:\n${(out + log).trim().slice(-900)}`)
    })
  })
}
async function model(name) {
  if (!models[name]) fail('--model is base, small or turbo.')
  const [file, size, sum] = models[name],
    dir = path.join(homedir(), '.cache', 'reel-models'),
    place = path.join(dir, file)
  if (fs.existsSync(place)) return place
  console.log(`Loading the ${name} model once, ${size} MB, from huggingface.co ...`)
  fs.mkdirSync(dir, { recursive: true })
  const part = place + '.' + process.pid
  try {
    const answer = await fetch(source + file)
    if (!answer.ok) throw Error('the server says ' + answer.status)
    const hash = createHash('sha256'),
      out = fs.createWriteStream(part)
    for await (const data of answer.body) {
      hash.update(data)
      if (!out.write(data)) await new Promise((ok) => out.once('drain', ok))
    }
    await new Promise((ok) => out.end(ok))
    if (hash.digest('hex') !== sum) throw Error('the file is not the one that is expected')
    fs.renameSync(part, place)
  } catch (error) {
    fs.rmSync(part, { force: true })
    fail(`The model could not be loaded: ${error.message}. Try again with an internet connection.`)
  }
  return place
}

// ---------------------------------------------------------------- the sound

/** Reads a WAV file with 16 bits as one channel. */
function readWav(file) {
  const data = fs.readFileSync(file)
  let at = 12,
    rate = 48000,
    channels = 1,
    bits = 16
  while (at + 8 <= data.length) {
    const id = data.toString('latin1', at, at + 4),
      size = data.readUInt32LE(at + 4)
    if (id === 'fmt ') {
      channels = data.readUInt16LE(at + 10)
      rate = data.readUInt32LE(at + 12)
      bits = data.readUInt16LE(at + 22)
    }
    if (id === 'data') {
      if (bits !== 16) fail('The sound has an unknown format.')
      const count = Math.floor(Math.min(size, data.length - at - 8) / 2 / channels)
      const sound = new Float32Array(count)
      for (let i = 0; i < count; i++) {
        let sum = 0
        for (let c = 0; c < channels; c++) sum += data.readInt16LE(at + 8 + (i * channels + c) * 2)
        sound[i] = sum / channels / 32768
      }
      return { rate, sound }
    }
    at += 8 + size + (size % 2)
  }
  return fail('The sound could not be read.')
}
function writeWav(file, sound, rate) {
  const data = Buffer.alloc(44 + sound.length * 2)
  data.write('RIFF', 0, 'latin1')
  data.writeUInt32LE(36 + sound.length * 2, 4)
  data.write('WAVEfmt ', 8, 'latin1')
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(rate, 24)
  data.writeUInt32LE(rate * 2, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36, 'latin1')
  data.writeUInt32LE(sound.length * 2, 40)
  sound.forEach((x, i) =>
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32767), 44 + i * 2),
  )
  fs.writeFileSync(file, data)
}
/** How loud it is, 100 times a second, and the stretches where somebody speaks. */
function hear({ sound, rate }) {
  const size = Math.round(rate / 100),
    loud = new Float32Array(Math.floor(sound.length / size))
  for (let i = 0; i < loud.length; i++) {
    let sum = 0
    for (let k = i * size; k < (i + 1) * size; k++) sum += sound[k] * sound[k]
    loud[i] = 10 * Math.log10(sum / size + 1e-9)
  }
  const sorted = Float32Array.from(loud).sort(),
    floor = sorted[Math.floor(sorted.length * 0.1)],
    top = sorted[Math.floor(sorted.length * 0.95)]
  const sure = floor + Math.max(8, (top - floor) * 0.42),
    soft = floor + Math.max(4, (top - floor) * 0.18)
  const found = []
  for (let i = 0; i < loud.length; i++) {
    if (loud[i] < sure) continue
    let [a, b] = [i, i]
    while (a > 0 && loud[a - 1] > soft) a--
    while (b < loud.length - 1 && loud[b + 1] > soft) b++
    const last = found.at(-1)
    if (last && a - last[1] < 9) last[1] = b + 1
    else found.push([a, b + 1])
    i = b
  }
  const talks = found.filter(([a, b]) => b - a >= 5).map(([a, b]) => [a / 100, b / 100])
  return { loud, talks }
}
/** The quietest place near a time, for a border inside of speech. */
function quiet(loud, t, reach = 0.12) {
  let best = Math.round(t * 100),
    least = 1e9
  for (
    let i = Math.max(1, Math.round((t - reach) * 100));
    i <= (t + reach) * 100 && i < loud.length - 1;
    i++
  ) {
    const level = loud[i - 1] + 2 * loud[i] + loud[i + 1] + Math.abs(i / 100 - t) * 40
    if (level < least) [least, best] = [level, i]
  }
  return best / 100
}

// ---------------------------------------------------------------- words

const plain = (word) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const ends = (word) => /[.?!…]["'”’)]*$/.test(word)
const filler = /^(u+h*m*|e+r*m+|ä+h*m*|e+u+h+|h+m+|ừ+m*|ờ+)$/

/**
 * Puts words together to sentences and finds the silence between them. The times of Whisper are only
 * near the truth, and its words reach into the silence. So every border between two sentences gets
 * one of the real pauses: the order stays, and all borders together are as near as possible.
 */
function sentences(words, talks) {
  const list = []
  let now = []
  for (const w of words) {
    now.push(w)
    // A comma is only the end of a sentence when a long pause follows.
    if (ends(w.text) || /[,;:–]$/.test(w.text) || now.length > 44) {
      list.push(now)
      now = []
    }
  }
  if (now.length) list.push(now)
  const gaps = talks
    .slice(1)
    .map((x, i) => [talks[i][1], x[0]])
    .filter(([a, b]) => b - a > 0.12)
  const soft = list.map((x) => /[,;:–]$/.test(x.at(-1).text))
  const borders = list.slice(1).map((x, i) => [list[i].at(-1).to, x[0].from].sort((a, b) => a - b))
  const price = (i, [a, b]) =>
    soft[i] && b - a < 0.8
      ? Infinity
      : Math.max(0, a - borders[i][1], borders[i][0] - b) - 0.6 * Math.min(1, b - a)
  // The best way through all borders and pauses. Without a pause a border costs a little.
  const none = 0.45,
    cost = Array.from({ length: borders.length + 1 }, () => new Float64Array(gaps.length + 1)),
    way = Array.from({ length: borders.length + 1 }, () => new Uint8Array(gaps.length + 1))
  for (let i = 0; i <= borders.length; i++)
    for (let j = 0; j <= gaps.length; j++) {
      if (!i) continue
      const options = [
        cost[i - 1][j] + (soft[i - 1] ? 0 : none),
        j ? cost[i - 1][j - 1] + price(i - 1, gaps[j - 1]) : Infinity,
        j ? cost[i][j - 1] : Infinity,
      ]
      way[i][j] = options.indexOf(Math.min(...options))
      cost[i][j] = options[way[i][j]]
    }
  const pause = new Array(borders.length).fill(null)
  for (let i = borders.length, j = gaps.length; i > 0; ) {
    if (way[i][j] === 2) j--
    else {
      if (way[i][j] === 1) pause[i - 1] = gaps[--j]
      i--
    }
  }
  const speech = [talks[0]?.[0] ?? 0, talks.at(-1)?.[1] ?? 0]
  for (let i = borders.length - 1; i >= 0; i--) {
    if (!soft[i] || pause[i]) continue
    list.splice(i, 2, [...list[i], ...list[i + 1]])
    borders.splice(i, 1)
    pause.splice(i, 1)
  }
  const lines = list.map((words, i) => {
    const middle = (k) => (borders[k][0] + borders[k][1]) / 2
    const from = i ? (pause[i - 1]?.[1] ?? middle(i - 1)) : speech[0],
      to = i < borders.length ? (pause[i]?.[0] ?? middle(i)) : speech[1]
    return { words, from, to: Math.max(to, from + 0.1) }
  })
  for (const { words, from, to } of lines) {
    // Words keep their order and stay where a voice is.
    const step = Math.min(0.09, (to - from) / words.length)
    words.forEach((w, i) => {
      let at = i ? Math.max(words[i - 1].from + step, w.from) : from
      const hole = gaps.find(([a, b]) => at >= a && at < b && b < to)
      if (hole) at = hole[1]
      w.from = Math.min(at, to - step * (words.length - i))
    })
    words.forEach((w, i) => {
      const next = words[i + 1]?.from ?? to,
        hole = gaps.find(([a, b]) => a > w.from && b <= next + 0.02)
      w.to = Math.max(w.from + 0.03, Math.min(next, hole?.[0] ?? next))
    })
  }
  return lines
}
/** Which line is said again later, with the same beginning. */
function repeats(lines) {
  const all = lines.map((x) => x.words.map((w) => plain(w.text)).filter(Boolean))
  return all.map((a, i) => {
    for (let j = Math.min(all.length - 1, i + 4); j > i; j--) {
      const b = all[j]
      let same = 0
      while (same < a.length && same < b.length && a[same] === b[same]) same++
      const pool = [...b]
      const shared = a.filter((w) => pool.includes(w) && pool.splice(pool.indexOf(w), 1)).length
      if (
        (same >= 3 && same >= a.length * 0.5) ||
        (a.length > 3 && shared >= Math.max(a.length, b.length) * 0.8)
      )
        return j
    }
  })
}

/**
 * Writes down all speech. After a long silence Whisper sometimes stops and leaves out the rest, so it
 * gets the speech with short pauses. What it still leaves out is heard again, alone.
 */
async function listen({ sound, rate }, talks, { place, dir, language, prompt }) {
  const loudest = sound.reduce((n, x) => Math.max(n, Math.abs(x)), 0.01)
  const words = []
  const join = (list, near) =>
    list.reduce((out, [a, b]) => {
      const last = out.at(-1)
      if (last && a - last[1] <= near) last[1] = Math.max(b, last[1])
      else out.push([a, b])
      return out
    }, [])
  let open = talks
  for (let round = 0; round < 3 && open.length; round++) {
    const room = 0.35,
      stretches = join(
        open.map(([a, b]) => [Math.max(0, a - room), Math.min(sound.length / rate, b + room)]),
        0.05,
      )
    const total = stretches.reduce((n, [a, b]) => n + Math.ceil((b - a) * rate), 0)
    const joined = new Float32Array(total),
      map = []
    let at = 0
    for (const [a, b] of stretches) {
      const from = Math.round(a * rate),
        count = Math.min(Math.ceil((b - a) * rate), sound.length - from, total - at)
      for (let i = 0; i < count; i++) {
        const soft = Math.min(1, i / 400, (count - i) / 400)
        joined[at + i] = (sound[from + i] / loudest) * 0.9 * soft
      }
      map.push([at / rate, a, b])
      at += count
    }
    const back = (t) => {
      const [start, a, b] = map.findLast((x) => t >= x[0]) ?? map[0]
      return Math.min(b, a + t - start)
    }
    const [file, out] = ['heard.wav', 'heard.json'].map((x) => path.join(dir, x))
    writeWav(file, joined, rate)
    const threads = String(Math.max(2, Math.min(12, Math.round(availableParallelism() / 2))))
    const args = [
      'whisper',
      file,
      place,
      '--split-words',
      '-f',
      'json',
      '-l',
      language,
      '-t',
      '0',
      '-o',
      out,
      '--threads',
      threads,
    ]
    if (prompt) args.push('--prompt', prompt)
    await editor(args, 'Writing down the words')
    const found = fs
      .readFileSync(out, 'utf8')
      .split('\n')
      .filter((x) => x.trim())
      .map((x) => JSON.parse(x))
      .map((x) => ({
        text: x.text.trim().replace(/^["“”]+|["“”]+$/g, ''),
        from: back(x.start / 1000),
        to: back(x.end / 1000),
      }))
      .filter((x) => /[\p{L}\p{N}]/u.test(x.text) && !/^[[(*♪]|[\])*♪]$/.test(x.text))
    for (const x of [file, out]) fs.rmSync(x, { force: true })
    words.push(...found)
    words.sort((a, b) => a.from - b.from)
    // Where is a voice, but no word near it?
    const near = join(
      words
        .map((w) => [w.from - 0.4, Math.min(w.to, w.from + 0.4 + w.text.length * 0.11) + 0.4])
        .sort((a, b) => a[0] - b[0]),
      0,
    )
    const silent = talks.flatMap(([a, b]) => {
      const holes = []
      let from = a
      for (const [c, d] of near) {
        if (d < from || c > b) continue
        if (c > from) holes.push([from, c])
        from = Math.max(from, d)
      }
      if (from < b) holes.push([from, b])
      return holes
    })
    open = join(
      silent.filter(([a, b]) => b - a > 0.15),
      1,
    ).filter(([a, b]) => b - a > 0.9)
    if (open.length && round < 2)
      console.log(`Hearing ${open.length === 1 ? 'one place' : open.length + ' places'} again.`)
  }
  if (words.length)
    for (const [a, b] of open)
      note(`Something can be heard at ${clock(a)}-${clock(b)}, but no words were understood.`)
  return words
}

const head = `# The recording, one sentence in each line: its number, its time, its words.
#   # in front of a line cuts it out. The order of the lines is the order of the video.
#   [words] in brackets are cut out of a line. Other corrections change only the captions.
#   keep 12.5-14       keeps a part of the recording where nobody speaks
#   fast 20-35 x8      keeps it, but plays it 8 times as fast and without sound
# What stands after <- is a remark and changes nothing.
`

async function words() {
  if (!target) fail('Name the recording, for example: cut.mjs words talk.mp4 --name talk')
  const file = path.resolve(target)
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) fail('There is no file ' + file)
  const name = option('name')
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name ?? '')) fail('Give the video a name: --name talk')
  const language = option('language', 'auto')
  if (!/^[a-z]{2,3}(-[A-Za-z]+)?$|^auto$/.test(language))
    fail('--language is a code such as en, vi or de.')
  const chosen = option('model', 'small')
  if (!models[chosen]) fail('--model is base, small or turbo.')
  const dir = path.resolve('videos', name),
    edit = path.join(dir, 'edit.txt')
  if (fs.existsSync(edit)) fail(`${edit} exists already. Take another name, or delete the folder first.`)
  let about
  try {
    about = Object.values(JSON.parse(await editor(['info', file, '--json'])))[0]
  } catch {}
  const video = about?.video?.[0]
  if (!video && !about?.audio?.length) fail('This file is no video or sound that can be read: ' + file)
  if (!about.audio?.length)
    fail('The recording has no sound. It is cut by its words, so it needs a voice.')
  fs.mkdirSync(dir, { recursive: true })
  const sound = path.join(dir, 'sound.wav'),
    clip = path.join(dir, 'clip.mp4')
  console.log('Preparing the recording. A long one takes a while.')
  await editor(
    [
      file,
      '--edit',
      'none',
      '-vn',
      '-c:a',
      'pcm_s16le',
      '-ar',
      '48000',
      '-o',
      sound,
      '-q',
      '--progress',
      'none',
    ],
    'Reading the sound',
  )
  if (video) {
    // A key picture twice a second, so that every moment is there at once, and a format every browser plays.
    const [w, h] = video.resolution ?? [1920, 1080],
      rate = Math.min(
        60,
        Number(
          String(video.fps ?? '30')
            .split('/')
            .reduce((a, b) => a / b),
        ) || 30,
      )
    const small = Math.min(1, 1920 / Math.max(w, h))
    const args = [
      file,
      '--edit',
      'none',
      '-an',
      '-sn',
      '-dn',
      '-c:v',
      'h264',
      '-crf',
      '18',
      '-g',
      String(Math.round(rate / 2)),
      '-pix_fmt',
      'yuv420p',
      '-preset',
      'fast',
      '--no-partial-lossless',
    ]
    if (small < 1) args.push('--scale', small.toFixed(4))
    await editor([...args, '-o', clip, '-q', '--progress', 'none'], 'Preparing the picture')
  }
  for (const side of ['sound.srt', 'clip.srt']) fs.rmSync(path.join(dir, side), { force: true })
  const voice = readWav(sound),
    { talks } = hear(voice),
    length = voice.sound.length / voice.rate
  let list = []
  if (talks.length) {
    const place = await model(chosen)
    console.log(`Writing down ${clock(length)} of speech with the ${chosen} model ...`)
    list = await listen(voice, talks, { place, dir, language, prompt: option('prompt') })
  }
  const lines = list.length ? sentences(list, talks) : []
  const again = repeats(lines)
  const text = lines.map((line, i) => {
    const said = line.words.map((w) => (filler.test(plain(w.text)) ? `[${w.text}]` : w.text)).join(' ')
    const mark = again[i] === undefined ? '' : `  <- said again in ${again[i] + 1}`
    return `${mark ? '# ' : ''}${i + 1}  ${clock(line.from)}-${clock(line.to)}  ${said}${mark}`
  })
  if (!lines.length) text.push(`keep 0-${length.toFixed(1)}`)
  fs.writeFileSync(edit, head + '\n' + text.join('\n') + '\n')
  const round = (x) => Math.round(x * 100) / 100
  fs.writeFileSync(
    path.join(dir, 'words.json'),
    JSON.stringify(
      {
        clip: video ? 'clip.mp4' : null,
        sound: 'sound.wav',
        size: video ? shapeOf(clip) : '1920x1080',
        length: round(length),
        lines: lines.map((x) => ({
          from: round(x.from),
          to: round(x.to),
          words: x.words.map((w) => [w.text, round(w.from), round(w.to)]),
        })),
      },
      null,
      1,
    ) + '\n',
  )
  console.log(text.join('\n'))
  const spoken = lines.reduce((n, x) => n + x.to - x.from, 0)
  console.log(
    `\n${path.relative('.', edit)}: ${lines.length} sentences, ${clock(spoken)} of speech in ${clock(length)}.` +
      (lines.length ? '' : ' Nobody speaks in this recording.'),
  )
  if (again.some((x) => x !== undefined))
    console.log('Sentences that are said again are marked with #. Check that the later one is better.')
  report()
  console.log('Next: read edit.txt, decide what stays, then run cut.')
}

// ---------------------------------------------------------------- the cut

/** Reads edit.txt: what stays, in its order. */
function plan(dir, data) {
  const items = [],
    wrong = []
  fs.readFileSync(path.join(dir, 'edit.txt'), 'utf8')
    .split(/\r?\n/)
    .forEach((row, i) => {
      const text = row.replace(/<-.*$/, '').trim()
      if (!text || text.startsWith('#')) return
      const say = (why) => wrong.push(`Line ${i + 1} of edit.txt: ${why}\n    ${row}`)
      const other = text.match(/^(keep|fast)\s+([\d:.]+)\s*-\s*([\d:.]+)(?:\s+x([\d.]+))?$/)
      if (other) {
        const [from, to] = [moment(other[2]), moment(other[3])]
        if (!(to > from) || to > data.length + 0.2)
          return say(`the time has to be inside of 0-${data.length}.`)
        const rate = other[1] === 'fast' ? Number(other[4] ?? 8) : 1
        if (!(rate >= 1 && rate <= 60)) return say('fast is between x1 and x60.')
        return items.push({ from, to, rate })
      }
      const m = text.match(/^(\d+)\s+(?:[\d:.]+\s*-\s*[\d:.]+\s+)?(.*)$/)
      if (!m) return say('it has to start with a number, #, keep or fast.')
      const line = data.lines[m[1] - 1]
      if (!line) return say(`there is no sentence ${m[1]}.`)
      if ((m[2].match(/\[/g) ?? []).length !== (m[2].match(/\]/g) ?? []).length)
        return say('a bracket is not closed.')
      if (m[2]) items.push({ n: Number(m[1]), line, text: m[2] })
      else say('the words are missing. To cut a sentence put # in front.')
    })
  if (wrong.length) fail(wrong.join('\n'))
  if (!items.length) fail('In edit.txt nothing stays. Take the # away from at least one line.')
  return items
}
/** The format that fits a clip. Phones often store the picture on its side, with a note to turn it. */
function shapeOf(clip) {
  const data = fs.readFileSync(clip),
    at = data.indexOf('tkhd', 0, 'latin1')
  const matrix = at + 8 + (data[at + 4] ? 32 : 20) + 16
  let [w, h] = [data.readUInt32BE(matrix + 36), data.readUInt32BE(matrix + 40)]
  if (data.readInt32BE(matrix) === 0) [w, h] = [h, w]
  return w / h > 1.25 ? '1920x1080' : w / h < 0.8 ? '1080x1920' : '1080x1080'
}
/** Gives the words of the caption their times, also when somebody has corrected them. */
function match(line, text) {
  const mine = []
  let out = false
  for (const piece of text.split(/(\[|\]|\s+)/)) {
    if (piece === '[') out = true
    else if (piece === ']') out = false
    else if (piece?.trim()) mine.push({ text: piece, out })
  }
  const theirs = line.words,
    [a, b] = [mine.map((x) => plain(x.text)), theirs.map((x) => plain(x[0]))]
  const best = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      best[i][j] = a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1])
  let i = 0,
    j = 0
  const known = []
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) known.push([i++, j++])
    else if (best[i + 1][j] >= best[i][j + 1]) i++
    else j++
  }
  // Words that were changed share the time of the words they stand for.
  let [lastI, lastJ] = [-1, -1]
  for (const [ki, kj] of [...known, [a.length, b.length]]) {
    const free = ki - lastI - 1
    if (free > 0) {
      const from = kj - lastJ > 1 ? theirs[lastJ + 1][1] : (theirs[lastJ]?.[2] ?? line.from),
        to = kj - lastJ > 1 ? theirs[kj - 1][2] : (theirs[kj]?.[1] ?? line.to)
      for (let k = 0; k < free; k++)
        Object.assign(mine[lastI + 1 + k], {
          from: from + ((to - from) * k) / free,
          to: from + ((to - from) * (k + 1)) / free,
        })
    }
    if (mine[ki]) Object.assign(mine[ki], { from: theirs[kj][1], to: theirs[kj][2] })
    ;[lastI, lastJ] = [ki, kj]
  }
  return mine
}

function cut() {
  const dir = path.resolve(target ?? '')
  if (!target || !fs.existsSync(path.join(dir, 'edit.txt')))
    fail(`There is no edit.txt in ${dir}. Start with: cut.mjs words FILE --name NAME`)
  const data = JSON.parse(fs.readFileSync(path.join(dir, 'words.json'), 'utf8'))
  const pause = Number(option('pause', 0.3))
  if (!(pause >= 0.06 && pause <= 2))
    fail('--pause is the silence between sentences in seconds, between 0.06 and 2.')
  const voice = readWav(path.resolve(dir, data.sound)),
    { loud, talks } = hear(voice)
  const items = plan(dir, data)
  const before = Math.min(0.2, pause * 0.4),
    after = Math.min(0.2, pause * 0.6)
  const parts = [],
    lines = []
  /** Room at both ends, but never so much that a word outside can be heard. */
  const open = (from, to) => {
    const last = talks.findLast((x) => x[1] <= from + 0.03),
      next = talks.find((x) => x[0] >= to - 0.03)
    return [
      Math.max(0, from - before, last ? last[1] + Math.min(0.04, (from - last[1]) / 2) : 0),
      Math.min(
        data.length,
        to + after,
        next ? next[0] - Math.min(0.04, (next[0] - to) / 2) : data.length,
      ),
    ]
  }
  for (const item of items) {
    if (!item.line) {
      parts.push({ from: item.from, to: item.to, rate: item.rate })
      continue
    }
    const all = match(item.line, item.text)
    const runs = []
    all.forEach((w, i) => {
      if (w.out) return
      if (!i || all[i - 1].out) runs.push([])
      runs.at(-1).push(w)
    })
    const kept = []
    runs.forEach((run) => {
      const [first, last] = [all.indexOf(run[0]), all.indexOf(run.at(-1))]
      // A border inside of the sentence goes to the quietest place near it.
      let from = first ? quiet(loud, run[0].from) : item.line.from,
        to = last < all.length - 1 ? quiet(loud, all[last + 1].from) : item.line.to
      if (to - from < 0.06) to = from + 0.06
      const edge = open(from, to)
      if (!first) from = edge[0]
      if (last === all.length - 1) to = edge[1]
      // Long silence inside of a sentence gets short.
      let at = from
      for (const [i, x] of talks.entries()) {
        const next = talks[i + 1]
        if (!next || x[1] <= at || next[0] >= to || next[0] - x[1] < Math.max(0.7, pause * 1.8)) continue
        parts.push({ from: at, to: x[1] + after, rate: 1, n: item.n })
        at = next[0] - before
      }
      parts.push({ from: at, to, rate: 1, n: item.n })
      kept.push(...run)
    })
    lines.push({ n: item.n, kept })
  }
  // Neighbours that belong together become one part.
  const joined = []
  for (const p of parts) {
    const last = joined.at(-1)
    if (last && last.rate === 1 && p.rate === 1 && p.from >= last.from && p.from - last.to < 0.03)
      last.to = Math.max(last.to, p.to)
    else joined.push({ ...p })
  }
  let at = 0
  for (const p of joined) {
    p.at = at
    at += (p.to - p.from) / p.rate
  }
  const length = at
  const round = (x) => Math.round(x * 1000) / 1000
  /** Where a second of the recording is in the cut. A line may be there twice, so it never goes back. */
  const where = (t, last) => {
    for (const p of joined) {
      const at = p.at + Math.min(p.to - p.from, Math.max(0, t - p.from))
      if (p.rate === 1 && t >= p.from - 0.05 && t <= p.to + 0.05 && at >= last - 0.12) return at
    }
  }
  let last = 0
  const told = lines
    .filter((x) => x.kept.length)
    .map(({ n, kept }) => {
      const words = kept.map((w) => {
        const from = Math.max(last, where(w.from, last) ?? last),
          to = Math.max(from + 0.04, where(w.to, last) ?? from + 0.1)
        last = from
        return [w.text, round(from), round(to)]
      })
      return { n, from: words[0][1], to: words.at(-1)[2], words }
    })

  // The sound: each part with soft ends, and nothing under the parts that run fast.
  const { rate, sound } = voice,
    mixed = new Float32Array(Math.ceil(length * rate)),
    fade = Math.round(0.03 * rate)
  for (const p of joined) {
    if (p.rate !== 1) continue
    const count = Math.round((p.to - p.from) * rate),
      from = Math.round(p.from * rate),
      to = Math.round(p.at * rate)
    for (let i = 0; i < count && to + i < mixed.length; i++) {
      const edge = Math.min(1, i / fade, (count - 1 - i) / fade)
      mixed[to + i] += (sound[from + i] ?? 0) * Math.sin((edge * Math.PI) / 2) ** 2
    }
  }
  writeWav(path.join(dir, 'cut.wav'), mixed, rate)
  const result = {
    src: data.clip,
    sound: 'cut.wav',
    length: round(length),
    parts: joined.map((p) => ({
      from: round(p.from),
      to: round(p.to),
      at: round(p.at),
      ...(p.rate !== 1 && { rate: p.rate }),
    })),
    lines: told,
  }
  fs.writeFileSync(path.join(dir, 'cut.js'), 'window.cut = ' + JSON.stringify(result, null, 1) + '\n')

  const page = path.join(dir, 'index.html')
  if (!fs.existsSync(page)) {
    const size = option('size') ?? data.size ?? '1920x1080'
    if (!/^\d{3,4}x\d{3,4}$/.test(size)) fail('--size looks like 1080x1920.')
    const [width, height] = size.split('x')
    const form = fs.readFileSync(path.join(here, 'recording.html'), 'utf8')
    // A recording without a picture gets a page with only the words.
    const fitting = data.clip ? form : form.replace(/ *<!-- data-moves[\s\S]*?<\/div>\n/, '')
    fs.writeFileSync(
      page,
      fitting
        .replaceAll('{width}', width)
        .replaceAll('{height}', height)
        .replaceAll('{name}', path.basename(dir))
        .replaceAll('{clip}', data.clip ?? '')
        .replaceAll('{first}', told[0]?.n ?? 1),
    )
    console.log('Made ' + path.relative('.', page))
  }
  for (const name of ['stage.js', 'film.js'])
    fs.copyFileSync(path.join(here, name), path.join(dir, name))
  for (const x of told)
    console.log(`@${x.n}  ${clock(x.from)}-${clock(x.to)}  ${x.words.map((w) => w[0]).join(' ')}`)
  const whole = `${clock(data.length)} became ${clock(length)}, with ${joined.length - 1} cuts.`
  console.log(whole + ' Next: reel.mjs check and look, then render.')
}

function short() {
  const from = path.resolve(target ?? ''),
    lines = rest[0]
  if (!target || !fs.existsSync(path.join(from, 'words.json')))
    fail(`There is no words.json in ${from}. Start with words.`)
  if (!/^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(lines ?? ''))
    fail('Say which lines: cut.mjs short videos/talk 4-6,9 --name tip')
  const name = option('name')
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name ?? '')) fail('Give the short video a name: --name tip')
  const size = option('size', '1080x1920')
  if (!/^\d{3,4}x\d{3,4}$/.test(size)) fail('--size looks like 1080x1920.')
  const dir = path.join(path.dirname(from), name)
  if (fs.existsSync(path.join(dir, 'edit.txt'))) fail(dir + ' exists already. Take another name.')
  const wanted = new Set(
    lines.split(',').flatMap((x) => {
      const [a, b = a] = x.split('-').map(Number)
      return Array.from({ length: Math.max(1, b - a + 1) }, (_, i) => a + i)
    }),
  )
  const data = JSON.parse(fs.readFileSync(path.join(from, 'words.json'), 'utf8'))
  const missing = [...wanted].find((n) => !data.lines[n - 1])
  if (missing) fail(`There is no sentence ${missing}. The last one is ${data.lines.length}.`)
  // Corrections and brackets of the long version stay. Lines that were cut there come back only when named alone.
  const rows = fs
    .readFileSync(path.join(from, 'edit.txt'), 'utf8')
    .split(/\r?\n/)
    .filter((row) => {
      const n = Number(row.match(/^\s*#?\s*(\d+)\s+[\d:.]+\s*-/)?.[1])
      return wanted.has(n)
    })
  fs.mkdirSync(dir, { recursive: true })
  const link = (file) => file && path.relative(dir, path.resolve(from, file)).replaceAll('\\', '/')
  fs.writeFileSync(path.join(dir, 'edit.txt'), head + '\n' + rows.join('\n') + '\n')
  fs.writeFileSync(
    path.join(dir, 'words.json'),
    JSON.stringify({ ...data, clip: link(data.clip), sound: link(data.sound), size }, null, 1) + '\n',
  )
  console.log(rows.join('\n'))
  console.log(
    `Made ${path.relative('.', dir)}. It uses the picture of ${path.basename(from)}, so keep both folders together.`,
  )
  console.log(`Next: cut.mjs cut ${path.relative('.', dir)}`)
}

const commands = { words, cut, short }
if (!commands[command])
  fail(
    'Use: words FILE --name NAME, cut DIR, or short DIR LINES --name NAME. What they do stands at the top of cut.mjs.',
  )
await commands[command]()
