import { dyes, sprites, expressions, FIXED, PARTS, FIT, EYES } from './art'
import type { TeamLook } from '@fledgent/contracts'
const {
  back: BACKS,
  right: HELD,
  hat: HATS,
  glasses: GLASSES,
  face: FACES,
  outfit: OUTFITS,
  neck: NECKS,
} = PARTS
type Picture = { shape: string; color: string }
type Grid = Map<number, string>
type Paths = [string, string][]
type Drawing = { box: string; under: Paths; eyes: Paths; front: Paths }
const mix = (hex: string, to: string, part: number) =>
  '#' +
  [1, 3, 5]
    .map((i) =>
      Math.round(
        parseInt(hex.slice(i, i + 2), 16) * (1 - part) + parseInt(to.slice(i, i + 2), 16) * part,
      )
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
const lightOf = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [x, y] = [lightOf(a), lightOf(b)].sort((p, q) => p - q)
  return (y + 0.05) / (x + 0.05)
}
const INK = '#10201d',
  WHITE = '#ffffff'
const inkOn = (c: string) => (contrast(c, INK) >= 3 ? INK : WHITE)

/* The characters are paths. Here they become pixels, so that something can be cut to their outline. */
function pixels(d = '') {
  const g = Array.from({ length: 16 }, () => Array(16).fill(0))
  let x = 0,
    y = 0,
    sx = 0,
    sy = 0
  const fall = (a: number, b: number) => {
    const s = b > a ? 1 : -1
    for (let r = Math.min(a, b); r < Math.max(a, b); r++) for (let c = x; c < 16; c++) g[r][c] += s
  }
  for (const [, k, rest] of d.matchAll(/([MhHvVz])([^MhHvVz]*)/g)) {
    const n = (rest.match(/-?\d+/g) ?? []).map(Number)
    if (k === 'M') {
      ;[x, y] = n
      sx = x
      sy = y
    } else if (k === 'h') x += n[0]
    else if (k === 'H') x = n[0]
    else {
      const to = k === 'v' ? y + n[0] : k === 'V' ? n[0] : sy
      fall(y, to)
      y = to
      if (k === 'z') x = sx
    }
  }
  return g
}
const known: Record<string, Record<string, number[][]>> = {}
const shapeOf = (id: string) =>
  (known[id] ??= Object.fromEntries(
    ['body', 'shade', 'shine', 'patch', 'detail'].map((k) => [k, pixels(sprites[id][k as 'body'])]),
  ))
const lastOf = (id: string) => shapeOf(id).body.findLastIndex((r) => r.some(Boolean))
/** A character as a grid of colors, exactly as components/AgentSprite.tsx paints it. */
function bodyOf({ shape, color }: Picture) {
  const at = shapeOf(shape),
    { tone, trim } = sprites[shape],
    ink = inkOn(color)
  const marking = tone ?? (contrast(color, WHITE) < 1.2 ? INK : WHITE)
  return at.body.map((row, y) =>
    row.map((on, x) => {
      let c = on ? color : ''
      const over = (to: string, part: number) => {
        c = c ? mix(c, to, part) : to
      }
      if (at.shade[y][x]) over(ink, 0.32)
      if (at.patch[y][x]) over(marking, tone ? 1 : marking === ink ? 0.2 : 0.55)
      if (at.shine[y][x]) over('#ffffff', 0.7)
      if (at.detail[y][x]) over(trim ?? ink, 1)
      if (shape === 'bot' && y > 6 && y < 11 && (y === 7 ? x > 3 && x < 12 : x > 2 && x < 13))
        over(ink, ink === INK ? 1 : 0.2)
      return c
    }),
  )
}
/* The eyes of the app as pixels: left eye, and the right one where it is not the same. */
function eyesOf(
  { shape, color }: Picture,
  look: string,
  put: (x: number, y: number, c: string) => void,
) {
  const { tone, eyePatch, eye = [4, 8] } = sprites[shape],
    visor = shape === 'bot'
  const iris = visor ? WHITE : inkOn(eyePatch && tone ? tone : color),
    glint = inkOn(iris)
  const x = look === 'classic' ? eye[0] : Math.min(4, eye[0])
  expressions[look].forEach((name, i) => {
    const left = i ? 14 - x : x
    if (visor && name === 'classic')
      return [0, 1].forEach((j) => put(left + (i ? 0 : 1), eye[1] + j, iris))
    EYES[name].forEach(([a, b], n) => put(left + a, eye[1] + b, name === 'classic' && !n ? glint : iris))
  })
}

/** Pixels that become paths, one for each color. */
const W = 28
const sheet = () => new Map<number, string>()
const paths = (grid: Grid): Paths => {
  const by: Record<string, string[]> = {}
  const keys = [...grid.keys()].sort((a, b) => a - b)
  for (let i = 0; i < keys.length; ) {
    const k = keys[i],
      c = grid.get(k)!
    let n = 1
    while (keys[i + n] === k + n && (k % 64) + n < 64 && grid.get(k + n) === c) n++
    ;(by[c] ??= []).push(`M${(k % 64) - 16} ${(k >> 6) - 16}h${n}v1h-${n}z`)
    i += n
  }
  return Object.entries(by).map(([c, d]) => [c, d.join('')])
}
const wide = (map: string) => Math.max(...map.split('/').map((r) => r.length))
const paint = (own: string, detail: string, body: string): Record<string, string> => ({
  ...FIXED,
  1: own,
  3: mix(own, '#000000', 0.24),
  7: mix(own, '#ffffff', 0.42),
  2: detail,
  6: mix(detail, '#000000', 0.24),
  b: body,
  B: mix(body, '#000000', 0.24),
})

const memo = new Map<string, Drawing>(),
  X = 6,
  FLOOR = 28
/**
 * A member of the team. `project` is the icon of the project, `look.shape` another character if the member has
 * one. `bust` is for places below 40 pixels: closer, with a shorter belly and without what is held.
 */
export function figure(look: TeamLook, project: Picture, bust: boolean): Drawing {
  const key = JSON.stringify([look, project.shape, project.color, bust])
  const ready = memo.get(key)
  if (ready) return ready
  const shape =
      look.shape && Object.hasOwn(sprites, look.shape)
        ? look.shape
        : Object.hasOwn(sprites, project.shape)
          ? project.shape
          : 'bot',
    color = project.color
  const { eye = [4, 8] } = sprites[shape]
  const {
    cut,
    over = 0,
    belly: [bx, bw] = [1, 14],
    feet = 16,
    low,
    brow = eye[1] - 2,
    ears = [],
    rows = low ? 4 : Math.min(6, 5 + cut + 1 - Math.min(feet, lastOf(shape) + 1) + 1),
  } = FIT[shape]
  const has = (k: keyof typeof PARTS) =>
    !!look[k] && look[k] !== 'none' && Object.hasOwn(PARTS[k], look[k]!)
  const dressed = has('outfit') || has('neck'),
    more = dressed ? (bust ? rows - 1 : rows) : 0
  const skin = bodyOf({ shape, color }),
    at = shapeOf(shape)
  const main = look.main ?? dyes[7],
    detail = look.detail ?? dyes[2],
    top = look.top ?? main
  const own = paint(main, detail, color)
  // Everything below the face: the new rows, then the last rows of the character.
  const start = cut + 1 - (dressed ? over : 0),
    lower: string[][] = []
  if (dressed) {
    for (let i = 0; i < more + over; i++)
      lower.push(
        Array.from({ length: 16 }, (_, x) =>
          x >= bx && x < bx + bw ? (x === bx + bw - 1 ? 'S' : '#') : '.',
        ),
      )
    if (low) low.split('/').forEach((r) => lower.push([...r]))
    else
      for (let y = cut + 1; y < 16; y++)
        lower.push(
          at.body[y].map((on, x) =>
            !on || (y < feet && (x < bx || x >= bx + bw)) ? '.' : at.shade[y][x] ? 'S' : '#',
          ),
        )
  }
  while (lower.length && lower.at(-1)!.every((c) => c === '.')) lower.pop()
  const height = dressed ? start + lower.length : lastOf(shape) + 1
  const Y = FLOOR - height
  const under = sheet(),
    eyes = sheet(),
    front = sheet()
  let high = FLOOR
  const dot = (to: Grid, x: number, y: number, c: string) => {
    if (c && x > -16 && x < 48) to.set((y + 16) * 64 + x + 16, c)
  }
  const onto = (x: number, y: number) =>
    front.get((y + 16) * 64 + x + 16) ??
    eyes.get((y + 16) * 64 + x + 16) ??
    under.get((y + 16) * 64 + x + 16)
  const lay = (
    to: Grid,
    map: string,
    x: number,
    y: number,
    colors: Record<string, string | number>,
    mirror = false,
  ) =>
    map.split('/').forEach((row, j) => {
      const cells = mirror ? [...row].reverse() : [...row]
      cells.forEach((c, i) => {
        if (c === '.') return
        let ink = String(colors[c] ?? '#ff00ff')
        if (c === 'm' && Number(colors.glass)) {
          const below = onto(x + i, y + j)
          ink = below
            ? mix(below, ink, Number(colors.glass))
            : ink +
              Math.round(Number(colors.glass) * 255)
                .toString(16)
                .padStart(2, '0')
        }
        dot(to, x + i, y + j, ink)
      })
    })
  if (has('back')) {
    const [, m, y] = BACKS[look.back!],
      behind = Y + (dressed ? start + over : height - 4) - 14
    lay(under, m, X - 4, behind + y, own)
  }
  const lowest = dressed ? feet - cut - 1 + more + over : 0
  if (dressed) {
    const [, chest, sleeve, hem] = has('outfit') ? OUTFITS[look.outfit!] : OUTFITS.none
    const covered = low ? more + over + 1 : Math.min(lower.length, lowest),
      plain = !has('outfit')
    const rows = (has('neck') && look.outfit === 'tee' ? '11111111' : chest).split('/'),
      edge = Math.max(0, (bw - 8) / 2)
    lower.forEach((row, j) =>
      row.forEach((c, x) => {
        if (c === '.') return
        let col = color
        if (
          low ||
          j < more + over ||
          !at.patch[cut + 1 + j - more - over]?.[x] ||
          (plain === false && j < covered)
        ) {
        } else col = skin[cut + 1 + j - more - over][x]
        if (!plain && j < covered) {
          const side = x < 4 ? 4 - x : x > 11 ? x - 11 : 0,
            arm = sleeve[Math.min(j, 3)]
          const letter =
            j === covered - 1
              ? hem[side ? 0 : x - 4]
              : !side
                ? (rows[j] ?? rows.at(-1)!)[x - 4]
                : edge > 2 && side === 1
                  ? ((
                      { 1: '3', 2: '6', 4: 's', s: 'S', b: 'B', y: 'o', k: 'k' } as Record<
                        string,
                        string
                      >
                    )[arm] ?? arm)
                  : arm
          col = own[letter] ?? color
        }
        const real = j >= more + over && !low ? skin[cut + 1 + j - more - over][x] : null
        if (real && (plain || j >= covered)) {
          dot(under, x + X, Y + start + j, real)
          return
        }
        dot(under, x + X, Y + start + j, c === 'S' ? mix(col, INK, 0.26) : col)
      }),
    )
  }
  if (has('neck')) {
    const [, m] = NECKS[look.neck!],
      w = wide(m),
      edge = lower.map((r) => r.map((c) => c !== '.'))
    m.split('/').forEach((row, j) =>
      [...row].forEach((c, i) => {
        const x = 8 - w / 2 + i
        if (c !== '.' && edge[j + over]?.[x]) dot(under, x + X, Y + start + over + j, own[c])
      }),
    )
  }
  const faceEnd = dressed ? cut : 15
  skin.forEach((row, y) => {
    if (y <= faceEnd)
      row.forEach((c, x) => {
        if (!dressed || shape !== 'octopus' || y < 11 || (x > 1 && x < 14)) dot(under, x + X, Y + y, c)
      })
  })
  const lens = has('glasses') ? GLASSES[look.glasses!][2] : undefined
  const ey = Y + eye[1]
  if (lens?.under) lay(under, lens.under, X, lens.down ? ey + lens.down - 1 : ey - 1, own)
  const hidden = lens?.band || (lens?.dark && lens.only === undefined)
  if (!hidden)
    eyesOf(
      { shape, color },
      look.eyes && Object.hasOwn(expressions, look.eyes) ? look.eyes : 'classic',
      (x, y, c) => dot(eyes, x + X, Y + y, c),
    )
  if (has('face')) {
    const [, m, o = {}] = FACES[look.face!],
      w = wide(m)
    lay(front, m, X + 8 - w / 2 + (o.dx ?? 0), ey + 3 - (o.up ?? 0), paint(detail, detail, color))
  }
  if (lens) {
    const o = lens,
      [, m] = GLASSES[look.glasses!],
      y = ey - 1,
      x = [eye[0] + X - 1, 14 - eye[0] + X - 1]
    if (o.band) lay(front, o.band, X, y, { ...own, glass: 0.8 })
    else if (m) {
      if (o.strap)
        for (let i = 0; i < 16; i++)
          if (at.body[eye[1] + (o.only === 0 ? 0 : 1)]?.[i])
            dot(front, i + X, y + (o.only === 0 ? 1 : 2), FIXED.k)
      x.forEach((left, i) => {
        if (o.only !== undefined && o.only !== i) return
        lay(
          front,
          m,
          left - (o.five && !i ? 1 : 0),
          y,
          { ...own, L: i ? FIXED.u : FIXED.r, glass: o.glass ? 0.55 : 0 },
          !!i,
        )
      })
      if (o.bridge !== undefined && x[1] - x[0] > 4)
        lay(
          front,
          (o.dark
            ? look.glasses === 'three'
              ? '4'
              : look.glasses === 'aviators'
                ? 'y'
                : 'k'
            : (o.rim ?? '2')
          ).repeat(x[1] - x[0] - 4),
          x[0] + 4,
          y + 1 + (o.bridge ?? 0),
          own,
        )
      if (o.chain) lay(front, '.y/y./y./.y/.y', x[1] + 3, y + 4, own)
    }
  }
  if (has('hat')) {
    const [, m, o = {}] = HATS[look.hat!],
      w = wide(m),
      n = m.split('/').length
    const y = o.fixed ? Y + Math.min(cut + 2, 14) - n : Y + brow + 1 - n + (o.drop ?? 0)
    lay(front, m, X + 8 - w / 2 + (o.dx ?? 0), y, {
      ...paint(top, detail, color),
      glass: o.glass ? 0.38 : 0,
    })
    if (!o.front)
      for (const [ex, eyy, ew, eh] of ears)
        for (let j = eyy; j < eyy + eh; j++)
          for (let i = ex; i < ex + ew; i++) dot(front, i + X, Y + j, skin[j][i])
  }
  if (!bust)
    for (const side of ['left', 'right'] as const)
      if (has(side)) {
        const [, m, hx, hy, o = {}] = HELD[look[side]!],
          w = wide(m),
          right = side === 'right'
        const hold = dressed ? Y + start + over + 2 : Y + height - 4
        if (o.center) {
          lay(front, m, X + 8 - w / 2, hold - 1, own)
          continue
        }
        const px = right ? X + bx + bw - 1 : X + bx - 1
        lay(front, m, right ? px + 1 - hx : px - (w - 1 - hx), hold + 1 - hy, own, !right)
        // The paw lies over what it holds.
        lay(front, 'bb/BB', px, hold, own)
      }
  for (const g of [under, front])
    for (const k of g.keys()) {
      const y = (k >> 6) - 16
      if (y < high) high = y
    }
  let box = `0 0 ${W} ${W}`
  if (bust) {
    const s = Math.min(22, Math.max(18, FLOOR - high))
    box = `${X + 8 - s / 2} ${high > FLOOR - s ? FLOOR - s : Math.max(high, FLOOR - s - 2)} ${s} ${s}`
  }
  const result = { box, under: paths(under), eyes: paths(eyes), front: paths(front) }
  if (memo.size >= 512) memo.delete(memo.keys().next().value!)
  memo.set(key, result)
  return result
}
