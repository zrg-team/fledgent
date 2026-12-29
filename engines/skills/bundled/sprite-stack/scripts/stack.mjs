#!/usr/bin/env node
// Turns a small model file into a sprite stack: slices, sheet, metadata, previews and a .vox file.
// Needs Node.js 18 or later and nothing else.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { deflateSync } from 'node:zlib'

const HELP = `Sprite stacks from a model file.

  stack.mjs new NAME [--size 32x20x14]     write models/NAME.mjs to start from
  stack.mjs build models/NAME.mjs          render it into out/NAME
  stack.mjs import FILE.vox                render a MagicaVoxel file into out/NAME

Options for build and import
  --out DIR        where the files go (default out/NAME)
  --spacing N      pixels between two layers in the previews (default 1)
  --squash N       height of the ground plane in the previews, 0.4 to 1 (default 1)
  --scale N        size of one pixel in the previews (default: fits)
  --frames N       steps of the turning preview (default 32)
`
const MAX = 256

function fail(text) {
  console.error('stack: ' + text)
  process.exit(1)
}

// ---------------------------------------------------------------- colours

function rgb(text) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(text).trim())
  if (!m) fail(`"${text}" is not a colour. Use #rrggbb or a name from the palette.`)
  const hex = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
}
const pack = ([r, g, b]) => ((r << 16) | (g << 8) | b) >>> 0
const unpack = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255]
/** Darker colours also turn a little colder, which reads as shadow instead of dirt. */
function darker(color, by) {
  const [r, g, b] = unpack(color)
  const k = 1 - by
  return pack([r * k * (1 - by * 0.12), g * k, Math.min(255, b * k * (1 + by * 0.18))].map(Math.round))
}

// ---------------------------------------------------------------- the grid

/** x: to the right, which is the front of the model. y: down in the slice. z: up, 0 is the ground. */
class Grid {
  constructor([w, d, h], palette = {}) {
    for (const n of [w, d, h])
      if (!Number.isInteger(n) || n < 1 || n > MAX)
        fail(`size has to be three whole numbers from 1 to ${MAX}.`)
    Object.assign(this, { w, d, h, palette })
    // 0 is empty. Everything else is a colour + 1.
    this.cells = new Uint32Array(w * d * h)
    this.lost = 0
  }
  color(c) {
    if (c === null || c === undefined || c === false || c === '') return 0
    if (typeof c === 'number') return c + 1
    return pack(rgb(Object.hasOwn(this.palette, c) ? this.palette[c] : c)) + 1
  }
  has(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.d && z < this.h
  }
  at(x, y, z) {
    return this.has(x, y, z) ? this.cells[(z * this.d + y) * this.w + x] : 0
  }
  put(x, y, z, value) {
    if (this.has(x, y, z)) this.cells[(z * this.d + y) * this.w + x] = value
    else if (value) this.lost++
  }

  // What a model file uses. Corners are included. Halves are rounded.
  set(x, y, z, c) {
    this.put(Math.round(x), Math.round(y), Math.round(z), this.color(c))
    return this
  }
  get(x, y, z) {
    const v = this.at(x, y, z)
    return v ? '#' + (v - 1).toString(16).padStart(6, '0') : null
  }
  /** A box from one corner to the other. `round` cuts the upright edges by so many pixels. */
  box([x0, y0, z0], [x1, y1, z1], c, { round = 0 } = {}) {
    const v = this.color(c)
    const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)].map(Math.round)
    const [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)].map(Math.round)
    const [az, bz] = [Math.min(z0, z1), Math.max(z0, z1)].map(Math.round)
    for (let z = az; z <= bz; z++)
      for (let y = ay; y <= by; y++)
        for (let x = ax; x <= bx; x++) {
          const ex = Math.max(ax + round - x, x - (bx - round), 0)
          const ey = Math.max(ay + round - y, y - (by - round), 0)
          if (round && ex && ey && Math.hypot(ex, ey) > round + 0.35) continue
          this.put(x, y, z, v)
        }
    return this
  }
  /** A round body. `axis` is the direction it stands in, and `at` its middle on the other two. */
  cylinder({ at, from, to, radius, top = radius, axis = 'z' }, c) {
    const v = this.color(c)
    const steps = Math.max(1, Math.abs(to - from))
    for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
      const r = radius + ((top - radius) * Math.abs(i - from)) / steps
      for (let a = Math.floor(at[0] - r); a <= Math.ceil(at[0] + r); a++)
        for (let b = Math.floor(at[1] - r); b <= Math.ceil(at[1] + r); b++) {
          if (Math.hypot(a - at[0], b - at[1]) > r + 0.2) continue
          if (axis === 'z') this.put(a, b, i, v)
          else if (axis === 'x') this.put(i, a, b, v)
          else this.put(a, i, b, v)
        }
    }
    return this
  }
  /** A ball, or an egg when `radius` holds three numbers. */
  ball(at, radius, c) {
    const v = this.color(c)
    const [rx, ry, rz] = [radius].flat().length === 3 ? radius : [radius, radius, radius]
    for (let z = Math.floor(at[2] - rz); z <= Math.ceil(at[2] + rz); z++)
      for (let y = Math.floor(at[1] - ry); y <= Math.ceil(at[1] + ry); y++)
        for (let x = Math.floor(at[0] - rx); x <= Math.ceil(at[0] + rx); x++) {
          const k = ((x - at[0]) / rx) ** 2 + ((y - at[1]) / ry) ** 2 + ((z - at[2]) / rz) ** 2
          if (k <= 1.06) this.put(x, y, z, v)
        }
    return this
  }
  /**
   * One slice, or the same slice from `z0` to `z1`, drawn with letters. `key` gives each letter a
   * colour. A dot or a space leaves what is there, and `x` as a colour of null takes it away.
   */
  slice(z, rows, key, { x = 0, y = 0 } = {}) {
    const [z0, z1] = [z].flat().length === 2 ? z : [z, z]
    rows = typeof rows === 'string' ? rows.replace(/^\n|\n\s*$/g, '').split('\n') : rows
    const indent = Math.min(...rows.filter((r) => r.trim()).map((r) => r.search(/\S/)), 99)
    if (typeof rows[0] === 'string') rows = rows.map((r) => r.slice(indent))
    rows.forEach((row, j) =>
      [...row].forEach((letter, i) => {
        if (letter === '.' || letter === ' ') return
        if (!Object.hasOwn(key, letter)) fail(`the letter "${letter}" has no colour in the key.`)
        for (let k = z0; k <= z1; k++) this.put(x + i, y + j, k, this.color(key[letter]))
      }),
    )
    return this
  }
  /** Any shape: `fn(x, y, z)` returns a colour, null to clear, or undefined to leave it. */
  each(fn) {
    for (let z = 0; z < this.h; z++)
      for (let y = 0; y < this.d; y++)
        for (let x = 0; x < this.w; x++) {
          const c = fn(x, y, z, this.get(x, y, z))
          if (c !== undefined) this.put(x, y, z, this.color(c))
        }
    return this
  }
  /** Copies one half onto the other. 'y' makes the left and right side of a vehicle equal. */
  mirror(axis = 'y') {
    const n = axis === 'x' ? this.w : this.d
    for (let z = 0; z < this.h; z++)
      for (let y = 0; y < this.d; y++)
        for (let x = 0; x < this.w; x++) {
          const i = axis === 'x' ? x : y
          if (i < n / 2) continue
          this.put(x, y, z, axis === 'x' ? this.at(n - 1 - x, y, z) : this.at(x, n - 1 - y, z))
        }
    return this
  }
  clear(a, b) {
    return this.box(a, b, null)
  }
}

// ---------------------------------------------------------------- looks

/** Sides are darker than tops, and the lower part is darker than the upper one. */
function shaded(g, { side = 0.16, ground = 0.26, steps = 4 } = {}) {
  const out = new Uint32Array(g.cells.length)
  let low = g.h,
    high = 0
  for (let i = 0; i < g.cells.length; i++)
    if (g.cells[i]) {
      const z = Math.floor(i / (g.w * g.d))
      low = Math.min(low, z)
      high = Math.max(high, z)
    }
  for (let z = 0; z < g.h; z++)
    for (let y = 0; y < g.d; y++)
      for (let x = 0; x < g.w; x++) {
        const v = g.at(x, y, z)
        if (!v) continue
        const height = high > low ? (z - low) / (high - low) : 1
        const step = Math.round((1 - height) * steps) / steps
        const covered = g.at(x, y, z + 1) ? side : 0
        const by = Math.min(0.75, ground * step + covered)
        out[(z * g.d + y) * g.w + x] = (by > 0.005 ? darker(v - 1, by) : v - 1) + 1
      }
  return Object.assign(Object.create(Grid.prototype), g, { cells: out })
}

// ---------------------------------------------------------------- pictures

class Picture {
  constructor(w, h) {
    this.w = w
    this.h = h
    this.data = new Uint8Array(w * h * 4)
  }
  fill(color) {
    const [r, g, b] = unpack(color)
    for (let i = 0; i < this.data.length; i += 4) this.data.set([r, g, b, 255], i)
    return this
  }
  dot(x, y, color, size = 1) {
    const [r, g, b] = unpack(color)
    for (let j = y; j < y + size; j++)
      for (let i = x; i < x + size; i++)
        if (i >= 0 && j >= 0 && i < this.w && j < this.h)
          this.data.set([r, g, b, 255], (j * this.w + i) * 4)
  }
}
const table = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n >>> 0
})
function crc(data) {
  let c = 0xffffffff
  for (const b of data) c = table[(c ^ b) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function png(p) {
  const raw = Buffer.alloc((p.w * 4 + 1) * p.h)
  for (let y = 0; y < p.h; y++)
    Buffer.from(p.data.buffer, y * p.w * 4, p.w * 4).copy(raw, y * (p.w * 4 + 1) + 1)
  const chunk = (type, body) => {
    const out = Buffer.alloc(body.length + 12)
    out.writeUInt32BE(body.length, 0)
    out.write(type, 4, 'latin1')
    body.copy(out, 8)
    out.writeUInt32BE(crc(out.subarray(4, body.length + 8)), body.length + 8)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(p.w, 0)
  head.writeUInt32BE(p.h, 4)
  head.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
/** An animated GIF of pictures that share at most 256 colours. */
function gif(frames, delay) {
  const { w, h } = frames[0]
  const colors = new Map()
  const indexed = frames.map((f) => {
    const out = new Uint8Array(w * h)
    for (let i = 0; i < out.length; i++) {
      const c = pack([f.data[i * 4], f.data[i * 4 + 1], f.data[i * 4 + 2]])
      if (!colors.has(c)) colors.set(c, colors.size)
      out[i] = colors.get(c)
    }
    return out
  })
  if (colors.size > 256) return undefined
  const word = (n) => [n & 255, (n >> 8) & 255]
  const lookup = Buffer.alloc(768)
  for (const [c, i] of colors) lookup.set(unpack(c), i * 3)
  const parts = [
    Buffer.from('GIF89a'),
    Buffer.from([...word(w), ...word(h), 0xf7, 0, 0]),
    lookup,
    Buffer.from([0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0]),
  ]
  for (const pixels of indexed) {
    parts.push(
      Buffer.from([
        0x21,
        0xf9,
        4,
        4,
        ...word(delay),
        0,
        0,
        0x2c,
        0,
        0,
        0,
        0,
        ...word(w),
        ...word(h),
        0,
        8,
      ]),
    )
    const data = lzw(pixels)
    for (let i = 0; i < data.length; i += 255) {
      const part = data.subarray(i, i + 255)
      parts.push(Buffer.from([part.length]), part)
    }
    parts.push(Buffer.from([0]))
  }
  parts.push(Buffer.from([0x3b]))
  return Buffer.concat(parts)
}
function lzw(pixels) {
  const out = []
  let bits = 0,
    count = 0,
    size = 9,
    next = 258,
    known = new Map()
  const emit = (code) => {
    bits |= code << count
    count += size
    while (count >= 8) {
      out.push(bits & 255)
      bits >>>= 8
      count -= 8
    }
  }
  emit(256)
  let now = pixels[0]
  for (let i = 1; i < pixels.length; i++) {
    const key = now * 256 + pixels[i]
    const found = known.get(key)
    if (found !== undefined) {
      now = found
      continue
    }
    emit(now)
    if (next < 4096) {
      known.set(key, next++)
      if (next > 1 << size && size < 12) size++
    } else {
      emit(256)
      known = new Map()
      next = 258
      size = 9
    }
    now = pixels[i]
  }
  emit(now)
  emit(257)
  if (count) out.push(bits & 255)
  return Buffer.from(out)
}

// ---------------------------------------------------------------- output

function slicePicture(g, z) {
  const p = new Picture(g.w, g.d)
  for (let y = 0; y < g.d; y++)
    for (let x = 0; x < g.w; x++) if (g.at(x, y, z)) p.dot(x, y, g.at(x, y, z) - 1)
  return p
}
/** All slices next to each other. The first one on the left is the ground. */
function sheet(g) {
  const p = new Picture(g.w * g.h, g.d)
  for (let z = 0; z < g.h; z++)
    for (let y = 0; y < g.d; y++)
      for (let x = 0; x < g.w; x++) if (g.at(x, y, z)) p.dot(z * g.w + x, y, g.at(x, y, z) - 1)
  return p
}
/** Draws the stack the way a game does. Positive angles turn it clockwise on the screen. */
function draw(p, g, angle, cx, cy, { scale, spacing, squash }) {
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)]
  const reach = Math.ceil(Math.hypot(g.w, g.d) / 2) + 1
  // A layer is drawn once for each pixel of its height, so no gaps show between two layers.
  const times = Math.max(1, Math.ceil(spacing))
  for (let z = 0; z < g.h; z++)
    for (let k = 0; k < times; k++) {
      const lift = Math.round((z * spacing + (k * spacing) / times) * 1)
      for (let sy = -Math.ceil(reach * squash); sy <= Math.ceil(reach * squash); sy++)
        for (let sx = -reach; sx <= reach; sx++) {
          const [px, py] = [sx + 0.5, (sy + 0.5) / squash]
          const x = Math.floor(px * cos + py * sin + g.w / 2)
          const y = Math.floor(-px * sin + py * cos + g.d / 2)
          const v = g.at(x, y, z)
          if (v) p.dot(cx + sx * scale, cy + (sy - lift) * scale, v - 1, scale)
        }
    }
}
const DIGITS = ['757', '262', '717', '717', '571', '747', '747', '711', '757', '757'].map(
  (_, n) =>
    [
      '111101101101111',
      '010110010010111',
      '111001111100111',
      '111001111001111',
      '101101111001001',
      '111100111001111',
      '111100111101111',
      '111001001001001',
      '111101111101111',
      '111101111001111',
    ][n],
)
function write(p, text, x, y, color, size) {
  for (const [i, c] of [...String(text)].entries())
    [...DIGITS[Number(c)]].forEach((on, n) => {
      if (on === '1') p.dot(x + (i * 4 + (n % 3)) * size, y + Math.floor(n / 3) * size, color, size)
    })
}
const BACK = 0x2a2f36,
  TILE = 0x343a43,
  TEXT = 0x9aa7b3
/** Eight directions on top and every slice with its number below: made to be looked at. */
function overview(g, look) {
  const span = Math.ceil(Math.hypot(g.w, g.d)) + 2
  const tall = Math.ceil(span * look.squash + g.h * look.spacing) + 2
  const scale = look.scale ?? Math.max(1, Math.min(8, Math.floor(1240 / (span * 4))))
  const width = Math.max(span * scale * 4, 480)
  const cell = Math.max(1, Math.min(6, Math.floor(width / (g.w + 2) / Math.min(8, g.h))))
  const [cw, ch] = [(g.w + 2) * cell, (g.d + 2) * cell + 12]
  const columns = Math.max(1, Math.floor(width / cw))
  const rows = Math.ceil(g.h / columns)
  const p = new Picture(width, tall * scale * 2 + rows * ch + 12).fill(BACK)
  const place = Math.floor(width / 4)
  for (let i = 0; i < 8; i++) {
    const cx = place * (i % 4) + Math.floor(place / 2)
    const cy =
      tall * scale * Math.floor(i / 4) +
      Math.ceil((g.h * look.spacing + (span * look.squash) / 2) * scale)
    write(p, i * 45, place * (i % 4) + 6, tall * scale * Math.floor(i / 4) + 6, TEXT, 2)
    draw(p, g, (i * Math.PI) / 4, cx, cy, { ...look, scale })
  }
  for (let z = 0; z < g.h; z++) {
    const left = (z % columns) * cw + cell,
      top = tall * scale * 2 + Math.floor(z / columns) * ch + 12
    for (let y = 0; y < g.d; y++)
      for (let x = 0; x < g.w; x++) {
        const v = g.at(x, y, z)
        p.dot(left + x * cell, top + y * cell, v ? v - 1 : TILE, cell)
      }
    write(p, z, left, top - 8, TEXT, 1)
  }
  return p
}
function turning(g, look, frames) {
  const span = Math.ceil(Math.hypot(g.w, g.d)) + 2
  const tall = Math.ceil(span * look.squash + g.h * look.spacing) + 2
  const scale = look.scale ?? Math.max(1, Math.min(8, Math.floor(360 / Math.max(span, tall))))
  return Array.from({ length: frames }, (_, i) => {
    const p = new Picture(span * scale, tall * scale).fill(BACK)
    const cy = Math.ceil((g.h * look.spacing + (span * look.squash) / 2) * scale)
    draw(p, g, (i / frames) * Math.PI * 2, Math.floor(p.w / 2), cy, { ...look, scale })
    return p
  })
}

// ---------------------------------------------------------------- MagicaVoxel

const VOX_COLORS = 255
/** In .vox files y points away from the viewer, so it runs against the rows of a slice. */
function toVox(g) {
  const colors = [...new Set(g.cells)].filter(Boolean)
  if (colors.length > VOX_COLORS) return undefined
  const index = new Map(colors.map((c, i) => [c, i + 1]))
  const chunk = (id, body, inner = Buffer.alloc(0)) => {
    const head = Buffer.alloc(12)
    head.write(id, 0, 'latin1')
    head.writeUInt32LE(body.length, 4)
    head.writeUInt32LE(inner.length, 8)
    return Buffer.concat([head, body, inner])
  }
  const size = Buffer.alloc(12)
  ;[g.w, g.d, g.h].forEach((n, i) => size.writeUInt32LE(n, i * 4))
  const list = []
  for (let z = 0; z < g.h; z++)
    for (let y = 0; y < g.d; y++)
      for (let x = 0; x < g.w; x++)
        if (g.at(x, y, z)) list.push(x, g.d - 1 - y, z, index.get(g.at(x, y, z)))
  const count = Buffer.alloc(4)
  count.writeUInt32LE(list.length / 4)
  const palette = Buffer.alloc(1024)
  colors.forEach((c, i) => palette.set([...unpack(c - 1), 255], i * 4))
  const inner = Buffer.concat([
    chunk('SIZE', size),
    chunk('XYZI', Buffer.concat([count, Buffer.from(list)])),
    chunk('RGBA', palette),
  ])
  const head = Buffer.alloc(8)
  head.write('VOX ', 0, 'latin1')
  head.writeUInt32LE(150, 4)
  return Buffer.concat([head, chunk('MAIN', Buffer.alloc(0), inner)])
}
function fromVox(file) {
  const data = readFileSync(file)
  if (data.toString('latin1', 0, 4) !== 'VOX ') fail(`${file} is not a MagicaVoxel file.`)
  let at = 8,
    size,
    cells,
    palette
  while (at + 12 <= data.length) {
    const id = data.toString('latin1', at, at + 4),
      length = data.readUInt32LE(at + 4),
      body = at + 12
    // Only the first model of a file is read.
    if (id === 'SIZE' && !size) size = [0, 4, 8].map((n) => data.readUInt32LE(body + n))
    if (id === 'XYZI' && !cells) cells = data.subarray(body + 4, body + 4 + data.readUInt32LE(body) * 4)
    if (id === 'RGBA') palette = data.subarray(body, body + 1024)
    at = id === 'MAIN' ? body : body + length
  }
  if (!size || !cells) fail(`${file} holds no model.`)
  if (!palette) fail(`${file} has no palette of its own. Save it again with a current MagicaVoxel.`)
  const g = new Grid(size)
  for (let i = 0; i < cells.length; i += 4) {
    const [x, y, z, c] = cells.subarray(i, i + 4)
    g.put(x, g.d - 1 - y, z, pack([...palette.subarray((c - 1) * 4, (c - 1) * 4 + 3)]) + 1)
  }
  return g
}

// ---------------------------------------------------------------- checks

/** Mistakes that are easy to make in numbers and hard to see in a list of boxes. */
function review(g) {
  const notes = []
  const filled = []
  for (let z = 0; z < g.h; z++) {
    let n = 0
    for (let i = 0; i < g.w * g.d; i++) if (g.cells[z * g.w * g.d + i]) n++
    filled.push(n)
  }
  const total = filled.reduce((a, b) => a + b, 0)
  if (!total) fail('the model is empty.')
  if (g.lost)
    notes.push(
      `${g.lost} voxels were outside the size and are missing. Make the model smaller or the size larger.`,
    )
  const first = filled.findIndex(Boolean),
    last = filled.findLastIndex(Boolean)
  if (first) notes.push(`The lowest ${first} layers are empty, so it floats above the ground.`)
  if (last < g.h - 1)
    notes.push(`The upper ${g.h - 1 - last} layers are empty. Reduce the height to ${last + 1}.`)
  const holes = filled.slice(first, last + 1).filter((n) => !n).length
  if (holes) notes.push(`${holes} layers in the middle are empty, so the model is cut in two.`)
  const box = [g.w, 0, g.d, 0]
  let sx = 0,
    sy = 0
  g.each((x, y, z, c) => {
    if (!c) return
    box[0] = Math.min(box[0], x)
    box[1] = Math.max(box[1], x)
    box[2] = Math.min(box[2], y)
    box[3] = Math.max(box[3], y)
    sx += x
    sy += y
  })
  const off = [(box[0] + box[1] + 1 - g.w) / 2, (box[2] + box[3] + 1 - g.d) / 2]
  if (Math.abs(off[0]) > 1 || Math.abs(off[1]) > 1)
    notes.push(`The model is ${off[0]} and ${off[1]} pixels off the middle, so it swings when it turns.`)
  const parts = pieces(g)
  if (parts > 1) notes.push(`There are ${parts} separate pieces. Check that nothing floats by mistake.`)
  let same = 1,
    longest = 1
  for (let z = 1; z < g.h; z++) {
    const n = g.w * g.d
    const equal = g.cells.subarray(z * n, z * n + n).every((v, i) => v === g.cells[(z - 1) * n + i])
    same = equal ? same + 1 : 1
    longest = Math.max(longest, same)
  }
  if (g.h >= 6 && longest > g.h * 0.6)
    notes.push(
      `${longest} of ${g.h} layers are equal, so it looks like a plain block. Taper it or add details.`,
    )
  // A voxel without neighbours in its slice is one pixel wide from every side.
  const at = (x, y, z) => (x < 0 || y < 0 || x >= g.w || y >= g.d ? 0 : g.cells[(z * g.d + y) * g.w + x])
  let thin = 0
  for (let y = 0; y < g.d; y++)
    for (let x = 0; x < g.w; x++)
      for (let z = 0, run = 0; z < g.h; z++) {
        const alone =
          at(x, y, z) && !at(x - 1, y, z) && !at(x + 1, y, z) && !at(x, y - 1, z) && !at(x, y + 1, z)
        run = alone ? run + 1 : 0
        if (run === 3) thin++
      }
  if (thin)
    notes.push(
      `Upright parts that are one pixel thick: ${thin}. They vanish at some angles, so make them two pixels thick.`,
    )
  const colors = new Set(g.cells)
  colors.delete(0)
  if (colors.size < 3)
    notes.push(`Only ${colors.size} colours. Three to eight make parts easier to tell apart.`)
  return { total, colors: colors.size, notes }
}
function pieces(g) {
  const seen = new Uint8Array(g.cells.length)
  let count = 0
  const step = [1, -1, g.w, -g.w, g.w * g.d, -g.w * g.d]
  for (let start = 0; start < seen.length; start++) {
    if (!g.cells[start] || seen[start]) continue
    count++
    const todo = [start]
    seen[start] = 1
    while (todo.length) {
      const i = todo.pop(),
        x = i % g.w,
        y = Math.floor(i / g.w) % g.d
      for (const [n, s] of step.entries()) {
        if (
          (n === 0 && x === g.w - 1) ||
          (n === 1 && !x) ||
          (n === 2 && y === g.d - 1) ||
          (n === 3 && !y)
        )
          continue
        const j = i + s
        if (j < 0 || j >= seen.length || seen[j] || !g.cells[j]) continue
        seen[j] = 1
        todo.push(j)
      }
    }
  }
  return count
}

// ---------------------------------------------------------------- viewer

const viewer = (
  name,
  g,
  image,
  look,
) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${name}</title>
<style>html,body{margin:0;height:100%;background:#20252b;color:#d8e0e6;font:14px system-ui,sans-serif}body{display:grid;grid-template-rows:1fr auto}canvas{width:100%;height:100%;min-height:0;cursor:grab;touch-action:none;image-rendering:pixelated}form{display:flex;flex-wrap:wrap;gap:10px 26px;padding:14px 20px;background:#181c21}label{display:flex;align-items:center;gap:9px}input[type=range]{width:130px}</style>
<canvas aria-label="${name}, drag to turn"></canvas>
<form><b>${name}</b><span>${g.w} × ${g.d}, ${g.h} layers</span><label>Layer spacing <input type="range" id="spacing" min="0.5" max="4" step="0.25" value="${look.spacing}"></label><label>View from above <input type="range" id="squash" min="0.4" max="1" step="0.05" value="${look.squash}"></label><label>Size <input type="range" id="scale" min="1" max="16" step="1" value="8"></label><label><input type="checkbox" id="turn" checked> Turn</label></form>
<script>
const image=new Image(),W=${g.w},D=${g.d},H=${g.h},canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d'),$=id=>document.getElementById(id)
let angle=.6,drag=0,last=0
if(matchMedia('(prefers-reduced-motion: reduce)').matches)$('turn').checked=false
canvas.onpointerdown=e=>{drag=1;canvas.setPointerCapture(e.pointerId);$('turn').checked=false}
canvas.onpointermove=e=>{if(drag)angle+=e.movementX*.012}
canvas.onpointerup=()=>{drag=0}
canvas.onwheel=e=>{$('scale').value-=Math.sign(e.deltaY);e.preventDefault()}
function frame(now){
  if($('turn').checked)angle+=Math.min(50,now-last)*.0009
  last=now
  const r=devicePixelRatio,w=canvas.width=canvas.clientWidth*r,h=canvas.height=canvas.clientHeight*r
  const scale=$('scale').value*r,gap=+$('spacing').value,squash=+$('squash').value,times=Math.max(1,Math.ceil(gap*scale))
  ctx.imageSmoothingEnabled=false
  for(let z=0;z<H;z++)for(let k=0;k<times;k++){
    ctx.setTransform(1,0,0,squash,Math.round(w/2),Math.round(h/2+H*gap*scale/2-z*gap*scale-k))
    ctx.rotate(angle)
    ctx.drawImage(image,z*W,0,W,D,-W*scale/2,-D*scale/2,W*scale,D*scale)
  }
  requestAnimationFrame(frame)
}
image.onload=()=>requestAnimationFrame(frame)
image.src='data:image/png;base64,${image.toString('base64')}'
</script>
`

// ---------------------------------------------------------------- commands

const starter = (
  name,
  [w, d, h],
) => `// ${name}: ${w} wide, ${d} deep, ${h} layers. The front points to the right (+x), z 0 is the ground.
// Build it with: node <skill folder>/scripts/stack.mjs build models/${name}.mjs
export default {
  size: [${w}, ${d}, ${h}],
  palette: {
    body: '#d9483b',
    trim: '#f2c14e',
    glass: '#8fd3e8',
    dark: '#2b2d3a',
  },
  // side: how much darker sides are than tops. ground: how much darker the lowest layer is.
  shade: { side: 0.16, ground: 0.26 },
  build(v) {
    v.box([1, 1, 0], [${w - 2}, ${d - 2}, ${Math.max(1, Math.floor(h * 0.5))}], 'body', { round: 3 })
    v.box([${Math.floor(w * 0.3)}, 3, ${Math.floor(h * 0.5) + 1}], [${Math.floor(w * 0.72)}, ${d - 4}, ${h - 2}], 'glass', { round: 2 })
    v.box([${Math.floor(w * 0.34)}, 4, ${h - 1}], [${Math.floor(w * 0.68)}, ${d - 5}, ${h - 1}], 'trim', { round: 2 })
  },
}
`
function options(list) {
  const o = {},
    rest = []
  for (let i = 0; i < list.length; i++) {
    if (!list[i].startsWith('--')) rest.push(list[i])
    else if (list[i] === '--help') o.help = true
    else if (i + 1 < list.length) o[list[i].slice(2)] = list[++i]
    else fail(`${list[i]} needs a value.`)
  }
  return { o, rest }
}
function number(o, name, low, high) {
  if (o[name] === undefined) return undefined
  const n = Number(o[name])
  if (!(n >= low && n <= high)) fail(`--${name} has to be from ${low} to ${high}.`)
  return n
}
function save(name, plain, looks, o) {
  const look = {
    spacing: number(o, 'spacing', 0.25, 8) ?? 1,
    squash: number(o, 'squash', 0.4, 1) ?? 1,
    scale: number(o, 'scale', 1, 32),
  }
  const { total, colors, notes } = review(plain)
  const g = looks === false ? plain : shaded(plain, looks)
  const out = path.resolve(o.out ?? path.join('out', name))
  const layers = path.join(out, 'layers')
  // Slices of an earlier, higher version must not stay behind.
  rmSync(layers, { recursive: true, force: true })
  mkdirSync(layers, { recursive: true })
  const image = png(sheet(g))
  writeFileSync(path.join(out, name + '.png'), image)
  for (let z = 0; z < g.h; z++)
    writeFileSync(
      path.join(layers, `${name}_${String(z).padStart(2, '0')}.png`),
      png(slicePicture(g, z)),
    )
  const meta = {
    name,
    image: name + '.png',
    width: g.w,
    height: g.d,
    layers: g.h,
    columns: g.h,
    order: 'bottom-first',
    layout: 'horizontal',
    padding: 0,
    front: 'right',
    pivot: [0.5, 0.5],
    spacing: look.spacing,
  }
  writeFileSync(path.join(out, name + '.json'), JSON.stringify(meta, null, 2) + '\n')
  writeFileSync(path.join(out, 'preview.png'), png(overview(g, look)))
  const film = gif(turning(g, look, number(o, 'frames', 4, 120) ?? 32), 7)
  if (film) writeFileSync(path.join(out, 'preview.gif'), film)
  else notes.push('More than 256 colours after shading, so there is no preview.gif. Use fewer colours.')
  // The plain colours, because shading twice would make it too dark.
  const vox = toVox(plain)
  if (vox) writeFileSync(path.join(out, name + '.vox'), vox)
  writeFileSync(path.join(out, 'viewer.html'), viewer(name, g, image, look))
  const shown = path.relative(process.cwd(), out).replaceAll('\\', '/') || '.'
  console.log(`${name}: ${g.w} x ${g.d}, ${g.h} layers, ${total} voxels, ${colors} colours`)
  console.log(`${shown}/${name}.png       sheet, first slice on the left is the ground`)
  console.log(`${shown}/${name}.json      size and layout for the game`)
  console.log(`${shown}/layers/           one picture for each slice`)
  console.log(`${shown}/preview.png       8 directions and all slices: look at this one`)
  if (film) console.log(`${shown}/preview.gif       turning`)
  console.log(`${shown}/viewer.html       turn it by hand in a browser`)
  if (vox) console.log(`${shown}/${name}.vox       for MagicaVoxel`)
  for (const n of notes) console.log('CHECK: ' + n)
}
const nameOf = (file) =>
  path
    .basename(file)
    .replace(/\.\w+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-') || 'model'

const { o, rest } = options(process.argv.slice(2))
const [action, target] = rest
if (o.help || !action) console.log(HELP)
else if (!target) fail(`${action} needs a name or a file.`)
else if (action === 'new') {
  const name = nameOf(target + '.mjs')
  const size = (o.size ?? '32x20x14').split('x').map(Number)
  if (size.length !== 3 || size.some((n) => !Number.isInteger(n) || n < 8 || n > MAX))
    fail('--size looks like 32x20x14, with at least 8 each.')
  const file = path.join('models', name + '.mjs')
  if (existsSync(file)) fail(`${file} exists already.`)
  mkdirSync('models', { recursive: true })
  writeFileSync(file, starter(name, size))
  console.log('Wrote ' + file.replaceAll('\\', '/'))
} else if (action === 'build') {
  if (!existsSync(target)) fail(`${target} does not exist.`)
  const { default: model } = await import(pathToFileURL(path.resolve(target)).href + '?' + Date.now())
  if (!model?.size || typeof model.build !== 'function')
    fail(`${target} has to export { size, palette, build(v) }.`)
  const g = new Grid(model.size, model.palette)
  model.build(g)
  save(model.name ? nameOf(model.name + '.x') : nameOf(target), g, model.shade, o)
} else if (action === 'import') {
  if (!existsSync(target)) fail(`${target} does not exist.`)
  save(nameOf(target), fromVox(target), undefined, o)
} else fail(`"${action}" is not a command. See --help.`)
