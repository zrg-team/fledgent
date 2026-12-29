/*
 * Writes sound files: WAV with loop points, M4A with a title, chapters and a clean start, and Opus.
 * The browser does the encoding, and the finished file is opened again to see what is in it.
 */
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { fail, text64 } from './browser.mjs'
import { random, rate } from './dsp.mjs'

/** 16 bits with a little noise against rounding. `loop` marks the whole file as one, for game engines. */
export function wav(file, sound, { loop = false } = {}) {
  const sides = sound.length,
    n = sound[0].length,
    extra = loop ? 68 : 0,
    b = Buffer.alloc(44 + n * sides * 2 + extra)
  b.write('RIFF')
  b.writeUInt32LE(b.length - 8, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(sides, 22)
  b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * sides * 2, 28)
  b.writeUInt16LE(sides * 2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(n * sides * 2, 40)
  let a = 1,
    at = 44
  const some = () => (a = (a * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < n; i++)
    for (let s = 0; s < sides; s++, at += 2) {
      const v = sound[s][i]
      b.writeInt16LE(
        v ? Math.max(-32768, Math.min(32767, Math.round(v * 32767 + some() - some()))) : 0,
        at,
      )
    }
  if (loop) {
    b.write('smpl', at)
    b.writeUInt32LE(60, at + 4)
    b.writeUInt32LE(Math.round(1e9 / rate), at + 16)
    b.writeUInt32LE(60, at + 20)
    b.writeUInt32LE(1, at + 36)
    b.writeUInt32LE(0, at + 52)
    b.writeUInt32LE(n - 1, at + 56)
  }
  fs.writeFileSync(file, b)
}

/** Reads a WAV of ours back: for speech that was made before, and for recordings of the user. */
export function readWav(file) {
  const b = fs.readFileSync(file)
  if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE')
    throw Error(file + ' is no WAV file.')
  let form, from, size
  for (let p = 12; p + 8 <= b.length; ) {
    const id = b.toString('latin1', p, p + 4),
      n = b.readUInt32LE(p + 4)
    if (id === 'fmt ')
      form = {
        kind: b.readUInt16LE(p + 8),
        sides: b.readUInt16LE(p + 10),
        rate: b.readUInt32LE(p + 12),
        bits: b.readUInt16LE(p + 22),
      }
    if (id === 'data') [from, size] = [p + 8, Math.min(n, b.length - p - 8)]
    p += 8 + n + (n & 1)
  }
  if (!form || from === undefined) throw Error(file + ' is damaged.')
  const step = form.bits / 8,
    count = Math.floor(size / step / form.sides),
    out = Array.from({ length: form.sides }, () => new Float32Array(count))
  const get =
    form.bits === 16
      ? (o) => b.readInt16LE(o) / 32768
      : form.bits === 24
        ? (o) => b.readIntLE(o, 3) / 8388608
        : form.bits === 32
          ? (o) => (form.kind === 3 ? b.readFloatLE(o) : b.readInt32LE(o) / 2147483648)
          : fail('This WAV has an unusual format: ' + file)
  for (let i = 0; i < count; i++)
    for (let s = 0; s < form.sides; s++) out[s][i] = get(from + (i * form.sides + s) * step)
  return { sound: out, rate: form.rate }
}

/**
 * Runs in the page. It reads a WAV of ours, encodes it, and hands the pieces over in parts, so that
 * an hour of speech does not travel in one message.
 */
const begin = `async ({ src, codec, bitrate, loop }) => {
  const b = new DataView(await (await fetch(src)).arrayBuffer())
  const sides = b.getUint16(22, true), rate = b.getUint32(24, true), n = b.getUint32(40, true) / 2 / sides
  // Windows knows only a few bit rates for AAC.
  let config
  for (const bits of [bitrate, 96000, 128000, 192000]) {
    const one = { codec, sampleRate: rate, numberOfChannels: sides, bitrate: bits }
    if (!(await AudioEncoder.isConfigSupported(one).catch(() => ({}))).supported) continue
    config = one
    break
  }
  if (!config) return null
  const job = (window.packing = { list: [], rate, sides })
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      const bytes = new Uint8Array(chunk.byteLength)
      chunk.copyTo(bytes)
      job.list.push({ bytes, length: chunk.duration })
      if (meta?.decoderConfig?.description) job.head = [...new Uint8Array(meta.decoderConfig.description)]
    },
    error: (e) => (job.error = String(e)),
  })
  encoder.configure(config)
  // Some encoders keep the last part to themselves, so a little more goes in than comes out.
  // For a loop that is its start again.
  const size = 4800, long = n + 4096
  for (let i = 0; i < long; i += size) {
    const count = Math.min(size, long - i), data = new Float32Array(count * sides)
    for (let s = 0; s < sides; s++) for (let k = 0; k < count; k++) {
      const at = i + k < n ? i + k : loop ? (i + k) % n : -1
      data[s * count + k] = at < 0 ? 0 : b.getInt16(44 + (at * sides + s) * 2, true) / 32768
    }
    const piece = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: count, numberOfChannels: sides, timestamp: Math.round((i / rate) * 1e6), data })
    encoder.encode(piece)
    piece.close()
    while (encoder.encodeQueueSize > 40) await new Promise((ok) => setTimeout(ok, 2))
  }
  await encoder.flush()
  if (job.error) throw Error(job.error)
  return { count: job.list.length, head: job.head, sides, samples: n }
}`
const take = `(from, to) => {
  const to64 = ${text64}
  return packing.list.slice(from, to).map((c) => ({ length: c.length, bytes: to64(c.bytes) }))
}`
async function encoded(tab, file, codec, bitrate, loop) {
  const made = await tab.run(begin, { src: pathToFileURL(file).href, codec, bitrate, loop })
  if (!made) return null
  const list = []
  for (let i = 0; i < made.count; i += 2000) list.push(...(await tab.run(take, i, i + 2000)))
  return {
    ...made,
    codec,
    list: list.map((c) => ({ length: c.length, bytes: Buffer.from(c.bytes, 'base64') })),
  }
}

// ---------------------------------------------------------------- MP4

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

function soundEntry({ codec, head, sides }, bitrate) {
  const base = [Buffer.alloc(6), u16(1), Buffer.alloc(8), u16(sides), u16(16), u32(0), u32(rate * 65536)]
  if (codec === 'opus')
    return box('Opus', ...base, box('dOps', u8(0, sides), u16(312), u32(rate), u16(0), u8(0)))
  const part = (tag, ...body) => {
    const b = Buffer.concat(body)
    return Buffer.concat([u8(tag, 0x80, 0x80, 0x80, b.length), b])
  }
  const config = part(4, u8(0x40, 0x15, 0, 0, 0), u32(bitrate), u32(bitrate), part(5, Buffer.from(head)))
  return box('mp4a', ...base, full('esds', 0, 0, part(3, u16(2), u8(0), config, part(6, u8(2)))))
}
/**
 * An M4A whose index comes first. `skip` is the silence that the encoder puts in front: an edit
 * list hides it, so a loop stays without a gap. `chapters` are { at, title }.
 */
function mp4(file, made, { bitrate, skip, title, artist, album, note: words, chapters = [] }) {
  const samples = made.list.map((c) => c.bytes),
    each = made.codec === 'opus' ? 960 : 1024,
    long = samples.length * each,
    heard = Math.min(made.samples, long - skip),
    per = 47
  const chunks = []
  for (let i = 0; i < samples.length; i += per) chunks.push({ samples: samples.slice(i, i + per) })
  // Chapters are a track of texts that is never shown. Players for books and podcasts read it.
  const marks = chapters.map((c, i) => {
    const words = Buffer.from(c.title, 'utf8'),
      to = chapters[i + 1]?.at ?? heard / rate
    return {
      bytes: Buffer.concat([
        u16(words.length),
        words,
        Buffer.from([0, 0, 0, 12, 101, 110, 99, 100, 0, 0, 1, 0]),
      ]),
      length: Math.max(1, Math.round((to - c.at) * 1000)),
    }
  })
  const table = (list, times, offsets, perChunk) => [
    full('stts', 0, 0, u32(times.length), ...times.flat().map(u32)),
    full('stsc', 0, 0, u32(perChunk.length), ...perChunk.flatMap(([k, n]) => [u32(k), u32(n), u32(1)])),
    full('stsz', 0, 0, u32(0), u32(list.length), ...list.map((x) => u32(x.length))),
    full('stco', 0, 0, u32(offsets.length), ...offsets.map(u32)),
  ]
  const track = ({
    id,
    scale,
    length,
    shown,
    from = 0,
    kind,
    name,
    head,
    entry,
    tables,
    volume,
    enabled,
    more = [],
  }) =>
    box(
      'trak',
      full(
        'tkhd',
        0,
        enabled ? 3 : 0,
        u32(0),
        u32(0),
        u32(id),
        u32(0),
        u32(shown),
        u32(0),
        u32(0),
        u16(0),
        u16(id === 1 ? 0 : 1),
        u16(volume),
        u16(0),
        matrix,
        u32(0),
        u32(0),
      ),
      box('edts', full('elst', 0, 0, u32(1), u32(shown), u32(from), u16(1), u16(0))),
      ...more,
      box(
        'mdia',
        full('mdhd', 0, 0, u32(0), u32(0), u32(scale), u32(length), u16(0x55c4), u16(0)),
        full('hdlr', 0, 0, u32(0), Buffer.from(kind), u32(0), u32(0), u32(0), Buffer.from(name + '\0')),
        box(
          'minf',
          head,
          box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl', full('stsd', 0, 0, u32(1), entry), ...tables),
        ),
      ),
    )
  const text = (name, value) =>
    value ? [box(name, box('data', u32(1), u32(0), Buffer.from(value, 'utf8')))] : []
  const index = (start) => {
    let at = start
    const offsets = chunks.map((c) => {
      const o = at
      at += c.samples.reduce((n, b) => n + b.length, 0)
      return o
    })
    const last = chunks.at(-1).samples.length
    const shown = heard
    const parts = [
      track({
        id: 1,
        scale: rate,
        length: long,
        shown,
        from: skip,
        kind: 'soun',
        name: 'Sound',
        volume: 0x100,
        enabled: true,
        head: full('smhd', 0, 0, u32(0)),
        entry: soundEntry(made, bitrate),
        tables: table(
          samples,
          [[samples.length, each]],
          offsets,
          chunks.length > 1 && last !== per
            ? [
                [1, per],
                [chunks.length, last],
              ]
            : [[1, chunks[0].samples.length]],
        ),
        more: marks.length ? [box('tref', box('chap', u32(2)))] : [],
      }),
    ]
    if (marks.length) {
      const where = marks.map((m) => {
        const o = at
        at += m.bytes.length
        return o
      })
      const entry = box(
        'text',
        Buffer.alloc(6),
        u16(1),
        u32(0),
        u32(0),
        Buffer.alloc(6 + 8 + 8),
        u16(0),
        u16(0),
        u8(0),
        u16(0),
        Buffer.alloc(6),
        u8(0),
      )
      parts.push(
        track({
          id: 2,
          scale: 1000,
          length: marks.reduce((n, m) => n + m.length, 0),
          shown: heard,
          kind: 'text',
          name: 'Chapters',
          volume: 0,
          enabled: false,
          head: box(
            'gmhd',
            full('gmin', 0, 0, u16(0x40), u16(0x8000), u16(0x8000), u16(0x8000), u16(0), u16(0)),
            box('text', matrix),
          ),
          entry,
          tables: table(
            marks.map((m) => m.bytes),
            marks.map((m) => [1, m.length]),
            where,
            [[1, 1]],
          ),
        }),
      )
    }
    const nero = marks.length
      ? [
          full(
            'chpl',
            1,
            0,
            u32(0),
            u8(Math.min(255, chapters.length)),
            ...chapters.slice(0, 255).map((c) => {
              const time = Buffer.alloc(8),
                words = Buffer.from(c.title, 'utf8').subarray(0, 250)
              time.writeBigUInt64BE(BigInt(Math.round(c.at * 1e7)))
              return Buffer.concat([time, u8(words.length), words])
            }),
          ),
        ]
      : []
    const tags = box(
      'ilst',
      ...text('©nam', title),
      ...text('©ART', artist),
      ...text('©alb', album),
      ...text('©cmt', words),
      ...text('©too', 'sound-kit'),
    )
    const meta = full(
      'meta',
      0,
      0,
      full('hdlr', 0, 0, u32(0), Buffer.from('mdirappl'), u32(0), u32(0), u8(0)),
      tags,
    )
    return box(
      'moov',
      full(
        'mvhd',
        0,
        0,
        u32(0),
        u32(0),
        u32(rate),
        u32(shown),
        u32(0x10000),
        u16(0x100),
        Buffer.alloc(10),
        matrix,
        Buffer.alloc(24),
        u32(3),
      ),
      ...parts,
      box('udta', ...nero, meta),
    )
  }
  const type = box('ftyp', Buffer.from('M4A '), u32(512), Buffer.from('M4A isommp42'))
  const size = index(0).length,
    bytes = samples.reduce((n, b) => n + b.length, 0) + marks.reduce((n, m) => n + m.bytes.length, 0)
  const out = fs.openSync(file, 'w')
  fs.writeSync(out, type)
  fs.writeSync(out, index(type.length + size + 8))
  fs.writeSync(out, u32(bytes + 8))
  fs.writeSync(out, Buffer.from('mdat'))
  for (const b of samples) fs.writeSync(out, b)
  for (const m of marks) fs.writeSync(out, m.bytes)
  fs.closeSync(out)
}

// ---------------------------------------------------------------- Ogg

const table = Uint32Array.from({ length: 256 }, (_, i) => {
  let r = i << 24
  for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1
  return r >>> 0
})
/** Opus in an Ogg file. It holds its own start delay and its exact length. */
function ogg(file, made, { title, artist }) {
  const pages = [],
    serial = 77
  let count = 0
  const page = (packets, granule, flags) => {
    const lacing = packets.flatMap((p) => [
        ...Array(Math.floor(p.length / 255)).fill(255),
        p.length % 255,
      ]),
      head = Buffer.alloc(27)
    head.write('OggS')
    head[5] = flags
    head.writeBigInt64LE(BigInt(granule), 6)
    head.writeUInt32LE(serial, 14)
    head.writeUInt32LE(count++, 18)
    head[26] = lacing.length
    const all = Buffer.concat([head, Buffer.from(lacing), ...packets])
    let crc = 0
    for (const byte of all) crc = ((crc << 8) ^ table[((crc >>> 24) ^ byte) & 255]) >>> 0
    all.writeUInt32LE(crc, 22)
    pages.push(all)
  }
  const id = Buffer.alloc(19)
  id.write('OpusHead')
  id[8] = 1
  id[9] = made.sides
  id.writeUInt16LE(312, 10)
  id.writeUInt32LE(rate, 12)
  page([id], 0, 2)
  const strings = [
      'sound-kit',
      ...(title ? ['TITLE=' + title] : []),
      ...(artist ? ['ARTIST=' + artist] : []),
    ].map((x) => Buffer.from(x, 'utf8')),
    long = (n) => {
      const b = Buffer.alloc(4)
      b.writeUInt32LE(n)
      return b
    }
  page(
    [
      Buffer.concat([
        Buffer.from('OpusTags'),
        long(strings[0].length),
        strings[0],
        long(strings.length - 1),
        ...strings.slice(1).flatMap((x) => [long(x.length), x]),
      ]),
    ],
    0,
    0,
  )
  const samples = made.list.slice(0, Math.ceil((made.samples + 312) / 960)).map((c) => c.bytes)
  let at = 0
  for (let i = 0; i < samples.length; ) {
    const group = []
    let parts = 0
    while (
      i < samples.length &&
      group.length < 50 &&
      parts + Math.floor(samples[i].length / 255) + 1 <= 255
    ) {
      parts += Math.floor(samples[i].length / 255) + 1
      group.push(samples[i++])
      at += 960
    }
    const last = i >= samples.length
    page(group, last ? Math.min(at, made.samples + 312) : at, last ? 4 : 0)
  }
  fs.writeFileSync(file, Buffer.concat(pages))
}

/** Opens a finished file as a player does, and tells its length and peak. */
const open = `async (src, original) => {
  const get = async (x) => (await fetch(x)).arrayBuffer()
  const ctx = new OfflineAudioContext(2, 1, ${rate})
  const a = await ctx.decodeAudioData(await get(src)), x = a.getChannelData(0)
  let late
  if (original) {
    const y = (await ctx.decodeAudioData(await get(original))).getChannelData(0)
    let best = -1
    for (let d = -300; d < 4000; d++) {
      let sum = 0
      for (let i = 0; i < 9000; i += 3) sum += (x[6000 + i + d] ?? 0) * y[6000 + i]
      if (sum > best) { best = sum; late = d }
    }
  }
  let peak = 0
  for (let c = 0; c < a.numberOfChannels; c++) for (const v of a.getChannelData(c)) if (Math.abs(v) > peak) peak = Math.abs(v)
  return { length: a.duration, samples: x.length, late, peak: 20 * Math.log10(peak) }
}`
const delays = new Map()
/**
 * The silence that an encoder puts in front depends on the system. It is measured once for each kind
 * of file, with noise: in a steady tone nobody can tell one wave from the next.
 */
async function delay(tab, sides, bitrate) {
  const key = `${sides} ${bitrate}`
  if (delays.has(key)) return delays.get(key)
  const place = fs.mkdtempSync(path.join(tmpdir(), 'sound-kit-')),
    source = path.join(place, 'noise.wav'),
    file = path.join(place, 'noise.m4a'),
    rnd = random('delay')
  try {
    const x = Float32Array.from({ length: rate }, () => rnd() * 0.6 - 0.3)
    wav(source, sides > 1 ? [x, x] : [x])
    mp4(file, await encoded(tab, source, 'mp4a.40.2', bitrate), { bitrate, skip: 0 })
    const { late } = await tab.run(open, pathToFileURL(file).href, pathToFileURL(source).href)
    delays.set(key, Math.max(0, late))
  } finally {
    fs.rmSync(place, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
  return delays.get(key)
}
/**
 * Encodes a WAV. Gives the path of the new file: M4A with AAC, or Opus where the browser has no AAC
 * (Chrome on Linux) or when `opus` is wanted.
 */
export async function compress(tab, source, target, options = {}) {
  const { bitrate = 192000, opus = false, loop = false } = options
  const aac = opus ? null : await encoded(tab, source, 'mp4a.40.2', bitrate, loop)
  const made = aac ?? (await encoded(tab, source, 'opus', Math.min(bitrate, 160000), loop))
  if (!made) fail('This browser can not encode sound. Install Google Chrome or Microsoft Edge.')
  if (!aac) {
    const file = target + '.ogg'
    ogg(file, made, options)
    return { file, skip: 0, wanted: made.samples, ...(await tab.run(open, pathToFileURL(file).href)) }
  }
  const file = target + '.m4a'
  const skip = await delay(tab, made.sides, bitrate)
  mp4(file, made, { ...options, bitrate, skip })
  return { file, skip, wanted: made.samples, ...(await tab.run(open, pathToFileURL(file).href)) }
}
export const sizeOf = (file) => {
  const n = fs.statSync(file).size
  return n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1000)) + ' KB'
}
export const near = (file) => path.relative('.', file).replaceAll('\\', '/') || '.'
