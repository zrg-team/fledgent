#!/usr/bin/env node
/*
 * Makes sound as files: effects for games and apps, music from notes, and speech from a text.
 * Needs Node.js 22 or later and Chrome or Edge. Only speech also needs uv. Nothing is sent anywhere.
 *
 *   sound.mjs new NAME --kind effects [--with coin,door]   a set of effects to start from
 *   sound.mjs new NAME --kind music                        a score to start from
 *   sound.mjs new NAME --kind speech [--language vi]       a script to start from
 *   sound.mjs list [effects|instruments|drums|scales|voices]   what there is to use
 *   sound.mjs check DIR                                    faults that can be measured
 *   sound.mjs look DIR [--at 30-60]                        look/sheet.png, the picture of the sound
 *   sound.mjs render DIR [--stems] [--opus]                the finished files and their page
 *   sound.mjs speak DIR [--again 3,7]                      reads the lines that are new, or some again
 *   sound.mjs listen DIR                                   compares what is heard with the text
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { fail, note, notes, openBrowser, report } from './browser.mjs'
import { checkEffect, checkMusic, checkSet, checkSpeech } from './checks.mjs'
import { rate } from './dsp.mjs'
import { loadEffects, makeAll, materialNames } from './effects.mjs'
import { drumNames, instruments, kitBanks, kitNames } from './instruments.mjs'
import { differences, listen } from './listen.mjs'
import { balance, facts, levels, octaves } from './measure.mjs'
import { compress, near, sizeOf, wav } from './pack.mjs'
import { colours, effectSheet, musicSheet, speechSheet } from './pictures.mjs'
import { recipes } from './recipes.mjs'
import { compose, load, midi, mixdown, renderTracks } from './song.mjs'
import { assemble, captions, known, readScript, record, transcript } from './speech.mjs'
import { grooves, noteName, scales } from './theory.mjs'

const here = import.meta.dirname
const [command, target, ...rest] = process.argv.slice(2)
const started = Date.now()
const own = {
  new: ['kind', 'with', 'language'],
  list: [],
  speak: ['again'],
  listen: [],
  check: [],
  look: ['at'],
  render: ['stems', 'opus'],
}
const option = (name, fallback) => {
  const i = rest.indexOf('--' + name)
  return i < 0 ? fallback : rest[i + 1] === undefined || rest[i + 1].startsWith('--') ? '' : rest[i + 1]
}
const clock = (t) =>
  t >= 60
    ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
    : `${t.toFixed(t < 10 ? 2 : 1)} s`
const f1 = (x) => x.toFixed(1)
const took = () => console.log(`Took ${((Date.now() - started) / 1000).toFixed(0)} s`)
const kinds = { effects: 'effects.mjs', music: 'song.mjs', speech: 'script.md' }

// ---------------------------------------------------------------- the folder

function folder() {
  if (!target || target.startsWith('--'))
    fail('Name the folder of the sound, for example sounds/rain-theme.')
  const dir = path.resolve(target)
  if (!fs.existsSync(dir)) fail('There is no folder ' + dir)
  const kind = Object.keys(kinds).find((k) => fs.existsSync(path.join(dir, kinds[k])))
  if (!kind)
    fail(
      `${dir} has no ${Object.values(kinds).join(', ')}. Start with: sound.mjs new NAME --kind effects, music or speech`,
    )
  return { dir, kind, file: path.join(dir, kinds[kind]), name: path.basename(dir).normalize('NFC') }
}
function create() {
  const kind = option('kind')
  if (!/^[a-z0-9][a-z0-9-]*$/.test(target ?? ''))
    fail('Give it a name such as forest-theme: small letters, digits and hyphens.')
  if (!kinds[kind]) fail('Say what it is: --kind effects, --kind music or --kind speech.')
  const dir = path.resolve('sounds', target),
    file = path.join(dir, kinds[kind])
  if (Object.values(kinds).some((name) => fs.existsSync(path.join(dir, name))))
    fail(dir + ' holds a sound already.')
  let text
  if (kind === 'effects') {
    const wanted = (option('with') || 'jump,coin,door').split(',').map((x) => x.trim())
    for (const name of wanted)
      if (!recipes[name])
        fail(`There is no effect "${name}" to start from. There are: ${Object.keys(recipes).join(', ')}`)
    // The recipes are copied as text, so that every number can be changed in the new file.
    const source = fs.readFileSync(path.join(here, 'recipes.mjs'), 'utf8').split('\n')
    const block = (name) => {
      const from = source.findIndex((line) => line === `  ${name}: {` || line === `  '${name}': {`),
        to = source.findIndex((line, i) => i > from && line === '  },')
      return source.slice(from, to + 1).map((line) => (line ? '  ' + line : line))
    }
    text = [
      `/* The guide to these layers: references/effects.md of the skill. Change pitch, length and weight`,
      ` * until every sound belongs to this game or app and to no other. */`,
      'export default {',
      `  title: '${target.replaceAll('-', ' ').replace(/^./, (x) => x.toUpperCase())}',`,
      `  about: '',`,
      `  look: { back: '#e9efe1', ink: '#1d2b22', accent: '#d9572b' },`,
      '  sounds: {',
      ...wanted.flatMap(block),
      '  },',
      '}',
      '',
    ].join('\n')
  } else if (kind === 'music') text = fs.readFileSync(path.join(here, 'template-song.mjs'), 'utf8')
  else {
    const language = option('language', 'en')
    if (!/^[a-z]{2}$/.test(language)) fail('--language is two letters, for example en or vi.')
    if (!known.some((v) => v.id.startsWith(language + '_')))
      fail(
        `There is no voice for "${language}" in the list. The list has: ${[...new Set(known.map((v) => v.id.slice(0, 2)))].join(', ')}. For others start with --language en and name a voice in the script, see references/speech.md.`,
      )
    text = fs.readFileSync(
      path.join(here, language === 'vi' ? 'template-script-vi.md' : 'template-script.md'),
      'utf8',
    )
    if (!['en', 'vi'].includes(language))
      text = [
        '---',
        'title: ' + target,
        'language: ' + language,
        `voice Reader: ${known.find((v) => v.id.startsWith(language)).id}`,
        'pace: normal',
        'look: #f4efe4 #23201c #b4472e',
        '---',
        '',
        'Write the text here.',
        '',
      ].join('\n')
  }
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(file, text)
  console.log('Made ' + near(file))
  console.log(
    kind === 'speech'
      ? 'Next: write the text, then run check and look.'
      : 'Next: make it your own, then run check and look.',
  )
}

function list() {
  const all = {
    effects: () => {
      console.log('Effects to start from: sound.mjs new NAME --kind effects --with coin,door')
      for (const group of new Set(Object.values(recipes).map((r) => r.group)))
        console.log(
          `  ${group}: ${Object.entries(recipes)
            .filter(([, r]) => r.group === group)
            .map(([name, r]) => name + (r.loop ? ' (loop)' : ''))
            .join(', ')}`,
        )
      console.log('Materials for s.hit(): ' + materialNames.join(', '))
    },
    instruments: () => {
      console.log(
        'Instruments: { play: "NAME" }. "recorded" ones come from the MuseScore General SoundFont.',
      )
      for (const role of new Set(Object.values(instruments).map((x) => x.role)))
        console.log(
          `  ${role}: ${Object.entries(instruments)
            .filter(([, x]) => x.role === role)
            .map(([name, x]) =>
              `${name}${x.bank ? ' (recorded)' : ''} ${role === 'dust' ? '' : noteName(x.range[0]) + '-' + noteName(x.range[1])}`.trim(),
            )
            .join(', ')}`,
        )
    },
    drums: () => {
      console.log(
        'Drum kits: { kit: "NAME" }: ' +
          kitNames.map((k) => k + (kitBanks[k] ? ' (recorded)' : '')).join(', '),
      )
      console.log('Drums: ' + drumNames.join(', '))
      console.log('Grooves for m.drums(): ' + Object.keys(grooves).join(', '))
    },
    scales: () => console.log('Scales for `key`, as in "D dorian": ' + Object.keys(scales).join(', ')),
    voices: () => {
      console.log('Voices whose model card allows commercial work:')
      for (const v of known) console.log(`  ${v.id.padEnd(26)} ${v.who}, ${v.size} MB, ${v.licence}`)
    },
  }
  if (target && !all[target]) fail(`There is no list "${target}". Lists: ${Object.keys(all).join(', ')}`)
  for (const name of target ? [target] : Object.keys(all)) all[name]()
}

// ---------------------------------------------------------------- made once, used by all commands

const store = path.join(tmpdir(), 'sound-kit')
/** The scripts belong to the key too: after an update nothing old is used. */
const version = () => {
  const h = createHash('sha256')
  for (const name of fs.readdirSync(here).sort())
    if (name.endsWith('.mjs') && !/^(sound|checks|pictures|pack|browser)/.test(name))
      h.update(fs.readFileSync(path.join(here, name)))
  return h.digest('hex')
}
const keyFor = (...parts) =>
  createHash('sha256')
    .update(version() + parts.join('\n'))
    .digest('hex')
    .slice(0, 24)
/** Sounds as raw values with a small text beside them. check, look and render share them. */
const kept = {
  get(key) {
    try {
      const about = JSON.parse(fs.readFileSync(path.join(store, key + '.json'), 'utf8')),
        bytes = fs.readFileSync(path.join(store, key + '.pcm')),
        all = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
      let at = 0
      const sounds = about.sizes.map(([sides, n]) =>
        Array.from({ length: sides }, () => all.subarray(at, (at += n))),
      )
      return at === all.length ? { ...about, sounds } : null
    } catch {
      return null
    }
  },
  put(key, sounds, about) {
    fs.mkdirSync(store, { recursive: true })
    const old = fs
      .readdirSync(store)
      .map((name) => ({ name, at: fs.statSync(path.join(store, name)).mtimeMs }))
      .sort((a, b) => b.at - a.at)
    for (const { name } of old.slice(16)) fs.rmSync(path.join(store, name), { force: true })
    const file = path.join(store, `${key}.${process.pid}`)
    fs.writeFileSync(
      file,
      Buffer.concat(
        sounds.flatMap((s) => s.map((x) => Buffer.from(x.buffer, x.byteOffset, x.byteLength))),
      ),
    )
    fs.renameSync(file, path.join(store, key + '.pcm'))
    fs.writeFileSync(
      path.join(store, key + '.json'),
      JSON.stringify({ ...about, sizes: sounds.map((s) => [s.length, s[0].length]) }),
    )
    return sounds
  },
}

/** Measured lists as plain ones, so that they can be written down. */
const plain = (facts) =>
  Object.fromEntries(Object.entries(facts).map(([k, v]) => [k, ArrayBuffer.isView(v) ? [...v] : v]))

/** All takes of all effects: { name: [{ sound, facts, pressed }] }. */
async function effects({ file }) {
  const set = await loadEffects(file),
    key = keyFor(fs.readFileSync(file, 'utf8')),
    old = kept.get(key),
    made = {}
  const jobs = Object.entries(set.sounds).flatMap(([name, effect]) =>
    Array.from({ length: effect.loop ? 1 : (effect.takes ?? set.takes ?? 3) }, (_, take) => ({
      name,
      take,
    })),
  )
  const done = old
    ? old.about.map((x, i) => ({ ...x, sound: old.sounds[i] }))
    : await makeAll(file, set, jobs)
  if (!old)
    kept.put(
      key,
      done.map((x) => x.sound),
      { about: done.map(({ sound, ...x }) => x) },
    )
  jobs.forEach(({ name }, i) => (made[name] ??= []).push(done[i]))
  return { set, made }
}
async function music({ file }, keep = false) {
  const song = compose(await load(file)),
    key = keyFor(fs.readFileSync(file, 'utf8')),
    old = keep ? null : kept.get(key)
  if (old) return { song: Object.assign(song, { missing: false }), sound: old.sounds[0], ...old.about }
  const stems = await renderTracks(file, song),
    work = { song, ...mixdown(song, stems, { keep }) }
  work.facts = plain({ ...facts(work.sound), pressed: work.pressed })
  const { moved, pressed } = work
  if (!song.missing)
    kept.put(key, [work.sound], {
      about: {
        stems: work.stems.map(({ name, send, loudness }) => ({ name, send, loudness })),
        moved,
        pressed,
        facts: work.facts,
      },
    })
  return work
}
/** The text with its recordings, put together. Lines that are new are read first. */
async function speech(place, again = []) {
  const script = readScript(fs.readFileSync(place.file, 'utf8'), place.dir)
  await record(script, place.dir, again)
  const music = script.music ? musicFile(script, place) : null,
    key = keyFor(
      fs.readFileSync(place.file, 'utf8'),
      ...script.items.map((x) => x.id ?? ''),
      music ? createHash('sha256').update(fs.readFileSync(music)).digest('hex') : '',
    ),
    old = kept.get(key)
  if (old) return { script, sound: old.sounds[0], ...old.about }
  const { sound, ...about } = assemble(script, music ? await background(music) : null)
  about.facts = plain({ ...facts(sound), pressed: about.pressed })
  kept.put(key, [sound], { about })
  return { script, sound, ...about }
}
function musicFile(script, { dir }) {
  const at = path.resolve(dir, script.music),
    file = fs.existsSync(at) && fs.statSync(at).isDirectory() ? path.join(at, 'song.mjs') : at
  if (!fs.existsSync(file)) fail(`The script names music that is not there: ${file}`)
  if (!/\.(mjs|wav)$/i.test(file))
    fail('Music for speech is the folder of a song of this skill, or a WAV file.')
  return file
}
async function background(file) {
  if (file.endsWith('.mjs')) {
    const { song, sound } = await music({ file })
    return { sound, loop: song.loop, sections: song.sections.map((s) => s.from) }
  }
  const { readWav } = await import('./pack.mjs'),
    { resample } = await import('./dsp.mjs'),
    got = readWav(file)
  return { sound: got.sound.map((x) => (got.rate === rate ? x : resample(x, got.rate))) }
}

// ---------------------------------------------------------------- check

async function check() {
  const place = folder()
  if (place.kind === 'effects') {
    const { set, made } = await effects(place)
    console.log(`${set.title}: ${Object.keys(made).length} sounds`)
    for (const [name, takes] of Object.entries(made)) {
      const f = takes[0].facts
      console.log(
        `  ${name.padEnd(16)} ${takes.map((t) => t.facts.seconds.toFixed(2)).join(' / ')} s${set.sounds[name].loop ? ' loop' : ''}, brightness ${Math.round(f.centre)} Hz, true peak ${f1(f.truePeak)} dB`,
      )
      checkEffect(name, set.sounds[name], takes)
    }
    checkSet(set, made)
  } else if (place.kind === 'music') {
    const work = await music(place)
    describe(work)
    checkMusic(work)
  } else {
    const work = await speech(place)
    describeSpeech(work)
    checkSpeech(work)
  }
  report()
  if (!notes.length)
    console.log('No problems found. Now look at the picture: sound.mjs look ' + near(place.dir))
  took()
}
function describe({ song, sound, stems, facts: f }) {
  console.log(
    `${song.title}: ${clock(sound[0].length / rate)}${song.loop ? ' loop' : ''}, ${song.key.name}, ${song.bpm} bpm, ${song.sections.reduce((n, s) => n + s.bars, 0)} bars`,
  )
  console.log(
    `  loudness ${f1(f.loudness)} LUFS, range ${f1(f.range)} LU, true peak ${f1(f.truePeak)} dB, limiter ${f1(f.pressed)} dB`,
  )
  const tone = song.score.tone ?? 'neutral'
  console.log(
    `  octaves next to finished music (${tone}): ${balance(sound, tone)
      .map(
        (v, i) =>
          `${octaves[i] >= 1000 ? octaves[i] / 1000 + 'k' : octaves[i]} ${v > 0 ? '+' : ''}${v.toFixed(0)}`,
      )
      .join(', ')}`,
  )
  for (const s of song.sections) {
    const plays = song.tracks
      .filter((t) => t.notes.some((n) => n.section === song.sections.indexOf(s)))
      .map((t) => t.name)
    console.log(
      `  ${clock(s.from).padStart(6)}  ${s.name.padEnd(14)} ${String(s.bars).padStart(2)} bars  ${plays.join(', ')}`,
    )
  }
  console.log('  levels: ' + stems.map((s) => `${s.name} ${s.loudness.toFixed(0)}`).join(', ') + ' LUFS')
}
function describeSpeech({ script, sound, lines, facts: f }) {
  const spoken = lines.reduce((n, l) => n + l.to - l.from, 0)
  console.log(
    `${script.title}: ${clock(sound[0].length / rate)}, ${lines.length} sentences, ${clock(spoken)} of speech`,
  )
  console.log(
    `  loudness ${f1(f.loudness)} LUFS (podcasts: -16), range ${f1(f.range)} LU, true peak ${f1(f.truePeak)} dB`,
  )
  for (const v of script.voices) {
    const mine = lines.filter((l) => l.voice === v.name)
    if (mine.length)
      console.log(
        `  ${v.name}: ${v.id}, ${mine.length} sentences, ${Math.round(mine.reduce((n, l) => n + l.words, 0) / (mine.reduce((n, l) => n + l.to - l.from, 0) / 60))} ${script.language === 'vi' ? 'syllables' : 'words'} per minute`,
      )
  }
}

// ---------------------------------------------------------------- look

async function look() {
  const place = folder(),
    span = option('at')
  if (span !== undefined && !/^\d+(\.\d+)?-\d+(\.\d+)?$/.test(span))
    fail('--at looks like 30-60: from and to in seconds.')
  const [from, to] = span?.split('-').map(Number) ?? []
  if (span && !(to > from)) fail('--at needs a second number that is larger than the first.')
  const out = path.join(place.dir, 'look')
  fs.mkdirSync(out, { recursive: true })
  let picture, browser
  const paper = async () => {
    browser = await openBrowser()
    return browser.tab('about:blank', 800, 600)
  }
  if (place.kind === 'effects') {
    const [{ set, made }, tab] = await Promise.all([effects(place), paper()])
    for (const [name, takes] of Object.entries(made)) checkEffect(name, set.sounds[name], takes)
    checkSet(set, made)
    picture = await effectSheet(
      tab,
      set.title,
      Object.entries(made).map(([name, takes]) => {
        const s = set.sounds[name],
          f = takes[0].facts
        return {
          name,
          words: `${s.loop ? 'loop, ' : ''}${s.level ?? 'normal'}, ${Math.round(f.centre)} Hz`,
          bad: notes.some((n) => n.startsWith(name + ':') || n.startsWith(name + ' take')),
          takes: takes.map((t) => t.sound),
        }
      }),
    )
  } else if (place.kind === 'music') {
    const [work, tab] = await Promise.all([music(place), paper()]),
      long = work.sound[0].length / rate
    if (from >= long) fail(`The piece is ${clock(long)} long.`)
    describe(work)
    checkMusic(work)
    picture = await musicSheet(tab, {
      ...work,
      tone: work.song.score.tone ?? 'neutral',
      from: from ?? 0,
      to: Math.min(long, to ?? long),
    })
  } else {
    const [work, tab] = await Promise.all([speech(place), paper()])
    describeSpeech(work)
    checkSpeech(work)
    const f = work.facts
    picture = await speechSheet(tab, {
      title: work.script.title,
      words: `${clock(work.sound[0].length / rate)}   loudness ${f1(f.loudness)} LUFS, range ${f1(f.range)} LU, true peak ${f1(f.truePeak)} dB`,
      ...work,
      from,
      to,
    })
  }
  await browser.close()
  const file = path.join(out, 'sheet.png')
  fs.writeFileSync(file, Buffer.from(picture, 'base64'))
  report()
  console.log(near(file) + '  open it as an image. It is all that you can know about the sound.')
  took()
}

// ---------------------------------------------------------------- render

/** Puts data into a page. The text of the data can not end the script that holds it. */
function page(name, file, { title, language = 'en' }, data) {
  const words = JSON.stringify(data)
      .replaceAll('<', '\\u003c')
      .replaceAll('\u2028', '\\u2028')
      .replaceAll('\u2029', '\\u2029'),
    clean = (x) => x.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  const text = fs.readFileSync(path.join(here, name), 'utf8')
  fs.writeFileSync(
    file,
    text
      .replace('{language}', () => language)
      .replace('{title}', () => clean(title))
      .replace("'{data}'", () => words),
  )
}
const in64 = (file) => fs.readFileSync(file).toString('base64')
/** The browser reads the WAV files from the disk, so its page has to come from there too. */
async function encoder(dir) {
  const browser = await openBrowser(),
    file = path.join(dir, `.encode-${process.pid}.html`)
  fs.writeFileSync(file, '<!doctype html><title>encode</title>')
  const tab = await browser.tab(pathToFileURL(file).href, 400, 300)
  fs.rmSync(file, { force: true })
  return { browser, tab }
}
const clear = (dir) => {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  fs.mkdirSync(dir, { recursive: true })
}

async function render() {
  const place = folder(),
    opus = rest.includes('--opus')
  if (rest.includes('--stems') && place.kind !== 'music')
    fail('--stems is for music: it writes every track as a file of its own.')
  if (place.kind === 'effects') await renderEffects(place, opus)
  else if (place.kind === 'music') await renderMusic(place, opus)
  else await renderSpeech(place, opus)
  report()
  took()
}
async function renderEffects({ dir }, opus) {
  const [{ set, made }, { browser, tab }] = await Promise.all([
    effects({ file: path.join(dir, kinds.effects) }),
    encoder(dir),
  ])
  const wavs = path.join(dir, 'wav'),
    small = path.join(dir, opus ? 'ogg' : 'm4a')
  clear(wavs)
  clear(small)
  const sounds = [],
    index = {}
  for (const [name, takes] of Object.entries(made)) {
    const s = set.sounds[name],
      shown = []
    index[name] = {
      files: [],
      loop: !!s.loop,
      seconds: Math.round(takes[0].facts.seconds * 1000) / 1000,
      about: s.about ?? '',
    }
    checkEffect(name, s, takes)
    for (const [i, { sound, facts: f }] of takes.entries()) {
      const id = takes.length > 1 ? `${name}-${i + 1}` : name,
        file = path.join(wavs, id + '.wav')
      wav(file, sound, { loop: s.loop })
      const packed = await compress(tab, file, path.join(small, id), {
        bitrate: sound.length > 1 ? 160000 : 96000,
        opus,
        title: name,
        album: set.title,
        loop: !!s.loop,
      })
      index[name].files.push(id)
      const row = levels(sound, f.seconds / 160).map((v) => 10 ** (v / 20))
      shown.push({
        seconds: sound[0].length / rate,
        samples: sound[0].length,
        skip: packed.skip,
        top: Math.max(...row),
        wave: row.map((v) => Math.round(v * 1e4) / 1e4),
        audio: in64(packed.file),
      })
    }
    sounds.push({ name, group: s.group, about: s.about, loop: !!s.loop, takes: shown })
  }
  await browser.close()
  checkSet(set, made)
  fs.writeFileSync(
    path.join(dir, 'sounds.json'),
    JSON.stringify({ title: set.title, sounds: index }, null, 2) + '\n',
  )
  const file = path.join(dir, 'index.html')
  page('page-effects.html', file, set, { title: set.title, about: set.about, look: set.look, sounds })
  const count = sounds.reduce((n, s) => n + s.takes.length, 0)
  console.log(`${near(file)}  the page to listen, compare and pick, ${sizeOf(file)}`)
  console.log(`${near(wavs)}  ${count} WAV files, ${near(small)} the same, small`)
  console.log(
    `${near(path.join(dir, 'sounds.json'))}  names, takes and lengths for the code of the game or app`,
  )
}
async function renderMusic({ dir, file: source, name }, opus) {
  const stems = rest.includes('--stems')
  const [work, { browser, tab }] = await Promise.all([music({ file: source }, stems), encoder(dir)]),
    { song, sound, facts: f } = work
  describe(work)
  checkMusic(work)
  const file = path.join(dir, name + '.wav')
  wav(file, sound, { loop: song.loop })
  const packed = await compress(tab, file, path.join(dir, name), {
    bitrate: 192000,
    opus,
    loop: song.loop,
    title: song.title,
    album: song.score.style,
    note: 'Made from notes with sound-kit',
  })
  fs.writeFileSync(path.join(dir, name + '.mid'), midi(song))
  if (stems) {
    const out = path.join(dir, 'stems')
    clear(out)
    for (const s of [...work.stems, { name: 'room', sound: work.room }])
      if (s.sound)
        wav(
          path.join(out, s.name + '.wav'),
          s.sound.map((x) => x.map((v) => v * 0.7)),
          { loop: song.loop },
        )
    console.log(`${near(out)}  every track as a file, before the last steps of the mix`)
  }
  await browser.close()
  if (packed.peak > -0.1)
    note(`The compressed file reaches ${f1(packed.peak)} dB. Set \`loudness\` 1 lower.`)
  const look = song.score.look ?? {},
    shown = path.join(dir, 'index.html')
  page(
    'page-music.html',
    shown,
    { title: song.title, language: song.score.language },
    {
      title: song.title,
      style: song.score.style,
      about: song.score.about,
      key: song.key.name,
      bpm: song.bpm,
      meter: song.meter,
      loop: song.loop,
      seconds: sound[0].length / rate,
      length: song.length,
      samples: sound[0].length,
      skip: packed.skip,
      look: { back: look.back, ink: look.ink },
      files: [`${name}.wav`, path.basename(packed.file), `${name}.mid`],
      sections: song.sections.map((s) => ({
        name: s.name,
        from: s.from,
        to: s.to,
        chords: s.chords.map((c) => [Math.round(song.seconds(s.start + c.at) * 1000) / 1000, c.name]),
      })),
      beats: Array.from({ length: song.beats }, (_, i) => Math.round(song.seconds(i) * 1000) / 1000),
      loud: f.short.filter((_, i) => i % 3 === 0).map((v) => Math.round(Math.max(-60, v) * 10) / 10),
      tracks: song.tracks
        .filter((t) => t.role !== 'dust' && t.notes.length)
        .map((t, i) => ({
          name: t.name,
          plays: t.kit ? 'drums' : t.plays,
          drums: !!t.kit,
          colour: look.tracks?.[song.tracks.indexOf(t)] ?? colours[i % colours.length],
          notes: t.notes.map((n) => [
            Math.round(n.t * 1000) / 1000,
            Math.round(n.d * 1000) / 1000,
            t.kit ? n.drum : n.key,
            Math.round(n.vel * 100) / 100,
          ]),
        })),
      audio: in64(packed.file),
    },
  )
  console.log(`${near(shown)}  the player with moving notes, ${sizeOf(shown)}`)
  console.log(`${near(file)}  ${sizeOf(file)}${song.loop ? ', with loop points' : ''}`)
  console.log(
    `${near(packed.file)}  ${sizeOf(packed.file)}${song.loop ? `, ${packed.samples === packed.wanted ? 'loops without a gap' : `${packed.samples - packed.wanted} samples longer than the WAV: use the WAV for loops`}` : ''}`,
  )
  console.log(`${near(path.join(dir, name + '.mid'))}  the notes for any music program`)
}
async function renderSpeech(place, opus) {
  const { dir, name } = place
  const [work, { browser, tab }] = await Promise.all([speech(place), encoder(dir)]),
    { script, sound, lines, chapters } = work
  describeSpeech(work)
  checkSpeech(work)
  const file = path.join(dir, name + '.wav')
  wav(file, sound)
  const packed = await compress(tab, file, path.join(dir, name), {
    bitrate: script.music ? 128000 : 96000,
    opus,
    title: script.title,
    artist: script.author,
    album: script.series,
    note: script.credits.join('. '),
    chapters: chapters.length > 1 ? chapters : [],
  })
  await browser.close()
  if (packed.peak > -0.9)
    note(`The compressed file reaches ${f1(packed.peak)} dB. Podcasts allow -1 dB.`)
  fs.writeFileSync(path.join(dir, name + '.txt'), transcript(work))
  const { srt, vtt } = captions(lines, script)
  fs.writeFileSync(path.join(dir, name + '.srt'), srt)
  fs.writeFileSync(path.join(dir, name + '.vtt'), vtt)
  const shown = path.join(dir, 'index.html')
  page(
    'page-speech.html',
    shown,
    { title: script.title, language: script.language },
    {
      title: script.title,
      about: script.about,
      author: script.author,
      series: script.series,
      look: script.look,
      seconds: sound[0].length / rate,
      src: encodeURIComponent(path.basename(packed.file)),
      voices: script.voices.filter((v) => lines.some((l) => l.voice === v.name)).map((v) => v.name),
      many: new Set(lines.map((l) => l.voice)).size > 1,
      chapters: chapters.map(({ at, title, untitled, index }) => ({ at, title, untitled, index })),
      lines: lines.map((l) => ({
        from: Math.round(l.from * 100) / 100,
        to: Math.round(l.to * 100) / 100,
        voice: l.voice,
        words: l.written,
        block: l.block,
        chapter: l.chapter,
        title: l.title,
      })),
      wave: levels(sound, sound[0].length / rate / 400)
        .slice(0, 400)
        .map((v) => Math.round(10 ** (Math.max(-60, v) / 20) * 1000) / 1000),
      credits: script.credits,
    },
  )
  console.log(`${near(shown)}  the player that follows the text`)
  console.log(
    `${near(packed.file)}  ${sizeOf(packed.file)}${chapters.length > 1 ? `, ${chapters.length} chapters` : ''}`,
  )
  console.log(`${near(file)}  ${sizeOf(file)}, for further work`)
  console.log(
    `${near(path.join(dir, name + '.txt'))}  the transcript. Captions: ${name}.srt and ${name}.vtt`,
  )
  if (script.credits.length) console.log('Name in the description: ' + script.credits.join('. '))
}

async function speak() {
  const place = folder()
  if (place.kind !== 'speech')
    fail('Only a speech has lines to read. ' + near(place.dir) + ' holds ' + place.kind + '.')
  const again = option('again')
  if (again !== undefined && !/^\d+(,\d+)*$/.test(again))
    fail('--again takes the numbers of sentences, for example --again 3,7.')
  const { lines } = await speech(place, again?.split(',').map(Number))
  lines.forEach((l, i) =>
    console.log(
      `${String(i + 1).padStart(3)}  ${clock(l.from).padStart(6)}  ${(l.to - l.from).toFixed(1)} s  ${l.voice}: ${l.text}`,
    ),
  )
  took()
}

// ----------------------------------------------------------------

async function compare() {
  const place = folder()
  if (place.kind !== 'speech')
    fail(
      'Only a speech can be compared with its text. ' + near(place.dir) + ' holds ' + place.kind + '.',
    )
  const script = readScript(fs.readFileSync(place.file, 'utf8'))
  await record(script, place.dir)
  const lines = script.items.filter((x) => x.kind === 'line')
  await listen(lines, place.dir, script.language.slice(0, 2))
  let words = 0,
    wrong = 0
  const found = []
  lines.forEach((l, i) => {
    const d = differences(l.spoken, l.heard)
    words += d.count
    wrong += d.wrong.length
    if (d.wrong.length)
      found.push({
        i,
        part: d.wrong.length / d.count,
        text: `Sentence ${i + 1}: ${d.wrong.map(([a, b]) => (a && b ? `"${a}" was heard as "${b}"` : a ? `"${a}" was not heard` : `"${b}" was heard, but is not in the text`)).join(', ')}. The whole: ${l.heard}`,
      })
  })
  // The worst ones, in the order of the text.
  const shown = found.toSorted((a, b) => b.part - a.part).slice(0, 10)
  for (const x of found) if (shown.includes(x)) note(x.text)
  console.log(
    `${script.title}: ${words - wrong} of ${words} words were heard as they are written.${found.length > shown.length ? ` ${found.length} sentences differ, these ${shown.length} the most:` : ''}`,
  )
  report()
  if (notes.length)
    console.log(
      'The recogniser makes mistakes too, most of all with names and in Vietnamese. A word that is really wrong gets a line at the top: read WORD: how it sounds. Or read the sentence again: sound.mjs speak DIR --again NUMBER',
    )
  took()
}

const commands = { new: create, list, check, look, render, speak, listen: compare }
if (!commands[command]) {
  console.log(
    fs
      .readFileSync(import.meta.filename, 'utf8')
      .match(/\/\*([\s\S]*?)\*\//)[1]
      .replace(/^ \* ?/gm, ''),
  )
  process.exit(command && command !== 'help' && command !== '--help' ? 1 : 0)
}
for (const word of rest)
  if (word.startsWith('--') && !own[command].includes(word.slice(2)))
    fail(
      `${command} has no option ${word}.${own[command].length ? ' Options: ' + own[command].map((x) => '--' + x).join(', ') : ''}`,
    )
try {
  await commands[command]()
} catch (e) {
  fail(process.env.SOUND_KIT_DEBUG ? e.stack : e.message)
}
process.exit(0)
