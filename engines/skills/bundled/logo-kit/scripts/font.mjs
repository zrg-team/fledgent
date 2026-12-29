/* Reads the outlines of letters from a TrueType font, so that a logo does not need the font. */
import fs from 'node:fs'

/** Gives `glyph(character)`: its path in font units with y upwards, or null when it is missing. */
export function readFont(file, face = 0) {
  const d = fs.readFileSync(file)
  const tag = (at) => d.toString('latin1', at, at + 4)
  let start = 0
  if (tag(0) === 'ttcf') {
    if (face >= d.readUInt32BE(8)) throw Error(`This file has only ${d.readUInt32BE(8)} fonts.`)
    start = d.readUInt32BE(12 + face * 4)
  }
  const tables = {}
  for (let i = 0; i < d.readUInt16BE(start + 4); i++) {
    const at = start + 12 + i * 16
    tables[tag(at)] = d.readUInt32BE(at + 8)
  }
  if (!tables.glyf)
    throw Error('This font keeps its letters in the PostScript way. Take one that ends in .ttf.')
  const { head, maxp, cmap, loca, glyf } = tables
  const long = d.readInt16BE(head + 50) === 1,
    count = d.readUInt16BE(maxp + 4)
  const place = (g) => glyf + (long ? d.readUInt32BE(loca + g * 4) : d.readUInt16BE(loca + g * 2) * 2)

  const maps = []
  for (let i = 0; i < d.readUInt16BE(cmap + 2); i++) {
    const at = cmap + d.readUInt32BE(cmap + 8 + i * 8)
    maps.push({ at, format: d.readUInt16BE(at) })
  }
  const map = maps.find((m) => m.format === 12) ?? maps.find((m) => m.format === 4)
  if (!map) throw Error('This font has no table of characters that can be read here.')
  const find = (code) => {
    const { at } = map
    if (map.format === 12) {
      for (let i = 0; i < d.readUInt32BE(at + 12); i++) {
        const g = at + 16 + i * 12,
          from = d.readUInt32BE(g)
        if (code >= from && code <= d.readUInt32BE(g + 4)) return d.readUInt32BE(g + 8) + code - from
      }
      return 0
    }
    const double = d.readUInt16BE(at + 6)
    for (let i = 0; i < double; i += 2) {
      if (d.readUInt16BE(at + 14 + i) < code) continue
      const from = d.readUInt16BE(at + 16 + double + i),
        delta = d.readUInt16BE(at + 16 + double * 2 + i),
        spot = at + 16 + double * 3 + i,
        offset = d.readUInt16BE(spot)
      if (from > code) return 0
      if (!offset) return (code + delta) & 0xffff
      const g = d.readUInt16BE(spot + offset + (code - from) * 2)
      return g && (g + delta) & 0xffff
    }
    return 0
  }

  /** The outlines of a glyph as lists of points: `[x, y, on the curve]`. */
  function shapes(g, depth = 0) {
    if (g >= count || depth > 6 || place(g) === place(g + 1)) return []
    let p = place(g)
    const parts = d.readInt16BE(p)
    p += 10
    if (parts < 0) {
      const all = []
      for (let flags = 0x20; flags & 0x20; ) {
        flags = d.readUInt16BE(p)
        const part = d.readUInt16BE(p + 2)
        p += 4
        const [dx, dy] =
          flags & 1 ? [d.readInt16BE(p), d.readInt16BE(p + 2)] : [d.readInt8(p), d.readInt8(p + 1)]
        p += flags & 1 ? 4 : 2
        const next = () => (p += 2) && d.readInt16BE(p - 2) / 16384
        let [a, b, c, e] = [1, 0, 0, 1]
        if (flags & 8) a = e = next()
        else if (flags & 0x40) [a, e] = [next(), next()]
        else if (flags & 0x80) [a, b, c, e] = [next(), next(), next(), next()]
        for (const line of shapes(part, depth + 1))
          all.push(line.map(([x, y, on]) => [a * x + c * y + dx, b * x + e * y + dy, on]))
      }
      return all
    }
    const ends = Array.from({ length: parts }, (_, i) => d.readUInt16BE(p + i * 2))
    p += parts * 2
    p += 2 + d.readUInt16BE(p)
    const total = (ends.at(-1) ?? -1) + 1,
      flags = []
    while (flags.length < total) {
      const f = d[p++]
      flags.push(f)
      if (f & 8) for (let n = d[p++]; n--; ) flags.push(f)
    }
    const axis = (short, same) => {
      let v = 0
      return flags.map((f) => {
        if (f & short) v += f & same ? d[p++] : -d[p++]
        else if (!(f & same)) {
          v += d.readInt16BE(p)
          p += 2
        }
        return v
      })
    }
    const xs = axis(2, 16),
      ys = axis(4, 32)
    return ends.map((end, i) => {
      const from = i ? ends[i - 1] + 1 : 0
      return Array.from({ length: end - from + 1 }, (_, k) => [
        xs[from + k],
        ys[from + k],
        flags[from + k] & 1,
      ])
    })
  }
  return {
    units: d.readUInt16BE(head + 18),
    glyph(character) {
      const g = find(character.codePointAt(0))
      return g ? shapes(g) : null
    },
  }
}

/** Outlines as an SVG path, moved by `x` and `y` and made larger by `scale`. */
export function toPath(lines, x, y, scale) {
  const n = (v) => String(Math.round(v * 100) / 100)
  const at = (p) => n(x + p[0] * scale) + ' ' + n(y - p[1] * scale)
  const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1]
  return lines
    .filter((line) => line.length > 1)
    .map((line) => {
      // Two points beside the curve have a point on it between them.
      const full = line.flatMap((p, i) => {
        const next = line[(i + 1) % line.length]
        return p[2] || next[2] ? [p] : [p, middle(p, next)]
      })
      const first = full.findIndex((p) => p[2])
      const turn = [...full.slice(first), ...full.slice(0, first), full[first]]
      let path = 'M' + at(turn[0])
      for (let i = 1; i < turn.length; i++)
        path += turn[i][2] ? 'L' + at(turn[i]) : 'Q' + at(turn[i]) + ' ' + at(turn[++i])
      return path + 'Z'
    })
    .join('')
}
