/** The village on the island: ground, roads, water, houses, trees and lamps, always the same ones. */
Fl.village = (() => {
  const { PI, clamp, blend, random } = Fl.math
  const H = Fl.houses
  // From the dark to the light spots of each ground.
  const fade = (a, b, n = 7) => Array.from({ length: n }, (_, i) => blend(a, b, i / (n - 1)))
  const meadow = fade('#79b23c', '#a9db59'),
    mint = fade('#4da67d', '#6fc69c'),
    fresh = fade('#8fc94a', '#b4e563'),
    paving = fade('#d9b480', '#ebcd9c'),
    slabs = fade('#cdc2b7', '#ddd4c9'),
    rock = fade('#5f5669', '#7b6b72'),
    deep = fade('#443f58', '#585069'),
    lake = fade('#1d8bb1', '#2ca8c3')
  /** Soft spots, a few steps wide: a number from 0 to 1 for each place. */
  function spots(seed) {
    const r = random(seed),
      n = 64,
      grid = Float32Array.from({ length: n * n }, r),
      at = (x, z) => grid[((x % n) + n) % n + n * (((z % n) + n) % n)],
      s = (t) => t * t * (3 - 2 * t)
    const one = (x, z) => {
      const i = Math.floor(x),
        k = Math.floor(z),
        u = s(x - i),
        v = s(z - k)
      return (at(i, k) * (1 - u) + at(i + 1, k) * u) * (1 - v) + (at(i, k + 1) * (1 - u) + at(i + 1, k + 1) * u) * v
    }
    return (x, z, far) => clamp((one(x / far, z / far) * 0.7 + one((x * 2.3) / far + 9, (z * 2.3) / far + 5) * 0.3 - 0.5) * 1.7 + 0.5)
  }

  /** What stands where: a house, its size and which way its door looks. */
  const homes = [
    { x: -12.2, z: -14.6, s: 0.86, roof: 'purple' },
    { x: -14.6, z: -3.4, s: 0.8, roof: 'red', angle: -PI / 2 },
    { x: -10.3, z: 15.6, s: 0.74, roof: 'pink', angle: PI },
    { x: -15.2, z: 17.4, s: 0.86, roof: 'purple' },
    { x: -8.4, z: 21.6, s: 0.86, roof: 'blue', angle: -PI / 2 },
    { x: 15.6, z: 21, s: 0.9, roof: 'red', angle: -PI / 2 },
    { x: -26.6, z: 7.6, s: 0.92, roof: 'red', angle: PI / 2 },
    { x: 4.8, z: -29, s: 0.9, roof: 'pink' },
    { x: -10.6, z: -29.6, s: 0.78, roof: 'green' },
    { x: 26.6, z: -0.6, s: 0.8, roof: 'blue' },
  ]

  function make(land) {
    const m = Fl.boxes.model(),
      r = land.r,
      lamps = [],
      smoke = [],
      water = [],
      things = []
    const { tile, near, site } = land,
      spot = spots(23),
      height = (x, z) => tile(x, z)?.y ?? 0
    /** Remembers which boxes are one thing, so that all of it can be somewhere else at first. */
    const thing = (kind, x, z, draw, more) => {
      const from = m.list.length
      draw()
      things.push({ kind, x, z, y: height(x, z), from, to: m.list.length, ...more })
    }
    /** The color of a place out of a list: neighbors look alike. */
    const tone = (list, x, z, far = 6, loose = 0) => list[Math.round(clamp(spot(x, z, far) + (r() - 0.5) * loose) * (list.length - 1))]
    const grounds = (c) => (c.site ? slabs : c.road ? paving : c.part === 'limb' ? mint : c.part === 'sprout' ? fresh : meadow)
    const sides = [[-1, 0], [1, 0], [0, -1], [0, 1]]
    /** No edge where the ground simply goes on. */
    const seam = (c, same) => sides.reduce((sum, [dx, dz], i) => (same(tile(c.x + dx, c.z + dz)) ? sum | Fl.boxes.seams[i] : sum), 0)
    /** Rock below the ground: two layers that go on from one place to the next. */
    function cliff(x, y, z, wide, depth, more) {
      const cut = depth * (0.42 + spot(x + 30, z, 7) * 0.26)
      m.box(x, y - cut, z, wide, cut + 0.02, wide, tone(rock, x, z, 5, 0.2), 'rock', more)
      m.box(x, y - depth, z, wide, depth - cut + 0.02, wide, tone(deep, x, z, 5, 0.2), 'rock', more)
    }
    const deepAt = (x, z, coast) => 2.6 + Math.min(coast, 11) ** 1.12 * 1.05 + spot(x, z - 40, 3.2) * 2.2 + r() * 0.7
    for (const c of land.all) {
      const x = c.x + 0.5,
        z = c.z + 0.5
      const depth = deepAt(x, z, c.coast)
      if (c.wet) {
        m.box(x, -1.4, z, 1, 1, 1, tone(lake, x, z, 4), 'water', { shine: c.shore === 0 ? 0.74 : c.shore === 1 ? 0.3 : 0 })
        cliff(x, -1.4, z, 1, depth)
        water.push(c)
        continue
      }
      const stone = c.site || c.road
      m.box(x, c.y - 1.1, z, 1, 1.1, 1, tone(grounds(c), x, z, stone ? 4 : 6, stone ? 0.35 : 0.12), stone ? 'stone' : 'grass', {
        seam: seam(c, (n) => n && !n.wet && n.y === c.y && !!(n.site || n.road) === !!stone),
      })
      cliff(x, c.y - 1.1, z, 1, depth, { seam: seam(c, (n) => n) })
      if (!c.coast) {
        // Plants that hang over the edge.
        for (const [dx, dz] of near)
          if (!tile(c.x + dx, c.z + dz) && r() < 0.42) {
            const l = 0.7 + r() * 2.4
            m.box(x + dx * 0.54 + (dz ? (r() - 0.5) * 0.6 : 0), c.y - l, z + dz * 0.54 + (dx ? (r() - 0.5) * 0.6 : 0), dx ? 0.14 : 0.34, l, dz ? 0.14 : 0.34, r.pick(['#3f8f48', '#5aa84c', '#77bd4d']), 'leaves')
          }
      }
    }
    // The coast in half steps: what the island is wider than its tiles.
    const edge = new Set()
    for (const c of land.all)
      if (!c.coast)
        for (let dx = -1; dx <= 1; dx++)
          for (let dz = -1; dz <= 1; dz++) {
            const id = c.x + dx + ':' + (c.z + dz)
            if (tile(c.x + dx, c.z + dz) || edge.has(id)) continue
            edge.add(id)
            for (const a of [0.25, 0.75]) for (const b of [0.25, 0.75]) {
              const x = c.x + dx + a,
                z = c.z + dz + b
              if (!land.solid(x, z)) continue
              const by = [tile(x - 0.5, z), tile(x + 0.5, z), tile(x, z - 0.5), tile(x, z + 0.5), c].find((n) => n && !n.wet)
              if (!by) continue
              m.box(x, by.y - 1.1, z, 0.5, 1.1, 0.5, tone(grounds({ part: by.part }), x, z, 6, 0.12), 'grass')
              cliff(x, by.y - 1.1, z, 0.5, 1.4 + spot(x, z, 3) * 1.6)
            }
          }
    // Rocks that broke off and float below.
    for (let i = 0; i < 26; i++) {
      const a = r() * PI * 2,
        d = 8 + r() * 20,
        s = 0.8 + r() * 2.2
      m.box(Math.cos(a) * d, -14 - r() * 9, Math.sin(a) * d * 0.8, s, s * (0.8 + r()), s, r.pick(deep), 'rock')
    }

    // Bridges with a rail on both sides.
    const bridge = m.list.length
    for (const c of land.all) {
      if (!c.bridge) continue
      const x = c.x + 0.5,
        z = c.z + 0.5,
        along = tile(c.x - 1, c.z)?.bridge || tile(c.x + 1, c.z)?.bridge
      m.box(x, -0.12, z, 1, 0.22, 1, r.pick(['#cf9a5c', '#d9a868', '#c48f54']), 'planks')
      m.box(x, -1, z, 0.26, 0.9, 0.26, H.colors.beam)
      for (const s of [-1, 1]) {
        const side = along ? tile(c.x, c.z + s) : tile(c.x + s, c.z)
        if (side?.bridge || (side && !side.wet)) continue
        const px = along ? x : x + s * 0.44,
          pz = along ? z + s * 0.44 : z
        m.box(px, 0.1, pz, 0.16, 0.78, 0.16, H.colors.beam)
        m.box(px, 0.76, pz, along ? 1.02 : 0.16, 0.12, along ? 0.16 : 1.02, H.colors.wood)
      }
    }
    things.push({ kind: 'bridge', from: bridge, to: m.list.length })
    // The stream leaves the lake, runs below a bridge and falls over the edge.
    const ends = land.all.filter((c) => c.stream && !tile(c.x, c.z + 1))
    for (const c of ends) {
      thing('fall', c.x + 0.5, c.z + 1.1, () => {
        m.box(c.x + 0.5, -26, c.z + 1.18, 1.02, 25.6, 0.4, '#58c8de', 'fall', { air: true })
        m.box(c.x + 0.5, -0.86, c.z + 1.05, 1.02, 0.46, 0.34, '#8fe3ee', 'fall', { air: true })
      })
    }

    const taken = (x, z, w, d) => {
      for (let i = Math.floor(x - w); i <= Math.floor(x + w - 0.01); i++)
        for (let k = Math.floor(z - d); k <= Math.floor(z + d - 0.01); k++) {
          const c = tile(i, k)
          if (c) c.taken = true
        }
    }
    const put = (x, z, more, draw) => m.at({ x, z, y: height(x, z), ...more }, draw)
    // The places that come with a project.
    for (const p of Fl.places.at) {
      p.y = height(p.x, p.z)
      thing('place', p.x, p.z, () => put(p.x, p.z, { angle: p.angle }, () => p.draw(m)), { place: p })
      taken(p.x, p.z, p.w, p.d)
      // Nothing high grows in front of them.
      for (let i = -4; i <= 4; i++) for (let k = 1; k < 7; k++) {
        const c = tile(p.x + i - k * 0.4, p.z + p.d + k)
        if (c) c.low = true
      }
    }
    const doors = []
    for (const h of homes) {
      thing('house', h.x, h.z, () => put(h.x, h.z, { s: h.s, angle: h.angle ?? 0 }, () => H.cottage(m, h)), { s: h.s })
      const side = Math.round((h.angle ?? 0) / (PI / 2)) & 1
      taken(h.x, h.z, (side ? 2.1 : 2.5) * h.s, (side ? 2.5 : 2.1) * h.s)
      const c = Math.cos(h.angle ?? 0),
        n = Math.sin(h.angle ?? 0)
      doors.push([h.x + n * 3 * h.s, h.z + c * 3 * h.s])
      smoke.push([h.x + (c * 1.3 - n * 0.95) * h.s, height(h.x, h.z) + 6.6 * h.s, h.z + (-n * 1.3 - c * 0.95) * h.s])
      lamps.push({ x: h.x + n * 2.7 * h.s, y: height(h.x, h.z) + 1.7, z: h.z + c * 2.7 * h.s, color: H.lamp, reach: 5, power: 0.75 })
    }
    let sails
    const hill = [-18.5, -15]
    thing('mill', ...hill, () =>
      put(...hill, { s: 1.02 }, () => {
        sails = H.windmill(m, 1)
      }),
    )
    taken(hill[0], hill[1], 2.5, 2.5)
    sails = [hill[0] + sails[0] * 1.02, height(...hill) + sails[1] * 1.02, hill[1] + sails[2] * 1.02]

    // The place where airships land, with a tall post and a crane.
    thing('mast', 27.4, 6.6, () => put(27.4, 6.6, {}, () => {
      m.box(0, 0, 0, 3.4, 0.5, 3.4, H.colors.stone, 'stone')
      for (const a of [-1.2, 1.2]) for (const b of [-1.2, 1.2]) m.box(a, 0.5, b, 0.3, 6.2, 0.3, H.colors.beam, 'planks')
      for (const y of [2.4, 4.6, 6.6]) m.box(0, y, 0, 3, 0.2, 3, H.colors.plank, 'planks')
      m.box(0, 6.8, 0, 2, 1.6, 2, H.colors.cream)
      for (const a of [-1, 1]) {
        m.box(a, 7.1, 0, 0.1, 0.9, 1.4, H.colors.warm, 'flat', { night: 0.9 })
        m.box(0, 7.1, a, 1.4, 0.9, 0.1, H.colors.warm, 'flat', { night: 0.9 })
      }
      for (let i = 0; i < 4; i++) m.box(0, 8.4 + i * 0.36, 0, 2.6 - i * 0.62, 0.38, 2.6 - i * 0.62, H.colors.roofs.blue[1 + (i & 1)], 'tiles')
      m.box(0, 9.8, 0, 0.12, 1.3, 0.12, H.colors.ink)
      m.box(3, 6.6, 0, 3.4, 0.2, 1.2, H.colors.plank, 'planks')
    }))
    taken(27.4, 6.6, 1.7, 1.7)
    lamps.push({ x: 27.4, y: 6.3, z: 9, color: H.lamp, reach: 8, power: 1.1 })

    // A field with rows of wheat on the left arm.
    for (let x = -29; x <= -24; x++)
      for (let z = -2; z <= 1; z++) {
        const c = tile(x, z)
        if (!c || c.road || c.taken) continue
        c.taken = true
        thing('plant', x + 0.5, z + 0.5, () => {
          m.box(x + 0.5, c.y, z + 0.5, 0.96, 0.08, 0.62, '#8a5a38')
          for (let i = 0; i < 3; i++)
            m.box(x + 0.2 + i * 0.3, c.y, z + 0.5 + (r() - 0.5) * 0.2, 0.2, 0.5 + r() * 0.4, 0.4, r.pick(['#f2b84a', '#ffd061', '#e8a53c']), 'leaves', { wind: 0.4 })
        })
      }
    // The market in front of the shop.
    for (const [x, z, a, color, goods] of [
      [-1.8, 13.8 + 1.4, PI, '#f07444', ['#ff7a5c', '#ffd061', '#8fd05a', '#ff7a5c', '#ffd061']],
      [8.4, 14.6 - 0.4, PI / 2, '#4594d8', ['#cda0ff', '#86cbf0', '#fff1cf', '#cda0ff', '#86cbf0']],
      [15.2, 15.2, -PI / 2, '#ec76a4', ['#ffb3c4', '#fff1cf', '#ff8aa6', '#ffb3c4', '#fff1cf']],
    ]) {
      thing('loose', x, z, () => put(x, z, { angle: a }, () => H.stall(m, color, goods)))
      taken(x, z, 1.2, 1.2)
    }

    const posts = [
      [-1.4, -11.4], [3.4, -15.4], [-1.5, -20.5], [-3.6, -26.8], [6.5, -26.6], [-10, -26.8], [-23.5, -10.6],
      [-19.4, -7.2], [-19.4, 6.4], [-23.5, 13.6], [-14.6, 10.4], [-8, 10.3], [-1.5, 10.3], [3.5, 14.5], [-1.4, 3.4],
      [-13.6, 2.4], [-13.6, 24.3], [-9.6, 18.4], [9.8, 14.4], [14.4, 24], [21.4, 10.4], [21.4, 1.2], [21.4, -4.5],
      [21.4, -12], [20.5, -14.5], [25.4, 1.4], [-24, 2.4], [-27.4, 5.6], [1.4, -1.6], [15.5, 10.6],
    ]
    for (const [x, z] of posts) {
      const c = tile(x, z)
      if (!c || c.wet || c.taken) continue
      thing('plant', x, z, () => put(x, z, {}, () => H.lantern(m)))
      c.taken = true
      lamps.push({ x, y: c.y + 1.9, z, color: H.lamp, reach: 6.5, power: 1.15 })
    }
    for (const [x, z, n, a] of [
      [-23.4, -9.4, 4, 0], [-9.4, -6.6, 3, 0], [-7.8, 5.2, 5, 0], [22.6, -6.2, 3, 0], [-29.6, -2.6, 5, 0], [6.4, 26.4, 4, 0],
      [-17.4, 24.6, 3, 0], [6.6, -21.6, 5, 0], [-15.4, -24, 4, 0],
    ])
      thing('loose', x, z, () => put(x, z, { angle: a }, () => H.fence(m, n)))

    // Things that people left standing around.
    for (const [x, z, s] of [
      [-8, 7.4, 1], [-8.2, 8.5, 0.8], [23.6, 5.6, 1.1], [24.8, 8.2, 0.9], [23.8, 7, 1], [-1, 6.2, 0.9], [18, 16.6, 1], [-16.8, -12, 0.9],
    ])
      thing('loose', x, z, () => put(x, z, {}, () => H.crate(m, s)))
    for (const [x, z] of [[-7.3, 9.6], [25.2, 9.4], [-21.4, -14.4], [6.5, 20.4], [-25, 9.8]]) thing('loose', x, z, () => put(x, z, {}, () => H.barrel(m)))

    // Trees where nobody walks: many at the coast, few in front, where they would hide the village.
    const trees = []
    for (const c of land.all) {
      if (c.wet || c.road || c.site || c.taken) continue
      const x = c.x + 0.5,
        z = c.z + 0.5
      const roadside = near.some(([dx, dz]) => tile(c.x + dx, c.z + dz)?.road),
        wall = near.some(([dx, dz]) => tile(c.x + dx, c.z + dz)?.taken)
      const front = c.z > 4 && c.part === 'body' && c.x > -12
      const far = trees.every((t) => Math.hypot(t[0] - x, t[1] - z) > (c.part === 'sprout' ? 2.9 : 2.5))
      const chance = roadside || wall ? 0 : (c.part === 'sprout' ? 0.55 : c.coast < 3 ? 0.36 : 0.12) * (front ? 0.35 : 1)
      if (far && c.coast > 0 && !c.low && r() < chance) {
        const s = 0.66 + r() * 0.42
        trees.push([x, z])
        c.taken = true
        const pick = r()
        thing('plant', x, z, () =>
          put(x, z, { s, angle: Math.floor(r() * 4) * (PI / 2) }, () => {
            if (c.part === 'sprout') H.tree(m, r, { color: pick < 0.72 ? 'pink' : 'green' })
            else if (c.part === 'limb') pick < 0.55 ? H.pine(m, { color: 'mint' }) : H.tree(m, r, { color: pick < 0.7 ? 'gold' : 'mint' })
            else if (pick < 0.46) H.pine(m)
            else H.tree(m, r, { color: pick < 0.86 ? 'green' : pick < 0.94 ? 'pink' : 'gold' })
          }),
        )
      } else if (r() < 0.05) {
        c.taken = true
        thing('plant', x, z, () => put(x, z, {}, () => H.bush(m, r, c.part === 'limb' ? 'mint' : r() < 0.2 ? 'pink' : 'green')))
      } else if (r() < 0.3) thing('plant', x, z, () => put(x, z, {}, () => H.flowers(m, r, 2 + Math.floor(r() * 3))))
      else if (r() < 0.35)
        thing('plant', x, z, () => {
          for (let i = 0; i < 3; i++)
            m.box(x + (r() - 0.5) * 0.8, c.y, z + (r() - 0.5) * 0.8, 0.07, 0.16 + r() * 0.22, 0.07, r.pick(['#5fa53f', '#78b945', '#b9e06a']), 'flat', { wind: 0.6 })
        })
    }
    for (const c of land.all) c.free = (!c.wet || c.bridge) && !c.taken && !c.site
    return { model: m, things, lamps, smoke, water, doors, sails, site, height }
  }
  return { make, homes }
})()
