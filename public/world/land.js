/**
 * The island. Seen from above it is Bit: a light meadow as the body, arms and feet in mint, a sprout, and two
 * lakes as the face. One unit is one tile, and a Bit is a little higher than one tile.
 */
Fl.land = (() => {
  const { random, clamp } = Fl.math
  const SIZE = 84,
    HALF = SIZE / 2,
    UNIT = 1.5 // how much of the icon one tile is
  const key = (x, z) => x + HALF + SIZE * (z + HALF)
  const inside = (u, v, list) => list.some(([a, b, c, d]) => u >= a && u < c && v >= b && v < d)
  // The icon in bit.svg, in rectangles.
  const body = [
      [19, 26, 77, 76],
      [12, 33, 84, 68],
    ],
    limbs = [
      [1, 45, 20, 65],
      [76, 45, 95, 65],
      [21, 70, 38, 91],
      [58, 70, 75, 91],
    ],
    sprout = [
      [42, 14, 54, 31],
      [24, 5, 40, 16],
      [31, 9, 45, 21],
      [55, 1, 72, 13],
      [48, 6, 66, 19],
    ]
  const arrow = [
    [28.2, 33.4],
    [47, 50],
    [28.2, 66.6],
    [21, 58.3],
    [31.4, 50],
    [21, 41.7],
  ]
  const within = (x, y, shape) => {
    let odd = false
    for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
      const [a, b] = shape[i],
        [c, d] = shape[j]
      if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) odd = !odd
    }
    return odd
  }
  const site = { x: 10.5, z: -6, w: 12, d: 11 }

  function make(seed = 7) {
    const r = random(seed)
    const cells = new Map()
    const wave = (a) => Math.sin(a * 1.7) * 0.5 + Math.sin(a * 0.63 + 2) * 0.5
    const roads = [
      // x from, z from, x to, z to
      [2, -14, 19, -13],
      [2, 0, 19, 1],
      [1, -14, 3, 16],
      [18, -14, 20, 14],
      [-23, 11, 21, 13],
      [-23, -13, 2, -12],
      [-22, -13, -20, 13],
      [-20, -1, 3, 1],
      [-1, -25, 1, -13],
      [-13, -26, 12, -24],
      [-28, 3, -21, 5],
      [19, 2, 29, 4],
      [-13, 12, -11, 25],
      [11, 12, 13, 25],
    ]
    for (let x = -HALF + 2; x < HALF - 2; x++)
      for (let z = -HALF + 2; z < HALF - 2; z++) {
        const u = 48 + (x + 0.5) * UNIT + wave(z + 3) * 0.8,
          v = 50 + (z + 0.5) * UNIT + wave(x) * 0.8
        const part = inside(u, v, body) ? 'body' : inside(u, v, limbs) ? 'limb' : inside(u, v, sprout) ? 'sprout' : ''
        if (!part) continue
        const iu = 48 + (x + 0.5) * UNIT,
          iv = 50 + (z + 0.5) * UNIT
        const lake = within(iu, iv, arrow) || (iu > 52 && iu < 75.4 && iv > 54 && iv < 65),
          stream = x >= 4 && x <= 5 && z >= 9
        const road = roads.some(([a, b, c, d]) => x >= a && x <= c && z >= b && z <= d)
        const on = Math.abs(x + 0.5 - site.x) <= site.w / 2 && Math.abs(z + 0.5 - site.z) <= site.d / 2
        cells.set(key(x, z), { x, z, part, wet: lake || stream, stream, road, site: on, y: 0 })
      }
    /** Whether the island reaches to this place, more exact than its tiles. */
    const solid = (x, z) => {
      const u = 48 + x * UNIT + wave(z + 2.5) * 0.8,
        v = 50 + z * UNIT + wave(x - 0.5) * 0.8
      return inside(u, v, body) || inside(u, v, limbs) || inside(u, v, sprout)
    }
    const tile = (x, z) => cells.get(key(Math.floor(x), Math.floor(z)))
    const near = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]
    /** Steps from each cell to the nearest one of a kind, over cells that may be used. */
    function flow(starts, free = () => true) {
      const far = new Int16Array(SIZE * SIZE).fill(-1),
        queue = []
      for (const c of starts) {
        far[key(c.x, c.z)] = 0
        queue.push(c)
      }
      for (let i = 0; i < queue.length; i++) {
        const c = queue[i],
          d = far[key(c.x, c.z)]
        for (const [dx, dz] of near) {
          const n = tile(c.x + dx, c.z + dz)
          if (!n || far[key(n.x, n.z)] >= 0 || !free(n, c)) continue
          far[key(n.x, n.z)] = d + 1
          queue.push(n)
        }
      }
      return far
    }
    const all = [...cells.values()]
    const coast = flow(all.filter((c) => near.some(([dx, dz]) => !tile(c.x + dx, c.z + dz))))
    const shore = flow(
      all.filter((c) => c.wet && near.some(([dx, dz]) => tile(c.x + dx, c.z + dz) && !tile(c.x + dx, c.z + dz).wet)),
      (n) => n.wet,
    )
    for (const c of all) {
      c.coast = coast[key(c.x, c.z)]
      c.shore = shore[key(c.x, c.z)]
      if (c.wet) {
        c.bridge = c.road && !(c.x > 6 && c.z > 1)
        c.y = c.bridge ? 0.1 : -0.42
        continue
      }
      // Hills in half steps, so that everybody can walk up.
      const hill = 3.4 - Math.hypot(c.x + 18.5, (c.z + 12) * 1.15) * 0.42,
        leaf = c.part === 'sprout' ? clamp((-16 - c.z) * 0.4, 0, 1.5) : 0,
        low = c.part === 'limb' ? -clamp((Math.max(Math.abs(c.x) - 23, c.z - 15) - 0) * 0.4, 0, 0.5) : 0
      c.y = Math.round(Math.max(hill, leaf, 0) * 2) / 2 + Math.round(low * 2) / 2
      if (c.site || (Math.abs(c.x - 10) < 10 && Math.abs(c.z + 6) < 9)) c.y = 0
    }
    return { cells, all, tile, solid, flow, key, near, site, r, size: SIZE }
  }
  return { make, SIZE, HALF, site }
})()
