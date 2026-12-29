/*
 * Recorded instruments: piano, strings, brass, choir, guitars, acoustic drums. They come from the
 * MuseScore General SoundFont 0.2 (MIT licence, S. Christian Collins, Michael Cowgill, Frank Wen).
 * The file is loaded once from its official place and checked. The browser unpacks an instrument
 * the first time it is played. Without the network the calculated instruments step in.
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { openBrowser, text64 } from './browser.mjs'
import { clamp, Filter, pair, rate, sine } from './dsp.mjs'

const source = {
  url: 'https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf3',
  sum: '5b85b6c2c61d10b2b91cddd41efcce7b25cd31c8271d511c73afafbef20b6fa3',
}
const place = path.join(homedir(), '.cache', 'sound-kit')
const bankFile = path.join(place, 'MuseScore_General-0.2.sf3')
const nameOf = ([bank, preset]) => path.join(place, `${bank}-${preset}`)
export const ready = (id) => fs.existsSync(nameOf(id) + '.json')

async function loadBank() {
  if (fs.existsSync(bankFile)) return fs.readFileSync(bankFile)
  console.log(
    'Loading the recorded instruments, once: 38 MB from ftp.osuosl.org (MuseScore General, MIT licence).',
  )
  const answer = await fetch(source.url, { signal: AbortSignal.timeout(600000) })
  if (!answer.ok) throw Error('The server answered ' + answer.status)
  const bytes = Buffer.from(await answer.arrayBuffer())
  if (createHash('sha256').update(bytes).digest('hex') !== source.sum)
    throw Error('The file has the wrong checksum.')
  fs.mkdirSync(place, { recursive: true })
  const part = `${bankFile}.${process.pid}.part`
  fs.writeFileSync(part, bytes)
  fs.renameSync(part, bankFile)
  return bytes
}

/** Reads the lists of a SoundFont: presets point to instruments, and those to samples. */
function lists(b) {
  const at = {}
  for (let p = 12; p < b.length; ) {
    const size = b.readUInt32LE(p + 4)
    if (b.toString('latin1', p, p + 4) === 'LIST')
      for (let q = p + 12; q < p + 8 + size; ) {
        const n = b.readUInt32LE(q + 4)
        at[b.toString('latin1', q, q + 4)] = { from: q + 8, size: n }
        q += 8 + n + (n & 1)
      }
    p += 8 + size + (size & 1)
  }
  const rows = (name, long, read) =>
    Array.from({ length: at[name].size / long }, (_, i) => read(at[name].from + i * long))
  const u = (o) => b.readUInt16LE(o)
  const bags = (name) => rows(name, 4, (o) => [u(o), u(o + 2)])
  const gens = (name) => rows(name, 4, (o) => [u(o), b.readInt16LE(o + 2), b[o + 2], b[o + 3]])
  const mods = (name) =>
    rows(name, 10, (o) => ({ source: u(o), to: u(o + 2), amount: b.readInt16LE(o + 4), by: u(o + 6) }))
  return {
    smpl: at.smpl.from,
    presets: rows('phdr', 38, (o) => ({ preset: u(o + 20), bank: u(o + 22), bag: u(o + 24) })),
    pbag: bags('pbag'),
    pgen: gens('pgen'),
    inst: rows('inst', 22, (o) => u(o + 20)),
    ibag: bags('ibag'),
    igen: gens('igen'),
    imod: mods('imod'),
    samples: rows('shdr', 46, (o) => ({
      from: b.readUInt32LE(o + 20),
      to: b.readUInt32LE(o + 24),
      loop: [b.readUInt32LE(o + 28), b.readUInt32LE(o + 32)],
      rate: b.readUInt32LE(o + 36),
      root: b[o + 40],
      cents: b.readInt8(o + 41),
    })),
  }
}
/** All zones of one preset with their settings, ready to play. */
function zonesOf(font, [bank, preset]) {
  const index = font.presets.findIndex((p) => p.bank === bank && p.preset === preset)
  if (index < 0) throw Error(`The file has no preset ${bank}:${preset}.`)
  const read = (bags, gens, mods, from, to) => {
    const out = []
    let base = {}
    for (let i = from; i < to; i++) {
      const set = {}
      for (let g = bags[i][0]; g < bags[i + 1][0]; g++) {
        const [kind, value, low, high] = gens[g]
        set[kind] = kind === 43 || kind === 44 ? [low, high] : value
      }
      let bright = 0
      if (mods)
        for (let m = bags[i][1]; m < bags[i + 1][1]; m++) {
          const x = mods[m]
          // How much a soft touch closes the filter. The other links need a keyboard with wheels.
          if ((x.source & 0xff) === 2 && x.to === 8) bright = x.amount * (x.source & 0x100 ? 1 : -1)
        }
      const last = mods ? 53 : 41
      if (set[last] === undefined) {
        if (i === from) base = { ...set, bright }
      } else out.push({ ...base, ...set, bright: bright || base.bright || 0 })
    }
    return out
  }
  const list = []
  for (const p of read(font.pbag, font.pgen, null, font.presets[index].bag, font.presets[index + 1].bag))
    for (const z of read(font.ibag, font.igen, font.imod, font.inst[p[41]], font.inst[p[41] + 1])) {
      const both = (a, b) => [Math.max(a?.[0] ?? 0, b?.[0] ?? 0), Math.min(a?.[1] ?? 127, b?.[1] ?? 127)]
      const key = both(p[43], z[43]),
        vel = both(p[44], z[44])
      if (key[0] > key[1] || vel[0] > vel[1]) continue
      const sum = (kind, usual = 0) => (z[kind] ?? usual) + (p[kind] ?? 0),
        time = (kind) => 2 ** (sum(kind, -12000) / 1200)
      const s = font.samples[z[53]]
      list.push({
        key,
        vel,
        sample: z[53],
        rate: s.rate,
        root: z[58] >= 0 ? z[58] : s.root,
        cents: sum(51) * 100 + sum(52) + s.cents,
        scale: z[56] ?? 100,
        pan: clamp(sum(17) / 500, -1, 1),
        down: sum(48) * 0.04,
        mode: (z[54] ?? 0) & 3,
        loop: [
          s.loop[0] + (z[2] ?? 0) + (z[45] ?? 0) * 32768,
          s.loop[1] + (z[3] ?? 0) + (z[50] ?? 0) * 32768,
        ],
        skip: (z[0] ?? 0) + (z[4] ?? 0) * 32768,
        env: {
          attack: time(34),
          hold: time(35),
          decay: time(36),
          sustain: sum(37) / 10,
          release: time(38),
          keyDecay: sum(40),
          keyHold: sum(39),
        },
        filter: sum(8, 13500),
        q: sum(9) / 10,
        sweep: {
          amount: sum(11),
          attack: time(26),
          hold: time(27),
          decay: time(28),
          sustain: clamp(1 - sum(29) / 1000, 0, 1),
        },
        bright: z.bright,
        swim: { cents: sum(6), hz: 8.176 * 2 ** (sum(24) / 1200), wait: time(23) },
      })
    }
  return list
}

const unpack = `async (list) => {
  const to64 = ${text64}
  const out = []
  for (const { rate, data } of list) {
    const ctx = new OfflineAudioContext(1, 1, rate)
    const bytes = await (await fetch('data:application/octet-stream;base64,' + data)).arrayBuffer()
    const x = (await ctx.decodeAudioData(bytes)).getChannelData(0), y = new Int16Array(x.length)
    for (let i = 0; i < x.length; i++) y[i] = Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767)))
    out.push(to64(new Uint8Array(y.buffer)))
  }
  return out
}`
/** Makes sure that these presets can be played. Gives false when that is not possible. */
export async function prepare(ids) {
  const open = ids.filter((id) => !ready(id))
  if (!open.length) return true
  try {
    const bytes = await loadBank(),
      font = lists(bytes),
      browser = await openBrowser(),
      tab = await browser.tab('about:blank', 100, 100)
    for (const id of open) {
      const zones = zonesOf(font, id),
        need = [...new Set(zones.map((z) => z.sample))],
        data = []
      for (let i = 0; i < need.length; i += 8)
        data.push(
          ...(await tab.run(
            unpack,
            need
              .slice(i, i + 8)
              .map((k) => ({
                rate: font.samples[k].rate,
                data: bytes.toString(
                  'base64',
                  font.smpl + font.samples[k].from,
                  font.smpl + font.samples[k].to,
                ),
              })),
          )),
        )
      const parts = data.map((x) => Buffer.from(x, 'base64'))
      let from = 0
      const where = new Map(
        need.map((k, i) => {
          const spot = [from, parts[i].length / 2]
          from += parts[i].length / 2
          return [k, spot]
        }),
      )
      for (const z of zones) z.at = where.get(z.sample)
      const file = nameOf(id),
        part = `.${process.pid}.part`
      fs.writeFileSync(file + '.pcm' + part, Buffer.concat(parts))
      fs.renameSync(file + '.pcm' + part, file + '.pcm')
      fs.writeFileSync(file + '.json' + part, JSON.stringify(zones))
      fs.renameSync(file + '.json' + part, file + '.json')
    }
    await browser.close()
    return true
  } catch (e) {
    console.log(
      'The recorded instruments are not available (' + e.message + '). Calculated ones are used.',
    )
    return false
  }
}

const loaded = new Map()
function preset(id) {
  const file = nameOf(id)
  if (!loaded.has(file)) {
    const bytes = fs.readFileSync(file + '.pcm')
    loaded.set(file, {
      zones: JSON.parse(fs.readFileSync(file + '.json', 'utf8')),
      pcm: new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)),
    })
  }
  return loaded.get(file)
}
const span = (z, touch) => z.vel[0] <= touch && touch <= z.vel[1]
/** Plays one note of a recorded instrument. The level for `vel` is set later, for all alike. */
export function sampled(id, n) {
  const { zones, pcm } = preset(id),
    touch = clamp(Math.round(n.vel * 118) + 6, 1, 127)
  let list = zones.filter((z) => z.key[0] <= n.key && n.key <= z.key[1] && span(z, touch))
  if (!list.length) {
    // Outside of what was recorded, the closest zone is bent.
    const far = (z) => Math.max(z.key[0] - n.key, n.key - z.key[1], 0),
      least = Math.min(...zones.map(far))
    list = zones.filter((z) => far(z) === least && span(z, touch))
  }
  const free = n.free ?? false,
    longest = Math.max(...list.map((z) => z.env.release)),
    release = n.release ?? clamp(longest, 0.08, 2.4),
    long = list.map((z) =>
      z.mode
        ? n.len + release
        : free
          ? z.at[1] / z.rate
          : Math.min(n.len + release, (z.at[1] / z.rate) * 2 ** ((z.root - n.key) / 12) + 0.05),
    ),
    out = pair(Math.max(64, Math.round(Math.min(Math.max(...long), 24) * rate))),
    detune = n.rnd.near(1.6),
    swell = n.len > 1.1 && n.swell !== 0 ? (n.swell ?? 0) : 0,
    glide = n.from ? 1200 * Math.log2(n.from / n.hz) : 0
  for (const z of list) {
    const total = z.at[1],
      base = z.at[0],
      cents = (n.key - z.root) * z.scale + z.cents + detune,
      step = (2 ** (cents / 1200) * z.rate) / rate,
      loops = z.mode > 0 && z.loop[1] > z.loop[0] + 8 && z.loop[1] <= total,
      size = z.loop[1] - z.loop[0],
      e = z.env,
      hold = e.hold * 2 ** ((e.keyHold * (60 - n.key)) / 1200),
      decay = e.decay * 2 ** ((e.keyDecay * (60 - n.key)) / 1200),
      attack = Math.max(0.0008, n.attack ?? e.attack),
      level = 10 ** (-z.down / 20),
      l = level * Math.sqrt(0.5 * (1 - z.pan)) * 1.414,
      r = level * Math.sqrt(0.5 * (1 + z.pan)) * 1.414,
      cut = z.filter + z.bright * (1 - n.vel) + 1200 * Math.log2(Math.max(0.2, n.open)),
      f = new Filter(),
      soft = cut < 13300 || z.sweep.amount !== 0
    // The recording as one long row, with its loop written out as often as the note needs it.
    const need = Math.ceil(out[0].length * step * 1.03) + 16,
      row = new Float32Array(need + z.skip + 8),
      body = loops ? z.loop[1] : total
    row.set(pcm.subarray(base, base + Math.min(body, row.length - 1)), 1)
    if (loops)
      for (let i = body + 1; i < row.length; i += size)
        row.set(pcm.subarray(base + z.loop[0], base + z.loop[0] + Math.min(size, row.length - i)), i)
    let x = z.skip,
      last = 0
    for (let i = 0; i < out[0].length; i++) {
      const t = i / rate
      if (!loops && x >= total - 2) break
      const k = x | 0,
        u = x - k
      // A curve through four points, so that a bent note stays clean.
      const a = row[k],
        b = row[k + 1],
        c = row[k + 2],
        d = row[k + 3]
      let v = b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))
      let bend = 0
      if (glide) bend += glide * Math.exp(-t * 34)
      if (z.swim.cents && t > z.swim.wait) bend += z.swim.cents * sine(z.swim.hz * (t - z.swim.wait))
      x += bend ? step * 2 ** (bend / 1200) : step
      if (soft) {
        if (!(i & 31)) {
          const w = z.sweep,
            m =
              t < w.attack
                ? t / w.attack
                : t < w.attack + w.hold
                  ? 1
                  : Math.max(w.sustain, 1 - (t - w.attack - w.hold) / Math.max(0.001, w.decay))
          f.set(
            Math.min(20000, 8.176 * 2 ** ((cut + w.amount * m) / 1200)),
            0.707 * 10 ** (clamp(z.q, 0, 18) / 28),
          )
        }
        v = f.run(v)
      }
      let g = t < attack ? t / attack : 1
      const past = t - attack - hold
      if (past > 0 && e.sustain > 0)
        g *= Math.exp(-0.11513 * Math.min(e.sustain, (past / Math.max(0.001, decay)) * 100))
      if (!free && t > n.len) g *= Math.exp((-6.2 * (t - n.len)) / release)
      if (swell) g *= 1 + swell * (Math.sin(Math.PI * Math.min(1, t / n.len)) ** 1.4 - 0.45)
      v *= g / 32768
      last = i
      out[0][i] += v * l
      out[1][i] += v * r
    }
    for (let i = 0; i < 160 && last - i >= 0; i++) {
      const g = i / 160
      if (last < out[0].length - 1) break
      out[0][last - i] *= g
      out[1][last - i] *= g
    }
  }
  return out
}
