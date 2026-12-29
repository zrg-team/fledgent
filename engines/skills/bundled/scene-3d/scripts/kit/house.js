/*
 * A floor plan in metres becomes a house: walls with openings, floors, furniture, a view from above
 * like into a dollhouse, and a walk at eye height. In the plan x goes to the right and y goes down,
 * as on paper. Rooms touch each other; the script finds out where walls stand.
 */
import * as THREE from 'three'
import { rigs } from './light.js'
import { paint } from './paint.js'
import { group, join, mesh, shape } from './shape.js'
import { furniture, style } from './furniture.js'
import { clamp, follow, slide } from './play.js'
import { forest, rocks, scatter, tufts, wind } from './nature.js'
import words from './rooms.json'

const round = (x) => Math.round(x * 1000) / 1000
/** Corners of a room, clockwise on paper. */
const corners = (r) =>
  r.points ?? [
    [r.x, r.y],
    [r.x + r.w, r.y],
    [r.x + r.w, r.y + r.d],
    [r.x, r.y + r.d],
  ]
const areaOf = (p) =>
  Math.abs(
    p.reduce((n, a, i) => n + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0),
  ) / 2
const inside = (p, x, y) => {
  let yes = false
  for (let i = 0, k = p.length - 1; i < p.length; k = i++)
    if (
      p[i][1] > y !== p[k][1] > y &&
      x < ((p[k][0] - p[i][0]) * (y - p[i][1])) / (p[k][1] - p[i][1]) + p[i][0]
    )
      yes = !yes
  return yes
}
/** What a room is used for, from its field `use` or its name in some languages. */
function useOf(room) {
  const name = (room.use ?? room.name ?? '').toLowerCase()
  if (words[name]) return name
  return Object.keys(words).find((k) => new RegExp(words[k]).test(name)) ?? 'other'
}

/** Finds walls from the edges of rooms: between two rooms a thin one, to the outside a thick one. */
function findWalls(plan, problems) {
  const lines = new Map()
  for (const room of plan.rooms) {
    const p = corners(room)
    // Clockwise on paper means that the room is to the right of each edge.
    const turn =
      p.reduce((n, a, i) => n + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0) > 0
        ? 1
        : -1
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length],
        l = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (l < 0.02) return
      let [ux, uy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l],
        side = turn
      if (ux < -0.001 || (Math.abs(ux) < 0.001 && uy < 0)) ((ux = -ux), (uy = -uy), (side = -side))
      const off = -uy * a[0] + ux * a[1],
        [s, e] = [ux * a[0] + uy * a[1], ux * b[0] + uy * b[1]].sort((m, n) => m - n)
      const near = [...lines.values()].find(
        (x) => Math.abs(x.ux - ux) < 0.01 && Math.abs(x.uy - uy) < 0.01 && Math.abs(x.off - off) < 0.06,
      )
      const line = near ?? { ux, uy, off, parts: [] }
      if (!near) lines.set(lines.size, line)
      line.parts.push({ room, side, s, e })
    })
  }
  const open = (a, b) => (plan.open ?? []).some((o) => o.includes(a.name) && o.includes(b.name))
  const walls = []
  for (const line of lines.values()) {
    const cuts = [...new Set(line.parts.flatMap((p) => [round(p.s), round(p.e)]))].sort((a, b) => a - b)
    let last
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [s, e] = [cuts[i], cuts[i + 1]]
      if (e - s < 0.03) continue
      const at = (side) =>
        line.parts.find((p) => p.side === side && p.s < (s + e) / 2 && p.e > (s + e) / 2)?.room
      const [a, b] = [at(1), at(-1)]
      if (!a && !b) {
        last = undefined
        continue
      }
      if (last && last.a === a && last.b === b && Math.abs(last.e - s) < 0.03) last.e = e
      else walls.push((last = { ux: line.ux, uy: line.uy, off: line.off, s, e, a, b, holes: [] }))
      if (a && b && open(a, b)) last.gone = true
    }
  }
  const outer = plan.outer ?? 0.3,
    inner = plan.inner ?? 0.12
  const rooms = plan.rooms.map(corners)
  for (const w of walls) {
    w.out = !w.a || !w.b
    w.thick = w.out ? outer : inner
    // n points to room a. An outer wall stands outside of the room, an inner one in the middle.
    w.nx = -w.uy
    w.ny = w.ux
    w.mid = w.off + (w.out ? (w.a ? -outer / 2 : outer / 2) : 0)
    w.point = (t, k = 0) => [w.ux * t + w.nx * (w.mid + k), w.uy * t + w.ny * (w.mid + k)]
    for (const [end, dir] of [
      ['s', -1],
      ['e', 1],
    ]) {
      const [x, y] = w.point(w[end] + (dir * outer) / 2)
      // Corners belong to the walls that run from left to right, unless the wall goes on there.
      const on = walls.some(
        (o) =>
          o !== w &&
          !!o.a === !!w.a &&
          !(o.a && o.b) &&
          o.ux === w.ux &&
          o.uy === w.uy &&
          Math.abs(o.off - w.off) < 0.02 &&
          Math.abs(o[end === 's' ? 'e' : 's'] - w[end]) < 0.03,
      )
      const flat = Math.abs(w.ux) > 0.7 && !on
      w[end + '2'] =
        w[end] + dir * (w.out ? (!rooms.some((p) => inside(p, x, y)) && flat ? outer : 0) : inner / 2)
    }
  }
  for (const [kind, list] of [
    ['door', plan.doors ?? []],
    ['window', plan.windows ?? []],
  ])
    for (const o of list) {
      if (!Array.isArray(o.at)) {
        problems.push(`A ${kind} has no place. Write it as "at": [x, y].`)
        continue
      }
      let best
      for (const w of walls) {
        if (w.gone) continue
        const t = w.ux * o.at[0] + w.uy * o.at[1],
          far = Math.abs(w.nx * o.at[0] + w.ny * o.at[1] - w.off)
        if (t < w.s || t > w.e || far > 0.5) continue
        if (!best || far < best.far) best = { w, t, far }
      }
      const name = `${kind === 'door' ? 'The door' : 'The window'} at [${o.at}]`
      if (!best) {
        problems.push(`${name} is on no wall.`)
        continue
      }
      const { w, t } = best,
        wide = o.width ?? (kind === 'door' ? (o.kind === 'glass' ? 2 : 0.9) : 1.4)
      if (kind === 'window' && !w.out) problems.push(`${name} is in a wall between two rooms.`)
      if (wide > w.e - w.s - 0.1)
        problems.push(`${name} is ${wide} m wide, but its wall has only ${(w.e - w.s).toFixed(1)} m.`)
      const half = Math.min(wide, w.e - w.s - 0.1) / 2,
        c = clamp(t, w.s + half + 0.05, w.e - half - 0.05)
      const low = kind === 'door' ? 0 : (o.sill ?? 0.9),
        top =
          kind === 'door' ? (o.height ?? (o.kind === 'glass' ? 2.25 : 2.05)) : low + (o.height ?? 1.3)
      const h = {
        kind,
        type: o.kind ?? (kind === 'door' && w.out ? 'front' : kind),
        s: c - half,
        e: c + half,
        c,
        low,
        top,
        w,
        turn: o.turn,
      }
      if (w.holes.some((x) => h.s < x.e && h.e > x.s)) problems.push(`${name} overlaps another opening.`)
      w.holes.push(h)
    }
  walls.forEach((w) => w.holes.sort((a, b) => a.s - b.s))
  return walls
}

/** Collects flat faces for each material and makes one shape of each. */
class Faces {
  kinds = new Map()
  /** Four corners with the clock when seen from outside. */
  add(material, a, b, c, d) {
    if (!this.kinds.has(material)) this.kinds.set(material, [])
    this.kinds.get(material).push(...a, ...c, ...b, ...a, ...d, ...c)
  }
  build() {
    return [...this.kinds].map(([material, points]) => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
      g.computeVertexNormals()
      return mesh(g, material)
    })
  }
}

/** Walls up to `high`. With `cut` they end there and show a dark top, as in a model. */
function buildWalls(walls, plan, colors, { high, cut }) {
  const f = new Faces(),
    trim = colors.trim,
    cap = cut ? colors.cap : colors.outside
  for (const w of walls) {
    if (w.gone) continue
    const t = w.thick / 2
    const sideA = w.a ? colors.room(w.a) : colors.outside,
      sideB = w.b ? colors.room(w.b) : colors.outside
    const P = (s, k, y) => {
      const [x, z] = w.point(s, k)
      return [x, y, z]
    }
    // All pieces are cut at the same heights. Otherwise light shines through where they meet.
    const cuts = [...new Set(w.holes.flatMap((h) => [h.low, h.top]))].sort((a, b) => a - b)
    // The end of a piece is seen in the opening beside it, or where the whole wall ends. A hidden
    // end would show as a thin line along the edge.
    const block = (s, e, low, top, before, behind) => {
      if (e - s < 0.005 || top - low < 0.005) return
      const levels = [low, ...cuts.filter((y) => y > low && y < top), top]
      for (let i = 1; i < levels.length; i++) {
        const [y, z] = [levels[i - 1], levels[i]]
        f.add(sideA, P(e, t, y), P(s, t, y), P(s, t, z), P(e, t, z))
        f.add(sideB, P(s, -t, y), P(e, -t, y), P(e, -t, z), P(s, -t, z))
      }
      f.add(top >= high - 0.01 ? cap : trim, P(s, -t, top), P(e, -t, top), P(e, t, top), P(s, t, top))
      if (low > 0.01) f.add(trim, P(s, t, low), P(e, t, low), P(e, -t, low), P(s, -t, low))
      if (before) {
        const [m, y, z] = before
        f.add(m, P(s, t, y), P(s, -t, y), P(s, -t, z), P(s, t, z))
      }
      if (behind) {
        const [m, y, z] = behind
        f.add(m, P(e, -t, y), P(e, t, y), P(e, t, z), P(e, -t, z))
      }
    }
    // Where a thick wall ends in the corner of another room, its end has the colour of that room.
    const endOf = (s) => {
      for (const k of [t - 0.02, 0.02 - t]) {
        const r = plan.rooms.find((q) => q !== w.a && q !== w.b && inside(corners(q), ...w.point(s, k)))
        if (r) return colors.room(r)
      }
      return cut && w.out ? colors.outside : sideA
    }
    const [first, last] = [endOf(w.s2 - 0.05), endOf(w.e2 + 0.05)]
    let from = w.s2,
      before = [first, 0, high]
    for (const h of w.holes) {
      const open = h.low < high && [trim, Math.max(0, h.low), Math.min(high, h.top)]
      block(from, h.s, 0, high, before, open)
      if (h.low > 0) block(h.s, h.e, 0, Math.min(high, h.low))
      if (h.top < high) block(h.s, h.e, h.top, high)
      from = h.e
      before = open
    }
    block(from, w.e2, 0, high, before, [last, 0, high])
  }
  return group(f.build())
}

/** Frames, panes, sills, door leaves, curtains and skirting boards. */
function buildDetails(walls, plan, { cut }) {
  const parts = [],
    white = paint.plain({ color: plan.trim ?? '#fbf9f4', gloss: 0.4 }),
    frame = paint.plain({ color: plan.frame ?? '#3d3a37', gloss: 0.45 }),
    leaf = paint.wood({ color: style.wood, boards: 1, size: 2.2, dark: 0.28 }),
    glass = paint.glass({ clear: 0.9 }),
    steel = paint.metal({ color: style.metal, gloss: 0.7 })
  const bar = (w, s, e, k, low, high, deep, material, more) => {
    if (cut && low >= cut) return
    const [x, z] = w.point((s + e) / 2, k)
    parts.push(
      mesh(shape.box(Math.max(0.004, e - s), Math.min(high, cut ?? high) - low, deep, 0), material, {
        at: [x, low, z],
        turn: [0, (-Math.atan2(w.uy, w.ux) * 180) / Math.PI, 0],
        ...more,
      }),
    )
  }
  for (const w of walls) {
    if (w.gone) continue
    for (const o of w.holes) {
      const h = { ...o, top: Math.min(o.top, cut ?? 9) },
        t = w.thick
      if (h.kind === 'window' || h.type === 'glass') {
        const k = w.out ? (w.a ? -t * 0.18 : t * 0.18) : 0,
          n = Math.max(1, Math.round((h.e - h.s) / (h.type === 'glass' ? 1.05 : 0.85)))
        for (let i = 0; i <= n; i++) {
          const s = h.s + ((h.e - h.s) * i) / n
          bar(
            w,
            s - (i === n ? 0.06 : i ? 0.03 : 0),
            s + (i === 0 ? 0.06 : i < n ? 0.03 : 0),
            k,
            h.low,
            h.top,
            0.07,
            frame,
          )
        }
        bar(w, h.s, h.e, k, h.low, h.low + 0.06, 0.07, frame)
        bar(w, h.s, h.e, k, h.top - 0.06, h.top, 0.07, frame)
        bar(w, h.s, h.e, k, h.low + 0.05, h.top - 0.05, 0.008, glass, { shadow: false })
        if (h.kind === 'window')
          bar(
            w,
            h.s - 0.04,
            h.e + 0.04,
            w.a ? t / 2 + 0.03 - t * 0.2 : -t / 2 - 0.03 + t * 0.2,
            h.low - 0.03,
            h.low,
            t * 0.4 + 0.1,
            white,
          )
      } else {
        for (const k of [-1, 1]) {
          bar(w, h.s - 0.07, h.s, k * (t / 2 + 0.006), 0, h.top + 0.07, 0.014, white)
          bar(w, h.e, h.e + 0.07, k * (t / 2 + 0.006), 0, h.top + 0.07, 0.014, white)
          bar(w, h.s, h.e, k * (t / 2 + 0.006), h.top, h.top + 0.07, 0.014, white)
        }
        if (h.type === 'open') continue
        const wide = h.e - h.s,
          high = Math.min(cut ?? 9, h.top) - 0.01,
          front = h.type === 'front'
        // The leaf opens into the room where it rests closest to a side wall.
        const into = h.into ?? (w.out ? (w.a ? 1 : -1) : 1),
          at = h.hinge === 'e' ? h.e : h.s,
          dir = h.hinge === 'e' ? -1 : 1
        const [x, z] = w.point(at, (into * (t - 0.05)) / 2)
        const body = group([
          mesh(
            shape.box(wide - 0.01, high, 0.042, 0.003),
            front ? paint.plain({ color: plan.door ?? '#3f5a50', gloss: 0.4 }) : leaf,
            { at: [wide / 2, 0.006, 0], grain: 'up' },
          ),
          ...(high > 1.1
            ? [-1, 1].map((s) =>
                mesh(
                  shape.tube(
                    [
                      [wide - 0.07, 1, s * 0.022],
                      [wide - 0.07, 1, s * 0.06],
                      [wide - 0.18, 1, s * 0.06],
                    ],
                    0.009,
                  ),
                  steel,
                ),
              )
            : []),
        ])
        const angle = Math.atan2(w.uy * dir, w.ux * dir),
          swing = front ? 0 : 1.46 * into * dir
        body.position.set(x, 0, z)
        body.rotation.y = -(angle + swing)
        parts.push(body)
      }
    }
    // Skirting boards make a room look finished. They stop at doors.
    const stops = w.holes.filter((h) => h.low < 0.1)
    for (const [k, room] of [
      [1, w.a],
      [-1, w.b],
    ]) {
      if (!room) continue
      let from = w.s
      for (const h of [...stops, { s: w.e }]) {
        const to = h.kind ? h.s - 0.07 : h.s
        if (to - from > 0.03)
          bar(w, from, to, k * (w.thick / 2 + 0.007), 0, 0.08, 0.014, white, { shadow: false })
        from = h.e + 0.07
      }
    }
  }
  return parts
}
function curtain(width, high, color) {
  const g = new THREE.PlaneGeometry(width, high, Math.ceil(width * 60), 1).translate(0, high / 2, 0),
    p = g.attributes.position
  for (let i = 0; i < p.count; i++)
    p.setZ(i, Math.sin((p.getX(i) / 0.11) * Math.PI) * 0.032 + Math.sin(p.getX(i) * 13) * 0.012)
  g.computeVertexNormals()
  const m = paint.fabric({ color, size: 0.3, threads: 90 })
  m.side = THREE.DoubleSide
  return mesh(g, m)
}

// ---------------------------------------------------------------- furniture that finds its place

/** Free floor of one room. Places are tried in small steps, and the one with most points wins. */
class Room {
  constructor(room, walls, plan) {
    this.room = room
    const p = corners(room)
    const [x, y] = [p.map((q) => q[0]), p.map((q) => q[1])]
    this.box = { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) }
    this.points = p
    this.taken = []
    this.items = []
    this.sides = []
    for (const w of walls) {
      const side = w.a === room ? 1 : w.b === room ? -1 : 0
      if (!side) continue
      // From the wall into the room, and the depth at which its surface is.
      const s = {
        w,
        side,
        nx: w.nx * side,
        ny: w.ny * side,
        k: (w.thick / 2) * side,
        s: w.s,
        e: w.e,
        holes: w.holes,
        gone: w.gone,
        length: w.e - w.s,
      }
      this.sides.push(s)
      for (const h of w.holes) {
        const deep = h.kind === 'door' ? clamp((h.e - h.s) * 0.95, 0.75, 0.95) : 0
        if (deep) this.taken.push(this.rect(s, h.c, h.e - h.s + 0.1, deep, 'door'))
      }
      if (w.gone) this.taken.push(this.rect(s, (w.s + w.e) / 2, (w.e - w.s) * 0.7, 0.7, 'door'))
    }
    this.inner = plan.inner ?? 0.12
  }
  /** Floor space of something at a wall: its middle, half sizes and direction. */
  rect(s, t, wide, deep, why, gap = 0) {
    const [x, y] = s.w.point(t, s.k),
      m = deep / 2 + gap
    return {
      x: x + s.nx * m,
      y: y + s.ny * m,
      hw: wide / 2,
      hd: deep / 2,
      ux: s.w.ux,
      uy: s.w.uy,
      nx: s.nx,
      ny: s.ny,
      turn: Math.atan2(s.nx, s.ny),
      t,
      s,
      why,
      wide,
    }
  }
  ends(r) {
    return [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([a, b]) => [r.x + r.ux * r.hw * a + r.nx * r.hd * b, r.y + r.uy * r.hw * a + r.ny * r.hd * b])
  }
  free(r, gap = 0.02, over = []) {
    const list = this.ends(r)
    if (!list.every(([x, y]) => inside(this.points, x, y))) return false
    const wall = this.inner / 2 - 0.001
    for (const s of this.sides)
      if (!s.gone)
        for (const [x, y] of list)
          if (x * s.nx + y * s.ny - s.w.off * s.side < (s.w.out ? -0.001 : wall)) return false
    return this.taken.every((o) => {
      if (over.includes(o.why)) return true
      // Two rectangles are apart when one of their four directions separates them.
      const axes = [
        [r.ux, r.uy],
        [r.nx, r.ny],
        [o.ux, o.uy],
        [o.nx, o.ny],
      ]
      return axes.some(([ax, ay]) => {
        const reach = (q) =>
          Math.abs((q.ux * ax + q.uy * ay) * q.hw) + Math.abs((q.nx * ax + q.ny * ay) * q.hd)
        return Math.abs((r.x - o.x) * ax + (r.y - o.y) * ay) >= reach(r) + reach(o) + gap - 0.001
      })
    })
  }
  /** Best place at a wall. `score(place)` decides; windows are only covered by low things. */
  wall(wide, deep, { tall = false, score = () => 0, gap = 0, side } = {}) {
    let best
    for (const s of this.sides) {
      if (s.gone || (side && s !== side)) continue
      for (let t = s.s + wide / 2; t <= s.e - wide / 2 + 0.001; t += 0.05) {
        const r = this.rect(s, t, wide, deep, '', gap)
        const windows = s.holes.filter(
          (h) => h.kind === 'window' && h.s < t + wide / 2 && h.e > t - wide / 2,
        ).length
        r.windows = windows
        if ((tall && windows) || !this.free(r)) continue
        r.middle = 1 - Math.abs(t - (s.s + s.e) / 2) / (s.length / 2)
        r.corner = Math.min(t - wide / 2 - s.s, s.e - t - wide / 2)
        r.long = s.length
        r.points = score(r)
        if (r.points > -50 && (!best || r.points > best.points)) best = r
      }
    }
    return best
  }
  /** True when one can still walk from door to door with this in the room. */
  passes(r) {
    const { x0, x1, y0, y1 } = this.box,
      [nx, ny] = [Math.ceil((x1 - x0) / 0.1), Math.ceil((y1 - y0) / 0.1)],
      seen = new Uint8Array(nx * ny),
      things = [...this.taken.filter((o) => o.why !== 'door'), r]
    const clear = (x, y) =>
      [
        [0.31, 0],
        [-0.31, 0],
        [0, 0.31],
        [0, -0.31],
      ].every(([a, b]) => inside(this.points, x + a, y + b)) &&
      things.every(
        (o) =>
          Math.abs((x - o.x) * o.ux + (y - o.y) * o.uy) > o.hw + 0.24 ||
          Math.abs((x - o.x) * o.nx + (y - o.y) * o.ny) > o.hd + 0.24,
      )
    const goals = this.sides.flatMap((s) => {
      const at = s.gone
        ? [(s.s + s.e) / 2]
        : s.holes.filter((h) => h.kind === 'door' && h.type !== 'glass').map((h) => h.c)
      return at
        .map((t) => s.w.point(t, s.k + 0.36 * s.side))
        .map(([x, y]) => [Math.floor((x - x0) / 0.1), Math.floor((y - y0) / 0.1)])
    })
    if (!goals.length) return true
    const list = [goals[0]]
    let count = 0
    while (list.length) {
      const [i, k] = list.pop()
      if (
        i < 0 ||
        k < 0 ||
        i >= nx ||
        k >= ny ||
        seen[k * nx + i] ||
        !clear(x0 + (i + 0.5) * 0.1, y0 + (k + 0.5) * 0.1)
      )
        continue
      seen[k * nx + i] = 1
      count++
      list.push([i + 1, k], [i - 1, k], [i, k + 1], [i, k - 1])
    }
    return (
      count > 8 &&
      goals.every(([i, k]) => [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => seen[(k + b) * nx + i + a])))
    )
  }
  put(thing, r, why = thing.kind) {
    if (!r || (!thing.flat && !thing.hangs && !this.passes(r))) return
    this.items.push({ thing, r, x: r.x - r.nx * r.hd, y: r.y - r.ny * r.hd, turn: r.turn })
    if (!thing.flat && !thing.hangs) this.taken.push({ ...r, why })
    return r
  }
  /** Tries sizes from large to small until one fits. */
  fit(sizes, make, options) {
    for (const size of sizes) {
      const thing = make(size),
        r = this.wall(thing.w + (options.wide ?? 0), thing.d, { tall: thing.tall, ...options })
      if (r && this.put(thing, { ...r, hw: thing.w / 2 })) return { thing, r }
    }
  }
  /** How much of the wall opposite can be seen from here: the room to look into. */
  view(r) {
    for (let d = 0.5; d < 12; d += 0.1)
      if (!inside(this.points, r.x + r.nx * d, r.y + r.ny * d)) return d
    return 12
  }
}
const f = furniture
function furnish(r, use, plan, seed) {
  const { box } = r,
    size = areaOf(r.points),
    doors = r.sides.flatMap((s) => s.holes.filter((h) => h.kind === 'door').map((h) => s.w.point(h.c)))
  const farFromDoors = (p) => Math.min(3, ...doors.map(([x, y]) => Math.hypot(p.x - x, p.y - y)))
  const plant = () =>
    r.fit([0.95, 0.7], (size) => f.plant({ size }), {
      score: (p) =>
        -p.corner * 6 + farFromDoors(p) + (p.s.holes.some((h) => h.kind === 'window') ? 0.8 : 0),
    })
  const over = (p, w, h, y, more = {}) =>
    p &&
    r.items.push({
      thing: f.picture({ w, h, seed: ++seed, ...more }),
      x: p.x - p.nx * p.hd,
      y: p.y - p.ny * p.hd,
      turn: p.turn,
      high: y,
    })
  /** In front of something that stands at a wall. */
  const before = (p, wide, deep, gap) => ({
    ...p,
    hw: wide / 2,
    hd: deep / 2,
    x: p.x + p.nx * (p.hd + gap + deep / 2),
    y: p.y + p.ny * (p.hd + gap + deep / 2),
  })
  if (use === 'living') {
    // Sofa and television belong together: the first pair that fits face to face wins.
    let sofa
    const pairs = [2.1, 1.8, 1.5].flatMap((w) => {
      const all = []
      r.wall(w, 0.42, {
        score: (p) => (
          all.push({
            ...p,
            w,
            points: p.middle * 2 - p.windows * 6 + Math.min(4.2, r.view(p)) + farFromDoors(p) * 0.3 + w,
          }),
          0
        ),
      })
      return all.filter((_, i) => i % 3 === 0)
    })
    for (const tv of pairs.sort((a, b) => b.points - a.points)) {
      const way = r.view(tv)
      if (way < 2.4) continue
      for (const w of [2.5, 2.2, 1.7]) {
        const far = Math.min(way - 0.06, 3.9) - 0.475 - tv.hd
        const at = {
          ...tv,
          nx: -tv.nx,
          ny: -tv.ny,
          turn: tv.turn + Math.PI,
          hw: w / 2,
          hd: 0.475,
          x: tv.x + tv.nx * far,
          y: tv.y + tv.ny * far,
        }
        if (!r.free(at)) continue
        r.put(f.tv({ w: tv.w }), tv)
        sofa = r.put(f.sofa({ w }), at)
        break
      }
      if (sofa) break
    }
    sofa ??= r.fit([2.4, 2, 1.7], (w) => f.sofa({ w }), { score: (p) => p.middle * 2 + p.long * 0.2 })?.r
    if (sofa) {
      const rug = before(sofa, Math.min(2.8, sofa.hw * 2 + 0.3), 1.8, -0.35)
      r.put(f.rug({ w: rug.hw * 2, d: 1.8 }), rug)
      const table = before(sofa, 1.1, 0.6, 0.42)
      if (r.free(table)) r.put(f.table(), table)
      const lampAt = {
        ...sofa,
        hw: 0.21,
        hd: 0.21,
        x: sofa.x + sofa.ux * (sofa.hw + 0.3) - sofa.nx * (sofa.hd - 0.25),
        y: sofa.y + sofa.uy * (sofa.hw + 0.3) - sofa.ny * (sofa.hd - 0.25),
      }
      if (!r.free(lampAt))
        Object.assign(lampAt, {
          x: sofa.x - sofa.ux * (sofa.hw + 0.3) - sofa.nx * (sofa.hd - 0.25),
          y: sofa.y - sofa.uy * (sofa.hw + 0.3) - sofa.ny * (sofa.hd - 0.25),
        })
      if (r.free(lampAt)) r.put(f.floorlamp(), lampAt)
      for (const k of [1, -1]) {
        const c = Math.SQRT1_2,
          [nx, ny] = [-sofa.ux * k * c - sofa.nx * c * 0.4, -sofa.uy * k * c - sofa.ny * c * 0.4],
          l = Math.hypot(nx, ny)
        const at = {
          ...sofa,
          hw: 0.4,
          hd: 0.41,
          nx: nx / l,
          ny: ny / l,
          ux: -ny / l,
          uy: nx / l,
          turn: Math.atan2(nx, ny),
        }
        Object.assign(at, {
          x: table.x + sofa.ux * k * 1.25 + sofa.nx * 0.35,
          y: table.y + sofa.uy * k * 1.25 + sofa.ny * 0.35,
        })
        if (r.free(at)) {
          r.put(f.armchair(), at)
          break
        }
      }
      const wall = r.sides.find(
        (s) => !s.gone && Math.abs(s.nx - sofa.nx) < 0.1 && Math.abs(s.ny - sofa.ny) < 0.1,
      )
      const at =
        wall &&
        r.rect(
          wall,
          sofa.ux * sofa.x + sofa.uy * sofa.y > 1e9 ? 0 : wall.w.ux * sofa.x + wall.w.uy * sofa.y,
          1.9,
          0.02,
          '',
        )
      if (
        at &&
        at.t > wall.s + 1 &&
        at.t < wall.e - 1 &&
        !wall.holes.some((h) => h.s < at.t + 0.9 && h.e > at.t - 0.9)
      )
        for (const k of [-0.62, 0, 0.62])
          over({ ...at, x: at.x + at.ux * k, y: at.y + at.uy * k }, 0.5, 0.7, 1.35)
    }
    r.fit([0.9], () => f.shelf({ seed }), { score: (p) => -p.corner * 4 + farFromDoors(p) * 0.5 })
    if (size > 24 && !plan.rooms.some((x) => useOf(x) === 'dining')) dine(r, size, over)
    plant()
    if (size > 16) plant()
  } else if (use === 'kitchen') {
    const line = r.sides.filter((s) => !s.gone).sort((a, b) => b.length - a.length)
    let done
    for (let n = 7; n >= 3 && !done; n--)
      for (const side of line) {
        const w = n * 0.6,
          p = r.wall(w, 0.64, {
            side,
            score: (p) => -p.corner * 3 + (side.holes.some((h) => h.kind === 'window') ? 0.6 : 0),
          })
        if (!p) continue
        const near = (i) =>
          side.holes
            .filter((h) => h.kind === 'window')
            .some((h) => {
              const k = p.s.side < 0 ? 1 : -1,
                c = p.t + k * (i - (n - 1) / 2) * 0.6
              return h.s < c + 0.3 && h.e > c - 0.3
            })
        const all = [...Array(n).keys()],
          clear = all.filter((i) => !near(i))
        // The tall cupboards go to the end without a window.
        const tall = n > 4 && !near(0) && !near(1) ? 2 : n > 3 && !near(0) ? 1 : 0
        const under = all.filter((i) => near(i) && i >= tall),
          sink = under.length ? under[Math.floor(under.length / 2)] : tall + Math.floor((n - tall) / 3)
        const hob = [n - 1, n - 2, tall].find((i) => i !== sink && Math.abs(i - sink) > 0) ?? n - 1
        done = r.put(f.kitchen({ parts: n, sink, hob, tall, upper: clear.filter((i) => i >= tall) }), p)
        break
      }
    dine(r, size, over)
    plant()
  } else if (use === 'dining') {
    dine(r, size, over)
    r.fit([1.6, 1.2], (w) => f.tv({ w }), { score: (p) => p.middle })
    plant()
  } else if (use === 'bedroom' || use === 'child') {
    const small = use === 'child'
    const bed =
      r.fit(small ? [0.95] : [1.8, 1.6, 1.4], (w) => f.bed({ w }), {
        wide: small ? 0 : 0.96,
        score: (p) =>
          (small ? -p.corner * 2 : p.middle * 3) -
          p.windows * 4 +
          farFromDoors(p) +
          Math.min(3, r.view(p)) * 0.8,
      }) ?? r.fit([1.4, 0.95], (w) => f.bed({ w }), { score: (p) => p.middle - p.windows })
    if (bed) {
      const p = bed.r
      for (const k of [-1, 1]) {
        const at = {
          ...p,
          hw: 0.225,
          hd: 0.2,
          x: p.x + p.ux * k * (bed.thing.w / 2 + 0.25) - p.nx * (p.hd - 0.2),
          y: p.y + p.uy * k * (bed.thing.w / 2 + 0.25) - p.ny * (p.hd - 0.2),
        }
        if (r.free(at, 0)) r.put(f.nightstand(), at)
      }
      const rug = {
        ...p,
        hw: bed.thing.w / 2 + 0.45,
        hd: 0.8,
        x: p.x + p.nx * 0.55,
        y: p.y + p.ny * 0.55,
      }
      if (r.free({ ...rug, hd: 0.7 }, 0, ['bed', 'nightstand', 'door']))
        r.put(f.rug({ w: rug.hw * 2, d: 1.6, color: small ? '#cfdcd8' : undefined }), rug)
      if (!p.windows) over(p, small ? 0.5 : 1.0, small ? 0.6 : 0.65, 1.3)
    }
    r.fit([2, 1.5, 1], (w) => f.wardrobe({ w }), {
      score: (p) => -p.corner * 3 + p.long * 0.3 + farFromDoors(p) * 0.2,
    })
    if (small || size > 15)
      r.fit([1.3, 1.1], (w) => f.desk({ w }), { score: (p) => p.windows * 2 + farFromDoors(p) * 0.3 })
    if (small) r.fit([0.8], (w) => f.shelf({ w, h: 1.3, seed }), { score: (p) => -p.corner })
    plant()
  } else if (use === 'bath') {
    const tub = r.fit(size > 5.4 ? [1.7, 1.5] : [], (w) => f.tub({ w }), {
      score: (p) => -p.corner * 3 + farFromDoors(p) + p.windows,
    })
    r.fit(size > 5.4 && size < 7.5 ? [] : [1, 0.9, 0.8], (w) => f.shower({ w, d: 0.9 }), {
      score: (p) => -p.corner * 5 + farFromDoors(p),
    })
    r.fit([1.2, 0.9, 0.7, 0.55], (w) => f.basin({ w }), { score: (p) => p.middle - p.windows * 9 })
    r.fit([1], () => f.toilet(), { score: (p) => -p.corner * 0.6 - farFromDoors(p) * 0.1 })
    if (size > 6) r.fit([1], () => f.washer(), { score: (p) => -p.corner * 3 })
    if (tub) {
      const mat = before(tub.r, 0.85, 0.5, 0.06)
      if (r.free(mat, 0)) r.put(f.rug({ w: 0.85, d: 0.5 }), mat)
    }
  } else if (use === 'office') {
    r.fit([1.6, 1.3, 1.1], (w) => f.desk({ w }), { score: (p) => p.windows * 2 + p.middle })
    r.fit([1.2, 0.9], (w) => f.shelf({ w, seed }), { score: (p) => p.middle + p.long * 0.2 })
    r.fit([1], () => f.armchair(), { score: (p) => -p.corner * 2 })
    plant()
  } else if (use === 'laundry') {
    r.fit([1], () => f.washer(), { score: (p) => -p.corner * 3 })
    r.fit([1.2, 0.9], (w) => f.wardrobe({ w }), { score: (p) => -p.corner })
  } else if (use === 'hall') {
    r.fit([1.2, 0.9, 0.7], (w) => f.bench({ w }), {
      tall: true,
      score: (p) => p.middle - farFromDoors(p) * 0.2,
    })
    const [w, d] = [box.x1 - box.x0, box.y1 - box.y0]
    if (Math.min(w, d) > 1.05) {
      const long = Math.min(Math.max(w, d) - 0.8, 2.6),
        wide = Math.min(0.8, Math.min(w, d) - 0.45),
        [ux, uy] = w > d ? [1, 0] : [0, 1]
      const at = {
        x: (box.x0 + box.x1) / 2,
        y: (box.y0 + box.y1) / 2,
        hw: long / 2,
        hd: wide / 2,
        ux,
        uy,
        nx: -uy,
        ny: ux,
        turn: Math.atan2(-uy, ux),
      }
      if (long > 1 && inside(r.points, at.x, at.y))
        r.put(f.rug({ w: long, d: wide, color: '#b9a88e' }), at)
    }
    plant()
  } else plant()
}
/** A table with chairs on the free floor, as large as fits. */
function dine(r, size, over) {
  for (const [w, chairs] of [
    [1.9, 6],
    [1.6, 4],
    [1.2, 4],
    [0.8, 2],
  ]) {
    const thing = f.dining({ w, chairs })
    let best
    for (const [ux, uy] of [
      [1, 0],
      [0, 1],
    ])
      for (let x = r.box.x0 + 0.6; x < r.box.x1 - 0.5; x += 0.15)
        for (let y = r.box.y0 + 0.6; y < r.box.y1 - 0.5; y += 0.15) {
          const at = {
            x,
            y,
            ux,
            uy,
            nx: -uy,
            ny: ux,
            hw: thing.w / 2,
            hd: thing.d / 2,
            turn: Math.atan2(-uy, ux),
          }
          if (!r.free(at, 0.28)) continue
          let near = 9
          for (const s of r.sides)
            for (const h of s.holes)
              if (h.kind === 'window' || h.type === 'glass')
                near = Math.min(near, Math.hypot(s.w.point(h.c)[0] - x, s.w.point(h.c)[1] - y))
          const middle = Math.hypot(x - (r.box.x0 + r.box.x1) / 2, y - (r.box.y0 + r.box.y1) / 2)
          const points = -near * 0.8 - middle * 0.5
          if (!best || points > best.points) best = { ...at, points }
        }
    if (!best) continue
    r.put(thing, best, 'dining')
    for (const k of w > 1.5 ? [-0.38, 0.38] : [0])
      r.items.push({
        thing: f.pendant(),
        x: best.x + best.ux * k,
        y: best.y + best.uy * k,
        turn: 0,
        high: 'ceiling',
      })
    return
  }
}

// ---------------------------------------------------------------- the house

/**
 * Builds the house and adds it to the stage.
 * @param options.furnish  false for empty rooms
 * @param options.names    false without room names in the view from above
 * @param options.walls    colours of walls by room name or use, for example { Bath: '#dfe7e4' }
 * @param options.style    colours of the furniture, see `style` in furniture.js
 * @param options.floors   floors by room name or use: oak, walnut, tiles, stone, carpet, concrete
 */
export function house(stage, plan, options = {}) {
  const { scene, camera, canvas } = stage
  Object.assign(style, options.style)
  const problems = []
  const say = (text) => problems.push('Plan: ' + text)
  if (!Array.isArray(plan.rooms) || !plan.rooms.length)
    throw Error('plan.json needs "rooms": [{ "name", "x", "y", "w", "d" }]')
  for (const r of plan.rooms)
    if (!r.points && ![r.x, r.y, r.w, r.d].every(Number.isFinite))
      throw Error(`The room "${r.name}" needs x, y, w and d in metres, or points.`)
  for (const [a, b] of plan.open ?? [])
    for (const n of [a, b])
      if (!plan.rooms.some((r) => r.name === n))
        say(`"open" names the room "${n}", which does not exist.`)
  const high = plan.height ?? 2.6,
    cut = plan.cut ?? 2.05
  // The middle of the house becomes the middle of the world.
  const all = plan.rooms.flatMap(corners),
    [x0, x1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))],
    [y0, y1] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))]
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2]
  plan = structuredClone(plan)
  const move = (p) => [p[0] - cx, p[1] - cy]
  for (const r of plan.rooms) r.points = corners(r).map(move)
  for (const o of [...(plan.doors ?? []), ...(plan.windows ?? []), ...(plan.items ?? [])])
    if (Array.isArray(o.at)) o.at = move(o.at)
  if (plan.start) plan.start = move(plan.start)
  plan.rooms.forEach((a, i) => {
    for (const b of plan.rooms.slice(i + 1)) {
      const [m, n] = [a.points, b.points].map((p) => ({
        x0: Math.min(...p.map((q) => q[0])),
        x1: Math.max(...p.map((q) => q[0])),
        y0: Math.min(...p.map((q) => q[1])),
        y1: Math.max(...p.map((q) => q[1])),
      }))
      let shared = 0
      for (let x = Math.max(m.x0, n.x0) + 0.05; x < Math.min(m.x1, n.x1); x += 0.1)
        for (let y = Math.max(m.y0, n.y0) + 0.05; y < Math.min(m.y1, n.y1); y += 0.1)
          if (inside(a.points, x, y) && inside(b.points, x, y)) shared += 0.01
      if (shared > 0.05) say(`"${a.name}" and "${b.name}" overlap by ${shared.toFixed(1)} m².`)
    }
  })
  const walls = findWalls(plan, { push: say })
  /** Walls keep the sun out with both of their sides. */
  const thick = (m) => ((m.shadowSide = THREE.DoubleSide), m)

  const tones = {
    living: '#f1ece3',
    kitchen: '#eef0ea',
    bedroom: '#e6e2d8',
    child: '#dbe5e4',
    bath: '#bfd0cb',
    hall: '#efe9df',
    office: '#dfe4dd',
    ...options.walls,
  }
  const colors = {
    outside: thick(paint.plaster({ color: plan.outside ?? '#f4f0e8', size: 2.4 })),
    cap: paint.plain({ color: '#4b4540', gloss: 0.1 }),
    trim: paint.plain({ color: plan.trim ?? '#fbf9f4', gloss: 0.4 }),
    room: (r) => thick(paint.plaster({ color: tones[r.name] ?? tones[useOf(r)] ?? '#f1ece3' })),
  }
  const floors = {
    oak: () => paint.wood({ color: '#c49a6c', boards: 9, size: 1.7, dark: 0.3, gloss: 0.4 }),
    walnut: () => paint.wood({ color: '#7d5538', boards: 9, size: 1.7, dark: 0.35, gloss: 0.4 }),
    tiles: () =>
      paint.tiles({
        color: '#dcd8cf',
        joint: '#c2bcb0',
        across: 2,
        down: 2,
        size: 1.2,
        gloss: 0.6,
        uneven: 0.05,
      }),
    stone: () =>
      paint.tiles({
        color: '#a9a69e',
        joint: '#8f8b83',
        across: 2,
        down: 3,
        size: 1.8,
        gloss: 0.45,
        uneven: 0.12,
      }),
    carpet: () => paint.fabric({ color: '#cfc7ba', threads: 90, size: 0.5 }),
    concrete: () => paint.concrete({ color: '#b9b6b0' }),
  }
  const floorOf = (r) => {
    const name =
      r.floor ??
      options.floors?.[r.name] ??
      options.floors?.[useOf(r)] ??
      (['bath', 'kitchen', 'laundry'].includes(useOf(r)) ? 'tiles' : 'oak')
    if (!floors[name]) say(`There is no floor "${name}". Use one of: ${Object.keys(floors).join(', ')}.`)
    return (floors[name] ?? floors.oak)()
  }
  const flat = (points, y, material, up = true) => {
    const g = new THREE.ShapeGeometry(
      new THREE.Shape(points.map((p) => new THREE.Vector2(p[0], p[1]))),
    ).rotateX(Math.PI / 2)
    const n = g.attributes.normal,
      i = g.index.array
    // The shape was drawn on paper, so its front looks down. Turn it round where it is a floor.
    const downwards = n.getY(0) < 0
    if (downwards === up) {
      for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]]
      for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, up ? 1 : -1, 0)
    }
    return mesh(g, material, { at: [0, y, 0] })
  }
  /** One outline that covers the walls, too. */
  const plate = (list, grow, y, thick, material) => {
    const parts = list.flatMap((w) => {
      const [a, b] = [w.point(w.s2), w.point(w.e2)]
      return mesh(
        new THREE.BoxGeometry(
          Math.hypot(b[0] - a[0], b[1] - a[1]) + (w.out ? grow * 2 : 0),
          thick,
          w.thick + (w.out ? grow * 2 : 0),
        ),
        material,
        {
          at: [(a[0] + b[0]) / 2, y - thick / 2, (a[1] + b[1]) / 2],
          turn: [0, (-Math.atan2(w.uy, w.ux) * 180) / Math.PI, 0],
        },
      )
    })
    return parts
  }

  const rooms = plan.rooms.map((room) => new Room(room, walls, plan))
  // Every door leaf opens to the side with a wall close by, and into the larger room.
  for (const w of walls)
    for (const h of w.holes)
      if (h.kind === 'door' && !['front', 'glass', 'open'].includes(h.type)) {
        const wide = (r) => (r && useOf(r) !== 'hall' ? areaOf(r.points) : 0)
        h.into = wide(w.a) >= wide(w.b) ? 1 : -1
        h.hinge = h.s - w.s < w.e - h.e ? 's' : 'e'
      }

  const base = group(
    [
      ...plan.rooms.map((r) => flat(r.points, 0, floorOf(r))),
      ...plate(walls, 0.12, -0.004, 0.3, paint.concrete({ color: '#b5afa5' })),
      ...plan.rooms.map((r) => flat(r.points, -0.3, colors.cap, false)),
    ],
    { name: 'floors' },
  )
  const things = [],
    solid = []
  const add = (item, open = false) => {
    const { thing, x, y, turn } = item
    const top = thing.hangs ? (item.high === 'ceiling' ? high : item.high) : 0
    const o = thing.body
    o.position.set(x, top, y)
    o.rotation.y = turn
    things.push(o)
    o.userData.pendant = thing.kind === 'pendant'
    if (!thing.flat && !thing.hangs && !open)
      solid.push({
        x: x + Math.sin(turn) * (thing.d / 2),
        z: y + Math.cos(turn) * (thing.d / 2),
        w: thing.w - 0.06,
        d: thing.d - 0.06,
        turn,
        item: thing.kind,
        tall: !!thing.tall,
      })
  }
  if (options.furnish !== false)
    rooms.forEach((r, i) => {
      const own = (plan.items ?? []).filter((o) => Array.isArray(o.at) && inside(r.points, ...o.at))
      if (own.length || r.room.furnish === false) return
      furnish(r, useOf(r.room), plan, i * 7 + 3)
      r.items.forEach((o) => add(o))
      const flats = r.items.filter((o) => !o.thing.flat && !o.thing.hangs)
      if (!flats.length && !['other', 'hall'].includes(useOf(r.room)) && areaOf(r.points) > 2)
        say(
          `Nothing fits into "${r.room.name}". Is it large enough, and are its doors in the right place?`,
        )
    })
  for (const o of plan.items ?? []) {
    if (!furniture[o.kind]) {
      say(`There is no furniture "${o.kind}". Use one of: ${Object.keys(furniture).join(', ')}.`)
      continue
    }
    add({
      thing: furniture[o.kind](o),
      x: o.at[0],
      y: o.at[1],
      turn: ((o.turn ?? 0) * Math.PI) / 180,
      high: o.high ?? (o.kind === 'pendant' ? 'ceiling' : 1.4),
    })
  }
  const hangings = []
  if (options.furnish !== false)
    for (const r of rooms) {
      const use = useOf(r.room)
      if (!['living', 'bedroom', 'child', 'dining', 'office'].includes(use)) continue
      for (const s of r.sides)
        for (const h of s.holes) {
          if (h.kind !== 'window' && h.type !== 'glass') continue
          const top = Math.min(high - 0.06, h.top + 0.16)
          for (const [t, wide] of [
            [h.s - 0.1, 0.42],
            [h.e + 0.1, 0.42],
          ]) {
            const [x, z] = s.w.point(clamp(t, s.s + 0.25, s.e - 0.25), s.k + 0.09 * s.side)
            const c = curtain(wide, top - 0.02, options.curtain ?? '#e9e0d0')
            c.position.set(x, 0.02, z)
            c.rotation.y = Math.atan2(s.nx, s.ny)
            hangings.push(c)
          }
          const [x, z] = s.w.point(h.c, s.k + 0.09 * s.side)
          hangings.push(
            mesh(
              shape
                .cylinder(0.011, h.e - h.s + 0.8, { soft: 0.002, round: 12 })
                .translate(0, -(h.e - h.s + 0.8) / 2, 0),
              colors.cap,
              { at: [x, top + 0.005, z], turn: [0, (Math.atan2(s.nx, s.ny) * 180) / Math.PI, 90] },
            ),
          )
        }
    }

  const inner = join(group(things.filter((o) => !o.userData.pendant))),
    model = group([
      buildWalls(walls, plan, colors, { high: cut, cut: true }),
      join(group(buildDetails(walls, plan, { cut }))),
    ]),
    real = group([
      buildWalls(walls, plan, colors, { high: high + 0.28 }),
      join(
        group([
          ...buildDetails(walls, plan, {}),
          ...hangings,
          ...things.filter((o) => o.userData.pendant),
        ]),
      ),
      ...plan.rooms.map((r) =>
        flat(r.points, high, paint.plain({ color: '#fdfcf9', gloss: 0.06 }), false),
      ),
      ...plan.rooms.map((r) => flat(r.points, high + 0.24, thick(paint.concrete({ color: '#a8a49b' })))),
    ])
  inner.name = 'furniture'
  stage.subject.add(join(base), inner, model)
  scene.add(real)
  real.visible = false

  // Around the house: grass and trees, which one sees through the windows.
  const reach = Math.hypot(x1 - x0, y1 - y0) / 2
  const garden = new THREE.Group()
  const lawn = mesh(
    new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2),
    paint.grass({ color: '#8fae5c', dark: '#6b8f45', size: 5 }),
    { at: [0, -0.22, 0] },
  )
  lawn.castShadow = false
  const outside = (x, z) => Math.abs(x) > (x1 - x0) / 2 + 2.2 || Math.abs(z) > (y1 - y0) / 2 + 2.2
  const down = (list) => list.map((o) => ({ ...o, y: -0.24 }))
  garden.add(
    lawn,
    forest(
      down(
        scatter(26, reach + 14, {
          from: reach * 0.7,
          gap: 3,
          seed: 5,
          free: (x, z) => outside(x * 0.72, z * 0.72),
          scale: [1, 1.7],
        }),
      ),
      { color: '#6f9a4a', fine: 2 },
    ),
    forest(
      down(
        scatter(30, reach + 6, {
          from: reach * 0.6,
          gap: 1.2,
          seed: 9,
          free: outside,
          scale: [0.7, 1.4],
        }),
      ),
      { kind: 'bush', color: '#7fa257', fine: 1, sway: 0.02 },
    ),
    rocks(
      down(
        scatter(10, reach + 6, {
          from: reach * 0.6,
          gap: 1.2,
          seed: 19,
          free: outside,
          scale: [0.4, 0.8],
        }),
      ),
    ),
    tufts(
      down(
        scatter(900, reach + 6, {
          from: reach * 0.5,
          gap: 0.2,
          seed: 7,
          free: (x, z) => outside(x * 1.2, z * 1.2),
        }),
      ),
      { color: '#94b560' },
    ),
  )
  for (const w of walls)
    for (const h of w.holes)
      if (w.out && h.kind === 'door') {
        const [x, z] = w.point(h.c, (w.a ? -1 : 1) * (w.thick / 2 + (h.type === 'glass' ? 1.4 : 0.6))),
          [wide, deep] = h.type === 'glass' ? [h.e - h.s + 1.6, 2.8] : [1.5, 1.2]
        const step = mesh(
          shape.box(wide, 0.2, deep, 0.01),
          h.type === 'glass'
            ? paint.wood({ color: '#a98b6a', boards: 12, size: 1.7, gloss: 0.15 })
            : paint.concrete({ color: '#c2bdb3' }),
          { at: [x, -0.23, z], turn: [0, (-Math.atan2(w.uy, w.ux) * 180) / Math.PI, 0] },
        )
        garden.add(step)
      }
  garden.visible = false
  garden.userData.helper = true
  scene.add(garden)

  // ------------------------------------------------------------ collisions

  for (const w of walls) {
    if (w.gone) continue
    let from = w.s2
    const block = (s, e) => {
      if (e - s < 0.01) return
      const [x, z] = w.point((s + e) / 2)
      solid.push({ x, z, w: e - s, d: w.thick, turn: -Math.atan2(w.uy, w.ux), wall: true })
    }
    for (const h of w.holes) {
      if (h.low > 0.1 || h.type === 'front' || h.type === 'glass') continue
      block(from, h.s)
      from = h.e
    }
    block(from, w.e2)
  }
  // Open door leaves are in nobody's way, but they are in the picture.
  const leaves = walls.flatMap((w) =>
    w.holes
      .filter((h) => h.hinge)
      .map((h) => {
        const wide = h.e - h.s,
          side = w.thick / 2 + wide / 2,
          [x, z] = w.point(h.hinge === 'e' ? h.e : h.s, h.into * side)
        return { x, z, w: 0.08, d: wide, turn: -Math.atan2(w.uy, w.ux), wall: true }
      }),
  )
  const big = 0.24
  const still = solid.map((o) => ({ ...o, soft: true }))
  const blocked = (x, z) => slide({ x, z }, big, still).length > 0

  // Can everybody get everywhere? Fill the floor from the first room.
  const step = 0.1,
    [nx, ny] = [Math.ceil((x1 - x0) / step), Math.ceil((y1 - y0) / step)],
    grid = new Uint8Array(nx * ny)
  const cell = (i, k) => [(i + 0.5) * step - (x1 - x0) / 2, (k + 0.5) * step - (y1 - y0) / 2]
  for (let k = 0; k < ny; k++)
    for (let i = 0; i < nx; i++) grid[k * nx + i] = blocked(...cell(i, k)) ? 1 : 0
  const middle = (r) => {
    let best,
      far = -1
    const p = r.points,
      [mx, my] = [0, 1].map((n) => p.reduce((s, q) => s + q[n], 0) / p.length)
    for (let k = 0; k < ny; k++)
      for (let i = 0; i < nx; i++) {
        const [x, y] = cell(i, k)
        if (grid[k * nx + i] === 1 || !inside(p, x, y)) continue
        const d = 9 - Math.hypot(x - mx, y - my)
        if (d > far) ((far = d), (best = [i, k]))
      }
    return best
  }
  const first = plan.start
    ? rooms.find((r) => inside(r.points, ...plan.start))
    : (rooms.find((r) => useOf(r.room) === 'hall') ?? rooms[0])
  const seed = first && middle(first)
  if (seed) {
    const list = [seed]
    while (list.length) {
      const [i, k] = list.pop()
      if (i < 0 || k < 0 || i >= nx || k >= ny || grid[k * nx + i]) continue
      grid[k * nx + i] = 2
      list.push([i + 1, k], [i - 1, k], [i, k + 1], [i, k - 1])
    }
  }
  /** The best place to stand and look in each room: far from the wall that one looks at. */
  for (const r of rooms) {
    const spots = []
    let count = 0
    for (let k = 0; k < ny; k++)
      for (let i = 0; i < nx; i++) {
        const [x, y] = cell(i, k)
        if (!inside(r.points, x, y)) continue
        count++
        if (grid[k * nx + i] === 2) spots.push([x, y])
      }
    r.reach = spots.length
    if (!spots.length) {
      const door = r.sides.some((s) => s.gone || s.holes.some((h) => h.kind === 'door'))
      say(
        door
          ? `Nobody can walk into "${r.room.name}". Something stands in the way.`
          : `"${r.room.name}" has no door.`,
      )
      continue
    }
    const [mx, my] = [(r.box.x0 + r.box.x1) / 2, (r.box.y0 + r.box.y1) / 2]
    const lit = r.sides.flatMap((s) =>
      s.holes.filter((h) => h.kind === 'window' || h.type === 'glass').map((h) => s.w.point(h.c)),
    )
    // Only what stands in or around this room can be in the way.
    const high = [...solid.filter((o) => o.wall || o.tall), ...leaves].filter((o) => {
      const m = Math.max(o.w, o.d) / 2 + 0.4
      return o.x > r.box.x0 - m && o.x < r.box.x1 + m && o.z > r.box.y0 - m && o.z < r.box.y1 + m
    })
    /** How far one sees from here before a wall or a wardrobe is in the way. */
    const sight = (x, y, a) => {
      const [dx, dy] = [Math.sin(a), Math.cos(a)]
      let far = 7
      for (const o of high) {
        const [px, py] = [x - o.x, y - o.z],
          reach = (o.w + o.d) / 2,
          along = -px * dx - py * dy
        if (Math.abs(px * dy - py * dx) > reach || along < -reach || along - reach > far) continue
        const [sin, cos] = [Math.sin(o.turn), Math.cos(o.turn)]
        const p = [px * cos - py * sin, px * sin + py * cos],
          v = [dx * cos - dy * sin, dx * sin + dy * cos],
          half = [o.w / 2, o.d / 2]
        let [from, to] = [0, far]
        for (const k of [0, 1]) {
          if (Math.abs(v[k]) < 1e-6) {
            if (Math.abs(p[k]) > half[k]) to = -1
            continue
          }
          const [m, n] = [(-half[k] - p[k]) / v[k], (half[k] - p[k]) / v[k]].sort((a, b) => a - b)
          from = Math.max(from, m)
          to = Math.min(to, n)
        }
        if (from <= to) far = Math.min(far, from)
      }
      return far
    }
    // Looking out through a door shows another room, not this one.
    const closed = !r.sides.some((s) => s.gone)
    const within = (x, y, a, far) => {
      if (!closed) return far
      for (let d = 0.3; d < far; d += 0.3)
        if (!inside(r.points, x + Math.sin(a) * d, y + Math.cos(a) * d)) return d
      return far
    }
    let best,
      top = -99
    const stride = Math.max(1, Math.floor(spots.length / 32))
    for (let i = 0; i < spots.length; i += stride) {
      const [x, y] = spots[i],
        space = Math.min(
          ...solid
            .filter((o) => !o.wall)
            .map((o) => Math.hypot(o.x - x, o.z - y) - Math.hypot(o.w, o.d) / 2),
          0.7,
        )
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2
        let see = 0
        for (let j = -3; j <= 3; j++)
          see += within(x, y, a + j * 0.26, Math.min(5, sight(x, y, a + j * 0.26))) * (j ? 1 : 1.5)
        const light = lit.length
          ? Math.max(...lit.map(([u, v]) => Math.cos(Math.atan2(u - x, v - y) - a - 0.35)))
          : 0
        const to = Math.cos(Math.atan2(mx - x, my - y) - a) * Math.min(1, Math.hypot(mx - x, my - y))
        // A bed or a sofa says more about a room than an empty wall.
        let things = 0
        for (const o of r.items) {
          if (o.thing.flat || o.thing.hangs) continue
          const [u, v] = [o.r.x - x, o.r.y - y],
            far = Math.hypot(u, v),
            off = Math.abs(Math.atan2(Math.sin(Math.atan2(u, v) - a), Math.cos(Math.atan2(u, v) - a)))
          if (
            off < 0.8 &&
            far > (closed && r.reach < 250 ? 0.8 : 1.1) &&
            sight(x, y, Math.atan2(u, v)) > far - Math.hypot(o.r.hw, o.r.hd) - 0.2
          )
            things += Math.min(1.6, o.thing.w * o.thing.d) * (1 - off * 0.6)
        }
        const points = see / 7.5 + light * 0.4 + to * 0.7 + space * 0.8 + Math.min(4, things) * 0.9
        if (points > top) ((top = points), (best = { x, y, turn: a }))
      }
    }
    r.spot = best
  }

  // ------------------------------------------------------------ the two ways to look

  const warm = {
    ...rigs.studio,
    exposure: 1,
    back: options.back ?? ['#ece5da', '#c9bdac'],
    env: 'room',
    envPower: 0.62,
    envRoom: 1,
    contrast: 0.22,
    color: 1.08,
    vignette: 0.16,
    aoRadius: 0.55,
    aoStrength: 1,
    ao: 0.95,
    sun: { color: '#fff0dc', power: 2.6, from: [-3.2, 6, 3.4], soft: 0.14 },
    fill: ['#ffffff', '#d9c7b0', 0.3],
  }
  // The sun comes from where it finds the largest windows.
  let sun = [-4, 3.4, 4.6],
    most = 0
  for (let i = 0; i < 8; i++) {
    const [x, z] = [Math.cos((i + 0.4) * 0.785), Math.sin((i + 0.4) * 0.785)]
    let light = 0
    for (const w of walls)
      if (w.out)
        for (const o of w.holes)
          if (o.kind === 'window' || o.type === 'glass')
            light += (o.e - o.s) * (o.top - o.low) * Math.max(0, (w.a ? -1 : 1) * (w.nx * x + w.ny * z))
    if (light > most) ((most = light), (sun = [x * 6, 4.6, z * 6]))
  }
  const daylight = {
    ...rigs.day,
    tone: 'neutral',
    exposure: 1,
    env: 'room',
    envPower: 0.86,
    envRoom: 1.05,
    clouds: 0.4,
    contrast: 0.18,
    color: 1.06,
    vignette: 0.14,
    aoRadius: 0.45,
    ao: 1,
    bloom: 0.25,
    bloomFrom: 1.5,
    sun: { color: '#ffecd0', power: 6, from: options.sun ?? sun, soft: 0.05 },
    fill: ['#ffffff', '#ffeeda', 0.35],
  }
  stage.effects.look.aoRadius = 0.5
  const h = {
    plan,
    walls,
    rooms: rooms.map((r) => ({
      name: r.room.name,
      use: useOf(r.room),
      area:
        areaOf(r.points) -
        r.sides.reduce((n, s) => n + (s.w.out || s.gone ? 0 : (s.length * s.w.thick) / 2), 0),
      box: r.box,
      spot: r.spot,
      taken: r.items.map((i) => i.thing.kind),
    })),
    solid,
    mode: 'above',
    problems,
  }
  h.area = h.rooms.reduce((n, r) => n + r.area, 0)
  const me = { x: 0, z: 0, yaw: 0, tilt: 0 }
  stage.phoneView = (
    h.rooms.find((r) => r.use === 'living' && r.spot) ?? h.rooms.find((r) => r.spot)
  )?.name
  const frame = new THREE.Box3(
    new THREE.Vector3(-(x1 - x0) / 2 - 0.3, -0.3, -(y1 - y0) / 2 - 0.3),
    new THREE.Vector3((x1 - x0) / 2 + 0.3, cut, (y1 - y0) / 2 + 0.3),
  )
  const ball = new THREE.Vector3(0, 1, 0)
  function dress(walk) {
    real.visible = garden.visible = walk
    model.visible = !walk
    if (stage.ground) stage.ground.visible = !walk
    stage.relight(walk ? 'day' : 'studio', walk ? daylight : warm)
    stage.light.cover(ball, reach * (walk ? 1.5 : 1.25))
    document.documentElement.dataset.house = walk ? 'walk' : 'above'
    h.mode = walk ? 'walk' : 'above'
  }
  /** Looks at the whole house from above. */
  h.above = (from, fly) => {
    // On a phone the long side of the house goes up and down.
    from ??= camera.aspect < 1 && x1 - x0 > y1 - y0 ? [-1, 1.5, 0.32] : [-0.36, 1.25, 0.95]
    dress(false)
    if (stage.controls) stage.controls.enabled = true
    camera.fov = 32
    const area = frame.clone(),
      deep = area.max.z - area.min.z
    // Straight from above, the title and the button need room of their own.
    if (from[1] > 4 * Math.hypot(from[0], from[2]))
      ((area.min.z -= deep * 0.2), (area.max.z += deep * 0.16))
    stage.frame(area, { from, fill: 0.94, fly })
    if (stage.controls) Object.assign(stage.controls, { maxPolarAngle: 1.35 })
  }
  /** Stands in a room at eye height. */
  h.enter = (name) => {
    const r = h.rooms.find((x) => x.name === name) ?? h.rooms.find((x) => x.spot)
    if (!r?.spot) return
    const was = h.mode
    dress(true)
    if (stage.controls) stage.controls.enabled = false
    camera.clearViewOffset()
    // In a small room everything stands close and low.
    const tilt = r.area < 9 && r.use !== 'hall' ? -0.3 : -0.1
    const goal = { x: r.spot.x, z: r.spot.y, yaw: r.spot.turn + Math.PI, tilt }
    if (was === 'walk' && !stage.calm && scene3dFree()) {
      const from = { ...me }
      const short = Math.atan2(Math.sin(goal.yaw - from.yaw), Math.cos(goal.yaw - from.yaw))
      stage.move(1.1, (t) =>
        Object.assign(me, {
          x: from.x + (goal.x - from.x) * t,
          z: from.z + (goal.z - from.z) * t,
          yaw: from.yaw + short * t,
          tilt: from.tilt + (goal.tilt - from.tilt) * t,
        }),
      )
    } else Object.assign(me, goal)
    eye()
  }
  const scene3dFree = () => location.hash !== '#test'
  function eye() {
    camera.fov = camera.aspect < 1 ? 78 : 66
    camera.near = 0.05
    camera.far = 160
    camera.updateProjectionMatrix()
    camera.position.set(me.x, 1.62, me.z)
    camera.rotation.set(me.tilt, me.yaw, 0, 'YXZ')
  }
  let drag
  canvas.addEventListener('pointerdown', (e) => {
    if (
      h.mode !== 'walk' ||
      drag ||
      (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.4 && e.clientY > innerHeight * 0.45)
    )
      return
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return
    me.yaw += (e.clientX - drag.x) * 0.0042
    me.tilt = clamp(me.tilt + (e.clientY - drag.y) * 0.0036, -1.1, 0.9)
    Object.assign(drag, { x: e.clientX, y: e.clientY })
  })
  for (const kind of ['pointerup', 'pointercancel'])
    canvas.addEventListener(kind, (e) => drag?.id === e.pointerId && (drag = undefined))
  let [vx, vz] = [0, 0]
  /** Call this in run(). `keys` comes from controls() in play.js. */
  h.update = (dt, keys) => {
    wind(stage.time)
    if (h.mode === 'walk') {
      const fast = keys.held('run') ? 2.6 : 1.5,
        l = Math.max(1, Math.hypot(keys.x, keys.y))
      const [sx, sy] = [(keys.x / l) * fast, (keys.y / l) * fast]
      vx = follow(vx, sx * Math.cos(me.yaw) - sy * Math.sin(me.yaw), 10, dt)
      vz = follow(vz, -sx * Math.sin(me.yaw) - sy * Math.cos(me.yaw), 10, dt)
      me.x += vx * dt
      me.z += vz * dt
      slide(me, big, solid)
      eye()
    }
  }
  h.me = me

  if (options.names !== false) {
    const box = document.createElement('div')
    box.className = 'names'
    const v = new THREE.Vector3()
    const list = h.rooms.map((r) => {
      const e = document.createElement('span')
      const b = document.createElement('b')
      b.textContent = r.name
      e.append(
        b,
        ` ${r.area.toLocaleString(document.documentElement.lang || 'en', { maximumFractionDigits: 1 })} m²`,
      )
      box.append(e)
      return [e, r]
    })
    document.body.append(box)
    stage.onDraw = () => {
      const on = h.mode === 'above'
      if (box.hidden === on) box.hidden = !on
      if (!on) return
      for (const [e, r] of list) {
        v.set((r.box.x0 + r.box.x1) / 2, 0.9, (r.box.y0 + r.box.y1) / 2).project(camera)
        e.style.transform = `translate(-50%, -50%) translate(${(((v.x + 1) / 2) * innerWidth).toFixed(1)}px, ${(((1 - v.y) / 2) * innerHeight).toFixed(1)}px)`
      }
    }
  }
  h.above()
  // The pictures of `look`: from above and one from every room.
  stage.views['From the other side'] = { before: () => h.above([0.6, 1.0, -0.8]) }
  stage.views.Plan = { before: () => h.above([0, 1, 0.02]) }
  for (const r of h.rooms) if (r.spot) stage.views[r.name] = { before: () => h.enter(r.name) }
  stage.views.Start = { before: () => h.above() }
  window.scene3d = Object.assign(window.scene3d ?? {}, { notes: problems, house: h })
  return h
}
export { furniture, style }
