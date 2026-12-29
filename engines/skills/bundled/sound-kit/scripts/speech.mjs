/*
 * Speech from a text. The script is plain Markdown with the voices at its top. Piper reads each
 * sentence on this computer, and this file puts the sentences together: pauses, one level for all
 * voices, a small room, music at the start and the end, and the loudness of a podcast.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { fail, note } from './browser.mjs'
import * as dsp from './dsp.mjs'
import { readWav } from './pack.mjs'

const { clamp, gain, pair, random, rate } = dsp

/** Voices with a licence for commercial work, as their model cards say. */
export const known = [
  {
    id: 'en_US-ljspeech-high',
    who: 'English (US), woman, clear reader',
    size: 114,
    licence: 'public domain',
    sum: '5d4f08ba6a2a48c44592eed3ce56bf85e9de3dd4e20df90541ae68a8310c029a',
  },
  {
    id: 'en_US-norman-medium',
    who: 'English (US), man, deep and calm',
    size: 64,
    licence: 'public domain',
    sum: 'b9739443232a80a59c7d18810dd856899bf16a7964725f5ab81ea49b1351cb71',
  },
  {
    id: 'en_US-kristin-medium',
    who: 'English (US), woman, friendly',
    size: 64,
    licence: 'public domain',
    sum: '5849957f929cbf720c258f8458692d6103fff2f0e3d3b19c8259474bb06a18d4',
  },
  {
    id: 'en_US-john-medium',
    who: 'English (US), man',
    size: 64,
    licence: 'public domain',
    sum: '789c6c875726e627ddee93d51d8727859abe9c091c3d141591f4b83c2072e988',
  },
  {
    id: 'en_US-bryce-medium',
    who: 'English (US), man',
    size: 64,
    licence: 'public domain',
    sum: 'dc9caa6c313199ffb5ac698b6e542fa6cba388aeaf2731e25262e33b9810aef1',
  },
  {
    id: 'en_US-joe-medium',
    who: 'English (US), man',
    size: 63,
    licence: 'CC0',
    sum: 'abf4b998e34045cbd00eaf050de2de620f81ded6eb8b85a24b022a1c2b3f08d2',
  },
  {
    id: 'en_GB-cori-high',
    who: 'English (UK), woman',
    size: 114,
    licence: 'public domain',
    sum: '470b4dd634c98f8a4850d7626ffc3dfc90774628eeef6605a6dd8f88f30a5903',
  },
  {
    id: 'vi_VN-vais1000-medium',
    who: 'Vietnamese, woman',
    size: 63,
    licence: 'CC BY 4.0',
    credit: 'Voice: VAIS-1000 (CC BY 4.0)',
    sum: '0567643f67b8329a46b3f0b549befc58e1e7e21ef558677768068d23a41d8471',
  },
  {
    id: 'de_DE-thorsten-high',
    who: 'German, man',
    size: 114,
    licence: 'CC0',
    sum: '9df1c43c61149ef9b39e618e2b861fbe41e1fcea9390b2dac62e8761573ea4f1',
  },
  {
    id: 'fr_FR-siwis-medium',
    who: 'French, woman',
    size: 63,
    licence: 'CC BY 4.0',
    credit: 'Voice: SIWIS (CC BY 4.0)',
    sum: 'b1d946fd68d0347155fa59bce0a018924abbef3c1561181db45ca463d83963ef',
  },
  {
    id: 'es_ES-davefx-medium',
    who: 'Spanish (Spain), man',
    size: 63,
    licence: 'CC0',
    sum: 'd2c9224e122321aac3c33343957fff4d0f465226cb74c66b0f520ca3f8c0dd07',
  },
]
const paces = { calm: 1.25, normal: 1, lively: 0.8 }
const keys =
  'title, author, series, about, language, voice NAME, read WORD, pace, titles, music, music-start, music-under, music-end, look'

// ---------------------------------------------------------------- the script

const plain = (text) =>
  text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]{1,3}(\S(?:.*?\S)?)[*_`]{1,3}/g, '$1')
    .replace(/^\s*(?:[-*+>]|\d+\.)\s+/, '')
    .replace(/\s+/g, ' ')
    .trim()
const short =
  /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|St|Prof|Jr|Sr|No|vs|etc|approx|e\.g|i\.e|TP|ThS|TS|GS|PGS|Tr|\p{Lu})\.$/u
/** Cuts a paragraph into sentences, and leaves "Dr. Lee" and "3.5" in one piece. */
function sentences(text, language) {
  const out = []
  for (const { segment } of new Intl.Segmenter(language, { granularity: 'sentence' }).segment(text)) {
    const last = out.at(-1)
    if (
      last &&
      (short.test(last.trim()) || /^[\p{Ll}\d]/u.test(segment) || /^["”’»)]+\s*$/.test(segment))
    )
      out[out.length - 1] += segment
    else out.push(segment)
  }
  return out.map((s) => s.trim()).filter((s) => /[\p{L}\d]/u.test(s))
}

export function readScript(source) {
  const all = source
    .replace(/^\uFEFF/, '')
    .replaceAll('\r', '')
    .normalize('NFC')
  const top = all.match(/^---\n([\s\S]*?)\n---\n/)
  if (!top)
    fail(
      'The script starts with its settings between two lines of ---. For example:\n---\ntitle: The Last Tram\nlanguage: en\nvoice Ana: en_US-ljspeech-high\n---',
    )
  const s = { language: 'en', pace: 'normal', voices: [], read: [], look: {}, items: [], credits: [] },
    set = {}
  for (const line of top[1].split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue
    const [, key, value] =
      line.match(/^([^:]+?)\s*:\s*(.*)$/) ?? fail('This setting has no colon: ' + line)
    const own = key.match(/^(voice|read)\s+(.+)$/)
    if (own?.[1] === 'voice') {
      const [id, ...more] = value.split(',').map((x) => x.trim())
      if (!/^[a-z]{2,3}_[A-Z]{2}-[\w]+-(x_low|low|medium|high)$/.test(id))
        fail(
          `Voice ${own[2]}: "${id}" does not look like en_US-ljspeech-high. The list: sound.mjs list voices`,
        )
      const voice = { name: own[2].trim(), id, speed: 1, pitch: 0 }
      for (const x of more) {
        const [, what, n] =
          x.match(/^(speed|pitch|pan)\s+(-?\d+(?:\.\d+)?)$/) ??
          fail(
            `Voice ${voice.name}: after the name come only speed, pitch or pan, as in "speed 0.95, pitch -2".`,
          )
        voice[what] = Number(n)
      }
      if (voice.speed < 0.6 || voice.speed > 1.6)
        fail(`Voice ${voice.name}: speed goes from 0.6 to 1.6.`)
      if (Math.abs(voice.pitch) > 5)
        fail(
          `Voice ${voice.name}: pitch goes from -5 to 5 half steps. Beyond that it is no person any more.`,
        )
      s.voices.push(voice)
    } else if (own) s.read.push([own[2].trim(), value])
    else if (
      [
        'title',
        'author',
        'series',
        'about',
        'language',
        'pace',
        'titles',
        'music',
        'music-start',
        'music-under',
        'music-end',
        'look',
      ].includes(key)
    )
      set[key] = value
    else fail(`There is no setting "${key}". Settings: ${keys}`)
  }
  Object.assign(s, {
    title: set.title,
    author: set.author,
    series: set.series,
    about: set.about,
    music: set.music,
  })
  if (!s.title) fail('The script needs a title.')
  if (set.language) s.language = set.language
  if (!/^[a-z]{2}(-[A-Z]{2})?$/.test(s.language)) fail('language is two letters, for example en or vi.')
  if (set.pace) s.pace = paces[set.pace] ? set.pace : fail('pace is calm, normal or lively.')
  if (!s.voices.length) {
    const first =
      known.find((v) => v.id.startsWith(s.language.slice(0, 2) + '_')) ??
      fail(`Name a voice for "${s.language}", for example: voice Reader: it_IT-paola-medium`)
    s.voices.push({ name: 'Reader', id: first.id, speed: 1, pitch: 0 })
  }
  s.voices.forEach((v, i) => (v.pan ??= s.voices.length > 1 ? (i % 2 ? 0.14 : -0.14) : 0))
  const seconds = (name, usual) => {
    if (set[name] === undefined) return usual
    const n = Number(set[name])
    return n >= 0 && n <= 120 ? n : fail(`${name} is a number of seconds from 0 to 120.`)
  }
  s.start = seconds('music-start', 5)
  s.under = seconds('music-under', 10)
  s.end = seconds('music-end', 8)
  if (set.look) {
    const [back, ink, accent] = set.look.split(/\s+/)
    if (![back, ink, accent].every((x) => /^#[\da-f]{6}$/i.test(x ?? '')))
      fail('look holds three colours: paper, text and accent, as in "#f6efe2 #2a211b #a8432f".')
    s.look = { back, ink, accent }
  }
  const titles = set.titles ?? (s.voices.length > 1 ? 'silent' : 'read')
  if (!['read', 'silent'].includes(titles)) fail('titles is read or silent.')

  // The body: chapters, paragraphs, marks
  let voice = s.voices[0],
    chapter = -1,
    block = -1
  const names = new Map(s.voices.map((v) => [v.name.toLowerCase(), v]))
  const chapters = []
  for (const part of all.slice(top[0].length).split(/\n\s*\n/)) {
    const rows = part
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean)
    let text = []
    const flush = () => {
      if (!text.length) return
      let words = text.join(' ')
      text = []
      const who = words.match(/^\**([\p{L}][\p{L}\d .'-]{0,24}?)\**\s*:\**\s+/u)
      if (who && names.has(who[1].toLowerCase())) {
        voice = names.get(who[1].toLowerCase())
        words = words.slice(who[0].length)
      } else if (who && s.voices.length > 1 && who[1].split(' ').length < 3)
        note(
          `A paragraph starts with "${who[1]}:", but no voice has that name. It is read aloud as text.`,
        )
      block++
      if (chapter < 0) {
        chapters.push({ title: s.title, untitled: true })
        chapter = 0
      }
      for (const x of sentences(plain(words), s.language))
        s.items.push({ kind: 'line', text: x, voice, block, chapter })
    }
    for (const row of rows) {
      const head = row.match(/^#{1,4}\s+(.+)$/),
        mark = row.match(/^\[(pause|music)(?:\s+(\d+(?:\.\d+)?))?\]$/i),
        name = row.match(/^\**([\p{L}][\p{L}\d .'-]{0,24}?)\**\s*:\**\s/u)
      if (head) {
        flush()
        chapters.push({ title: plain(head[1]) })
        chapter++
        s.items.push({ kind: 'chapter', chapter })
        if (titles === 'read')
          s.items.push({
            kind: 'line',
            text: plain(head[1]),
            voice: s.voices[0],
            block: ++block,
            chapter,
            title: true,
          })
      } else if (mark) {
        flush()
        const kind = mark[1].toLowerCase()
        if (kind === 'music' && !s.music)
          fail('The script has a [music] mark, but no `music:` at its top.')
        s.items.push({ kind, seconds: Number(mark[2] ?? (kind === 'music' ? 5 : 1)) })
      } else {
        // Each line with a name is a turn of its own, also without an empty line in between.
        if (name && names.has(name[1].toLowerCase())) flush()
        text.push(row)
      }
    }
    flush()
  }
  s.chapters = chapters
  if (!s.items.some((x) => x.kind === 'line')) fail('The script has no text below its settings.')
  s.credits = [...new Set(s.voices.map((v) => known.find((k) => k.id === v.id)?.credit).filter(Boolean))]
  for (const v of s.voices)
    if (!known.some((k) => k.id === v.id))
      note(
        `The licence of ${v.id} was not checked. Read its model card before you publish: https://huggingface.co/rhasspy/piper-voices`,
      )
  return s
}

// ---------------------------------------------------------------- the voices

/** A sound that lasts longer than this at normal speed, in seconds, is a fault of the voice. */
export const stuck = 0.3

/*
 * Runs in Python. The model knows how long each of its sounds is, but does not tell. One more
 * entry in its list of results makes it tell, and so every word gets its exact time.
 */
const speaker = `
import hashlib, json, re, sys, wave
from pathlib import Path
import onnxruntime
from piper_tts import PiperVoice
from piper_tts.config import PiperConfig, SynthesisConfig
from piper_tts.download_voices import download_voice
job = json.load(sys.stdin)
place = Path(job["place"]); place.mkdir(parents=True, exist_ok=True)
def field(n, body):
    out, k = bytearray([n << 3 | 2]), len(body)
    while k > 127: out.append(k & 127 | 128); k >>= 7
    out.append(k)
    return bytes(out) + body
def opened(name, sum):
    model, about = place / (name + ".onnx"), place / (name + ".onnx.json")
    fresh = not (model.exists() and about.exists())
    if fresh:
        print("LOAD" + name, flush=True)
        download_voice(name, place)
    raw = model.read_bytes()
    if fresh and sum and hashlib.sha256(raw).hexdigest() != sum:
        model.unlink()
        sys.exit("The voice " + name + " has the wrong checksum. Try again later.")
    config = PiperConfig.from_dict(json.loads(about.read_text(encoding="utf-8")))
    times = set(re.findall(rb"[\\w./]*Ceil_output_0", raw))
    if len(times) == 1: raw += field(7, field(12, field(1, times.pop())))
    session = onnxruntime.InferenceSession(raw, providers=["CPUExecutionProvider"])
    return PiperVoice(session=session, config=config)
letters = lambda list: [p for p in list if p.strip() and p not in "ˈˌ.,;:!?()\\"^$_-—–…"]
for name, part in job["voices"].items():
    voice = opened(name, part.get("sum"))
    for line in part["lines"]:
        # Now and then one sound of a short sentence gets stuck for a second. Then it is
        # read again, each time with less chance in the lengths.
        best = None
        for chance in (None, None, 0.5, 0.3, 0.1, 0.0):
            how = SynthesisConfig(length_scale=(voice.config.length_scale or 1) * line["slow"], noise_w_scale=chance, normalize_audio=False)
            sound, marks, at = b"", [], 0
            for chunk in voice.synthesize(line["text"], how, include_alignments=True):
                sound += chunk.audio_int16_bytes
                for a in chunk.phoneme_alignments or []:
                    marks.append((a.phoneme, at, at + int(a.num_samples)))
                    at += int(a.num_samples)
                at = len(sound) // 2
            held = 0
            if spoken := [m for m in marks if letters([m[0]])]:
                held = max([m[2] - m[1] for m in spoken] + [1.5 * (spoken[-1][2] - spoken[0][1]) / len(spoken)])
            held = held / voice.config.sample_rate / line["slow"]
            if best is None or held < best[0]: best = (held, sound, marks)
            if best[0] < ${stuck}: break
        held, sound, marks = best
        with wave.open(line["file"], "wb") as out:
            out.setnchannels(1); out.setsampwidth(2); out.setframerate(voice.config.sample_rate)
            out.writeframes(sound)
        # Which sounds belong to which word: each word is looked up alone, and its share is taken.
        words = line["text"].split()
        said = ["".join(p for s in voice.phonemize(w) for p in s) for w in words]
        heard = [m for m in marks if letters([m[0]])]
        count = [max(1, len(letters(list(s)))) if letters(list(s)) else 0 for s in said]
        total, seen, times = sum(count) or 1, 0, []
        groups, open_ = [], False
        for m in marks:
            if letters([m[0]]):
                if not open_: groups.append([m[1], m[2]])
                groups[-1][1] = m[2]; open_ = True
            elif m[0] == " ": open_ = False
        exact = len(groups) == len([c for c in count if c])
        k = 0
        for c in count:
            if not c or not heard: times.append(None); continue
            if exact: times.append(groups[k]); k += 1
            else:
                a = heard[min(len(heard) - 1, int(seen / total * len(heard)))][1]
                seen += c
                times.append([a, heard[max(0, min(len(heard), round(seen / total * len(heard))) - 1)][2]])
        print("LINE" + json.dumps({"id": line["id"], "said": said, "times": times, "held": round(held, 3), "rate": voice.config.sample_rate}), flush=True)
`
/** Reads all lines that have no recording yet. Recordings stay in the folder of the script. */
export async function record(script, dir, again = []) {
  const out = path.join(dir, 'voice'),
    book = path.join(out, 'voice.json')
  let made = { takes: {}, lines: {} }
  if (fs.existsSync(book))
    try {
      made = JSON.parse(fs.readFileSync(book, 'utf8'))
    } catch {
      fail(near(book) + ' is damaged. Delete the folder "voice", then all lines are read again.')
    }
  const lines = script.items.filter((x) => x.kind === 'line')
  for (const n of again) if (!lines[n - 1]) fail(`There is no sentence ${n}. There are ${lines.length}.`)
  const jobs = {}
  lines.forEach((line, i) => {
    const { voice } = line
    let text = line.text
    for (const [word, how] of script.read)
      text = text.replace(
        new RegExp(
          `(?<![\\p{L}\\d])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d])`,
          'gu',
        ),
        how,
      )
    // Signs that a voice would read by name or stumble over.
    text = text
      .replace(/[“”«»„"]/g, '')
      .replace(/\s*[–—]\s*/g, ', ')
      .replace(/\s+/g, ' ')
      .replace(/^, |, $/g, '')
      .trim()
    const base = `${voice.id} ${voice.speed} ${voice.pitch} ${text}`
    if (again.includes(i + 1)) made.takes[base] = (made.takes[base] ?? 0) + 1
    line.spoken = text
    line.id = createHash('sha256')
      .update(base + (made.takes[base] ?? 0))
      .digest('hex')
      .slice(0, 16)
    line.file = path.join(out, line.id + '.wav')
    if (made.lines[line.id] && fs.existsSync(line.file)) return
    const job = (jobs[voice.id] ??= { sum: known.find((k) => k.id === voice.id)?.sum, lines: [] })
    if (!job.lines.some((x) => x.id === line.id))
      job.lines.push({ id: line.id, text, file: line.file, slow: 2 ** (voice.pitch / 12) / voice.speed })
  })
  const count = Object.values(jobs).reduce((n, j) => n + j.lines.length, 0)
  if (count) {
    fs.mkdirSync(out, { recursive: true })
    console.log(
      `Reading ${count} sentence${count > 1 ? 's' : ''} with ${Object.keys(jobs).join(' and ')}.`,
    )
    const args = [
      'run',
      '--no-project',
      '--python',
      '3.13',
      '--with',
      'piper-tts==1.9.2',
      'python',
      '-X',
      'utf8',
      '-c',
      speaker,
    ]
    await new Promise((ok) => {
      const child = spawn('uv', args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, PYTHONUTF8: '1' },
      })
      let text = '',
        log = ''
      child.stdout.setEncoding('utf8').on('data', (data) => {
        const rows = (text + data).split('\n')
        text = rows.pop()
        for (const row of rows)
          if (row.startsWith('LOAD'))
            console.log(
              `Loading the voice ${row.slice(4).trim()}, once: ${known.find((k) => k.id === row.slice(4).trim())?.size ?? 'about 60'} MB from huggingface.co/rhasspy/piper-voices.`,
            )
          else if (row.startsWith('LINE')) {
            const { id, ...more } = JSON.parse(row.slice(4))
            made.lines[id] = more
          }
      })
      child.stderr.on('data', (data) => (log += data))
      child.on('error', () =>
        fail('uv was not found. It is needed for the voices: https://docs.astral.sh/uv'),
      )
      child.on('exit', (code) => (code ? fail('The voice did not work:\n' + log.slice(-900)) : ok()))
      child.stdin.on('error', () => {})
      child.stdin.end(
        JSON.stringify({ place: path.join(homedir(), '.cache', 'reel-voices'), voices: jobs }),
      )
    })
    const used = new Set(lines.map((l) => l.id))
    for (const id of Object.keys(made.lines)) if (!used.has(id)) delete made.lines[id]
    for (const name of fs.readdirSync(out))
      if (/^[\da-f]{16}\.wav$/.test(name) && !used.has(name.slice(0, 16)))
        fs.rmSync(path.join(out, name), { force: true })
    fs.writeFileSync(book, JSON.stringify(made, null, 1) + '\n')
  }
  for (const line of lines) Object.assign(line, made.lines[line.id])
}
const near = (file) => path.relative('.', file).replaceAll('\\', '/')

// ---------------------------------------------------------------- putting it together

/** The first and last moment with sound, with a little air around them. */
function edges(x) {
  const n = 240,
    power = []
  let top = 0
  for (let at = 0; at < x.length; at += n) {
    let sum = 0
    for (let i = at; i < Math.min(x.length, at + n); i++) sum += x[i] ** 2
    power.push(Math.sqrt(sum / n))
    top = Math.max(top, power.at(-1))
  }
  const heard = (v) => v > top * 0.006
  const from = Math.max(0, power.findIndex(heard) * n - 1000),
    to = Math.min(x.length, (power.findLastIndex(heard) + 1) * n + 2200)
  return {
    from,
    to,
    end: dsp.db(power.slice(-3).reduce((a, b) => a + b, 0) / 3 / top),
    start: dsp.db(power[0] / top),
  }
}
/**
 * All lines in time. Gives the sound, `lines` with the time of every word, and `chapters`.
 * `bed` is music: { sound, loop, sections }, with the starts of its sections in seconds.
 */
export function assemble(script, bed) {
  const rnd = random('pauses ' + script.title),
    pace = paces[script.pace],
    items = script.items,
    lines = items.filter((x) => x.kind === 'line')
  // One voice after the other: cut, cleaned, at one level.
  for (const voice of script.voices) {
    const mine = lines.filter((l) => l.voice === voice)
    if (!mine.length) continue
    const turn = 2 ** (voice.pitch / 12)
    for (const l of mine) {
      const raw = readWav(l.file),
        x = dsp.resample(raw.sound[0], raw.rate * turn),
        e = edges(x)
      let y = [x.slice(e.from, e.to)]
      const fade = 200
      for (let i = 0; i < fade && i < y[0].length; i++) {
        y[0][i] *= i / fade
        y[0][y[0].length - 1 - i] *= i / fade
      }
      dsp.eq(y, 'high', 78, 0.7)
      dsp.eq(y, 'peak', 280, 1, -1.5)
      dsp.eq(y, 'highshelf', 6500, 0.7, 2)
      l.sound = y
      l.cut = e.end
      l.level = dsp.loudness([y[0], y[0]]).whole
      l.at = l.times.map((t) => t && t.map((v) => v / l.rate / turn - e.from / rate))
    }
    const loud = mine
        .filter((l) => l.level > -60)
        .map((l) => l.level)
        .sort((a, b) => a - b),
      middle = loud[loud.length >> 1] ?? -20
    for (const l of mine) {
      // A quiet sentence comes up a little, but a voice keeps its own ups and downs.
      const by = -20 - middle + clamp((middle - Math.max(-60, l.level)) * 0.5, -2, 3)
      l.sound = dsp.compress(
        l.sound.map((x) => x.map((v) => v * gain(by))),
        { threshold: -21, ratio: 2.4, attack: 0.008, release: 0.14 },
      )
    }
  }

  // The clock
  let t = bed ? script.start : 0.5,
    last = null,
    gap = 0
  const chapters = [],
    rests = []
  for (const x of items) {
    if (x.kind === 'pause') gap = Math.max(gap, 0) + x.seconds
    else if (x.kind === 'music') {
      if (last) {
        rests.push({ from: t, to: t + x.seconds })
        gap = x.seconds
      }
    } else if (x.kind === 'chapter') {
      if (last && gap < 1.5) gap = Math.max(gap, 1.9 * pace)
      chapters.push({ ...script.chapters[x.chapter], index: x.chapter })
    } else {
      if (last) {
        const other = last.voice !== x.voice
        let rest = last.title ? 0.95 : last.block !== x.block ? (other ? 0.34 : 0.78) : 0.4
        if (/\?["”’)]*$/.test(last.text) && other) rest *= 0.8
        if (/(…|\.\.\.)["”’)]*$/.test(last.text)) rest += 0.25
        // "Mom!" he called: the one who tells goes on at once.
        if (/[”"»]$/.test(last.text) && last.block === x.block) rest = 0.22
        t += gap || rest * pace * (1 + rnd.near(0.14))
      }
      gap = 0
      x.from = t
      if (chapters.length && chapters.at(-1).at === undefined)
        chapters.at(-1).at = chapters.length === 1 ? 0 : Math.max(0, t - 0.25)
      t += x.sound[0].length / rate
      x.to = t
      last = x
    }
  }
  if (!chapters.length || script.chapters[0].untitled)
    chapters.unshift({ ...script.chapters[0], index: 0, at: 0 })
  for (const c of chapters) c.at ??= t
  const spoken = t,
    finale = bed && script.end ? ending(bed, script.end) : null,
    total = Math.round((t + (finale ? finale.long : 1.2)) * rate)

  let voices = pair(total)
  for (const l of lines) {
    const at = Math.round(l.from * rate),
      left = Math.cos((Math.PI / 4) * (1 + l.voice.pan)) * Math.SQRT2,
      right = Math.sin((Math.PI / 4) * (1 + l.voice.pan)) * Math.SQRT2
    l.sound[0].forEach((v, i) => {
      if (at + i >= total) return
      voices[0][at + i] += v * left
      voices[1][at + i] += v * right
    })
  }
  // A small room around all voices, so that they sit at one table, and air that never stops.
  const wet = dsp.convolve(voices, dsp.room({ decay: 0.28, size: 0.16, tone: 0.45 })),
    air = dsp.noise('pink', random('air'))
  voices = voices.map((x, s) => x.map((v, i) => v + wet[s][i] * 0.09))
  const goal = -16
  const loud = dsp.loudness(voices).whole
  let sound = voices.map((x) => x.map((v) => v * gain(goal - loud)))
  if (bed) sound = scored(sound, bed, script, { lines, rests, spoken, total, goal, finale })
  for (let i = 0; i < total; i++) {
    const v = air() * 0.00045
    sound[0][i] += v
    sound[1][i] += v
  }
  let up = 0,
    out = sound
  for (let k = 0; k < 4; k++) {
    out = dsp.limit(up ? sound.map((x) => x.map((v) => v * gain(up))) : sound, -1.6)
    const miss = goal - dsp.loudness(out).whole
    if (Math.abs(miss) < 0.1) break
    up += miss
  }
  const ends = Math.round(rate * 0.3)
  for (const x of out) for (let i = 0; i < ends; i++) x[total - 1 - i] *= i / ends
  return {
    sound: out,
    pressed: -out.deepest,
    chapters,
    rests,
    bed: !!bed,
    lines: lines.map((l) => ({
      from: l.from,
      to: l.to,
      voice: l.voice.name,
      text: l.text,
      block: l.block,
      chapter: l.chapter,
      title: l.title,
      cut: l.cut,
      level: l.level,
      said: l.said,
      words: l.spoken.split(' ').length,
      written: written(l),
    })),
  }
}
/** The words as they are written, each with its time. The spoken text can have more or fewer of them. */
function written(l) {
  const words = l.text.replace(/(\p{L})'(?=\p{L})/gu, '$1’').split(/\s+/),
    same = words.length === l.at.length
  let last = l.from
  return words.map((text, i) => {
    const k = same ? i : Math.min(l.at.length - 1, Math.floor((i / words.length) * l.at.length)),
      time = l.at[k],
      from = time ? Math.max(last, Math.min(l.to, l.from + time[0])) : last,
      to = time ? Math.max(from, Math.min(l.to, l.from + time[1])) : from
    last = from
    return [text, Math.round(from * 100) / 100, Math.round(to * 100) / 100]
  })
}
/** Where the music comes in at the end: at the start of a section, so that its last chord is the last sound. */
function ending({ sound, loop, sections = [] }, wanted) {
  const all = sound[0].length / rate
  if (loop) return { from: 0, long: wanted, fade: true }
  const starts = sections.filter((s) => all - s >= 3)
  if (!starts.length) return { from: Math.max(0, all - wanted), long: Math.min(all, wanted), soft: true }
  const from = starts.reduce((a, b) => (Math.abs(all - b - wanted) < Math.abs(all - a - wanted) ? b : a))
  return { from, long: all - from + 0.25 }
}
/** Music: alone at the start, 20 dB below the voice, away, and back for the end. */
function scored(sound, bed, script, { lines, rests, spoken, total, goal, finale }) {
  const own = dsp.loudness(bed.sound).whole,
    alone = gain(goal - 2 - own),
    under = gain(goal - 20 - own),
    n = bed.sound[0].length,
    out = sound.map((x) => x.slice())
  /** Plays from a place in the piece, with a curve of [second, level]. */
  const lay = (from, start, curve) => {
    const a = Math.round(curve[0][0] * rate),
      b = Math.min(total, Math.round(curve.at(-1)[0] * rate))
    let k = 0
    for (let i = Math.max(0, a); i < b; i++) {
      const t = i / rate
      while (k < curve.length - 2 && t > curve[k + 1][0]) k++
      const [t0, v0] = curve[k],
        [t1, v1] = curve[k + 1],
        u = clamp((t - t0) / Math.max(1e-3, t1 - t0), 0, 1),
        // Even for the ear: the level moves in dB, and fades to nothing in a curve.
        v =
          v0 && v1
            ? v0 * (v1 / v0) ** u
            : v0
              ? v0 * Math.cos((Math.PI / 2) * u) ** 1.5
              : v1 * Math.sin((Math.PI / 2) * u) ** 1.5
      let p = start + i - Math.round(from * rate)
      if (p < 0) continue
      if (p >= n) {
        if (!bed.loop) return
        p %= n
      }
      out[0][i] += bed.sound[0][p] * v
      out[1][i] += bed.sound[1][p] * v
    }
  }
  // It leaves at the end of a sentence, not in the middle of one.
  const leave = (lines.find((l) => l.to >= script.start + script.under) ?? lines.at(-1)).to
  if (script.start)
    lay(0, 0, [
      [0, alone],
      [script.start - 1.3, alone],
      [script.start + 0.1, under],
      [leave, under],
      [leave + 4, 0],
    ])
  let at = Math.round((leave + 4) * rate) % n
  for (const r of rests) {
    lay(r.from - 0.4, at, [
      [r.from - 0.4, 0],
      [r.from + 0.5, alone],
      [r.to - 1, alone],
      [r.to + 0.1, under],
      [r.to + 4.5, 0],
    ])
    at = (at + Math.round((r.to - r.from) * rate)) % n
  }
  if (finale) {
    // The first beat answers the last word.
    const at = spoken + 0.2,
      end = spoken + finale.long
    lay(at, Math.round(finale.from * rate), [
      [at, finale.soft ? 0 : alone],
      [at + 0.8, alone],
      [finale.fade ? Math.max(at + 1, end - 4) : end - 0.1, alone],
      [end, finale.fade ? 0 : alone],
    ])
  }
  return out
}

// ---------------------------------------------------------------- texts

const stamp = (t, sign = ',') => {
  const ms = Math.round(t * 1000)
  return (
    [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
      .map((x) => String(x).padStart(2, '0'))
      .join(':') +
    sign +
    String(ms % 1000).padStart(3, '0')
  )
}
const clock = (t) =>
  (t >= 3600 ? Math.floor(t / 3600) + ':' : '') +
  (t >= 3600 ? String(Math.floor(t / 60) % 60).padStart(2, '0') : Math.floor(t / 60)) +
  ':' +
  String(Math.floor(t % 60)).padStart(2, '0')

export function transcript({ script, chapters, lines }) {
  const out = [script.title, ...(script.author ? [script.author] : []), '']
  let block = -1,
    chapter = -1,
    voice
  for (const l of lines) {
    if (l.chapter !== chapter) {
      chapter = l.chapter
      const c = chapters.find((x) => x.index === chapter)
      if (c && !c.untitled) out.push(`${block < 0 ? '' : '\n'}[${clock(c.at)}] ${c.title}\n`)
    }
    if (l.title) continue
    if (l.block === block) out[out.length - 1] += ' ' + l.text
    else out.push((l.voice !== voice && script.voices.length > 1 ? l.voice + ': ' : '') + l.text)
    block = l.block
    voice = l.voice
  }
  if (script.credits.length) out.push('', script.credits.join('. '))
  return out.join('\n') + '\n'
}
/** Captions of two lines at most, 42 letters each, cut at commas where that is possible. */
export function captions(lines, script) {
  const list = []
  for (const l of lines) {
    const words = l.written.map((w) => w[0]),
      place = (i) => l.written[i][1]
    let from = 0
    const parts = Math.ceil(l.text.length / 80)
    for (let p = 0; p < parts && from < words.length; p++) {
      let to = from,
        long = 0,
        best = 0
      while (to < words.length && long + words[to].length + 1 <= 84) {
        long += words[to].length + 1
        to++
        if (/[,;:.!?…]$/.test(words[to - 1]) && long > 30) best = to
      }
      if (to < words.length && best) to = best
      list.push({
        from: from ? place(from) : l.from,
        to: to < words.length ? place(to) : l.to,
        voice: l.voice,
        text: words.slice(from, to),
      })
      from = to
      if (p === parts - 1 && from < words.length) p--
    }
  }
  list.forEach((c, i) => (c.to = Math.max(c.to, Math.min(c.from + 1, list[i + 1]?.from ?? c.to))))
  const two = (words) => {
    const all = words.join(' ')
    if (all.length <= 42) return all
    let best = 1
    for (let i = 1; i < words.length; i++)
      if (
        Math.abs(words.slice(0, i).join(' ').length - all.length / 2) <
        Math.abs(words.slice(0, best).join(' ').length - all.length / 2)
      )
        best = i
    return words.slice(0, best).join(' ') + '\n' + words.slice(best).join(' ')
  }
  const many = script.voices.length > 1
  return {
    srt: list
      .map((c, i) => `${i + 1}\n${stamp(c.from)} --> ${stamp(c.to)}\n${two(c.text)}\n`)
      .join('\n'),
    vtt:
      'WEBVTT\n\n' +
      list
        .map(
          (c) =>
            `${stamp(c.from, '.')} --> ${stamp(c.to, '.')}\n${many ? `<v ${c.voice}>` : ''}${two(c.text)}\n`,
        )
        .join('\n'),
  }
}
