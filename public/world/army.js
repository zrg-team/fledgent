/**
 * The army: squads that march along the roads in step behind their banner, squads that stand in rank and file, and a
 * guard on every island. Each squad comes from one harness, and everybody in it looks alike.
 */
Fl.army = ({ land, team, height, size, islets, phone }) => {
  const { random, clamp, ease, back, TAU } = Fl.math
  const r = random(101)
  const { site } = land
  const STEP = 0.25, // between two points of a road
    ROW = 1.02, // from one row to the next
    JOBS = 24 // Bits with the same job are this far apart in `Fl.team`

  // ---- Roads -------------------------------------------------------------------------------------------------------
  /** A round trip over these corners, a little rounded, with its height and direction at every point. */
  function road(corners) {
    let pts = []
    corners.forEach(([x, z], i) => {
      const [a, b] = corners[(i + 1) % corners.length],
        n = Math.max(1, Math.round(Math.hypot(a - x, b - z) / STEP))
      for (let k = 0; k < n; k++) pts.push([x + ((a - x) * k) / n, z + ((b - z) * k) / n])
    })
    const n = pts.length,
      soft = (list, reach) => list.map((_, i) => {
        let sum = 0
        for (let k = -reach; k <= reach; k++) sum += list[(i + k + n) % n]
        return sum / (reach * 2 + 1)
      })
    const x = soft(pts.map((p) => p[0]), 3),
      z = soft(pts.map((p) => p[1]), 3),
      y = soft(pts.map((p) => height(p[0], p[1])), 2)
    const data = new Float32Array(n * 5)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        far = Math.hypot(x[j] - x[i], z[j] - z[i]) || 1
      data.set([x[i], y[i], z[i], (x[j] - x[i]) / far, (z[j] - z[i]) / far], i * 5)
    }
    return { data, n, length: n * STEP }
  }
  // Every road has two lanes, so that columns meet and nobody has to stop.
  const roads = [
    // around the project
    [[3.25, 0.5], [18.75, 0.5], [18.75, -12.5], [3.25, -12.5]],
    // around the lake in front of it
    [[3.25, 11.75], [18.75, 11.75], [18.75, 1.5], [3.25, 1.5]],
    // the houses on the left
    [[-19.75, -0.25], [1.75, -0.25], [1.75, -11.5], [-19.75, -11.5]],
    [[-19.75, 11.75], [1.75, 11.75], [1.75, 1.25], [-19.75, 1.25]],
    // once around the island, down both feet
    [
      [-21.25, 13], [-12.25, 13], [-12.25, 24], [-10.75, 24], [-10.75, 13], [11.75, 13], [11.75, 24], [13.25, 24], [13.25, 13],
      [20.25, 13], [20.25, -13.5], [2.5, -13.5], [2.5, -12.5], [-21.25, -12.5],
    ],
    // up the stem and through both leaves
    [[1.25, -13.5], [1.25, -23.75], [12, -23.75], [12, -25.25], [-12, -25.25], [-12, -23.75], [-0.25, -23.75], [-0.25, -13.5]],
    // the arms
    [[-20.5, 5.25], [-20.5, 3.75], [-27.5, 3.75], [-27.5, 5.25]],
    [[20.5, 2.75], [20.5, 4.25], [28.5, 4.25], [28.5, 2.75]],
  ].map(road)

  // ---- Squads ------------------------------------------------------------------------------------------------------
  const list = [],
    squads = []
  const jobs = [0, 4, 11, 23, 2, 8, 3, 22, 7, 21, 1, 12, 5, 17, 6, 14, 9, 20, 10, 15, 13, 18, 16, 19]
  function bit(squad, k, more) {
    const i = squad.job + JOBS * ((squad.id * 2 + (k < 0 ? 4 : 0)) % 9),
      b = {
        i, who: team[i], sign: squad.sign, squad,
        x: 0, y: 0, z: 0, dx: 0, dz: 1, fall: 0, jump: 0, near: 1, shown: 0, squeeze: 1, stride: 0, phase: 0, right: 0, glow: 0, load: null,
        angle: Math.PI / 2, rear: false, mode: 'troop', luck: r(), size: size * (0.95 + r() * 0.1),
        ...more,
      }
    squad.list.push(b)
    list.push(b)
    return b
  }
  function squad(more) {
    const id = squads.length,
      s = { id, job: jobs[id % jobs.length], sign: id % 3 === 0 ? (id / 3) % 3 : 3 + ((id * 5) % Fl.signs.free.length), list: [], ...more }
    squads.push(s)
    return s
  }
  roads.forEach((path, p) => {
    const deep = phone ? 5 : p === 4 ? 9 : 8,
      long = deep * ROW + 1.9,
      n = Math.max(1, Math.floor(path.length / long / (phone ? 1.7 : 1)))
    for (let q = 0; q < n; q++) {
      const s = squad({ path, s: (path.length / n) * q + r() * 0.8, first: p < 2 })
      bit(s, -1, { behind: 0, aside: 0 })
      for (let k = 1; k <= deep; k++) for (const a of [-1, 1]) bit(s, k * 2 + a, { behind: k * ROW + 0.1 + (r() - 0.5) * 0.06, aside: a * 0.37 + (r() - 0.5) * 0.06 })
    }
  })
  // Where a meadow is wide enough, a squad stands on it.
  const used = new Set(),
    meadow = land.all.filter((c) => c.free && !c.road && !c.bridge).sort((a, b) => Math.hypot(a.x - site.x, a.z - site.z) - Math.hypot(b.x - site.x, b.z - site.z))
  let left = phone ? 8 : 30
  for (const [w, d] of [[5, 3], [4, 3], [3, 4], [3, 3], [4, 2], [3, 2], [2, 3]])
    for (const c of meadow) {
      if (!left) break
      const cells = []
      for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) cells.push(land.tile(c.x + i, c.z + j))
      if (!cells.every((e) => e?.free && !e.road && !e.bridge && e.y === c.y && !used.has(e))) continue
      cells.forEach((e) => used.add(e))
      left--
      const s = squad({ stands: true }),
        wide = Math.floor((w - 0.3) / 0.7),
        deep = Math.floor((d - 0.2) / 0.74)
      for (let j = 0; j < deep; j++)
        for (let i = 0; i < wide; i++) {
          const x = c.x + w / 2 + (i - (wide - 1) / 2) * 0.7 + (r() - 0.5) * 0.08,
            z = c.z + d / 2 + (j - (deep - 1) / 2) * 0.74 + (r() - 0.5) * 0.08
          bit(s, j * wide + i, { x, z, y: c.y })
        }
      s.bearer = s.list[(deep - 1) * wide + (wide >> 1)]
    }
  for (const islet of islets) {
    const s = squad({ islet })
    s.sign = islet.sign
    const rows = phone ? [[0.78, 5]] : [[0.8, 8], [0.6, 5]]
    for (const [far, n] of rows)
      for (let k = 0; k < n; k++) {
        const a = -1.15 + (1.8 * k) / (n - 1)
        bit(s, k, { ox: Math.sin(a) * islet.R * far, oz: Math.cos(a) * islet.R * far, size: size * 1.12 })
      }
    for (const b of s.list) b.sign = islet.sign
  }
  for (const b of list) {
    // They come out of nowhere squad by squad, the ones at the project first.
    const s = b.squad
    s.born ??= s.islet ? 2.4 + r() * 1.2 : 2.1 + (s.path ? roads.indexOf(s.path) * 0.16 : 0.3) + r() * 0.7
    b.born = s.born + r() * 0.35
    b.phase = r() * TAU
  }

  let pace = 1.7,
    hold = 1
  const thrown = []
  /**
   * `work`: everybody carries. `party`: everybody jumps. `halt`: the ones at the project stand still and look at the
   * visitor. `yaw` is where the camera stands.
   */
  function update(dt, clock, t, { work = false, party = false, halt = false, colors, yaw = 0, calm = false }) {
    pace = ease(pace, party || calm ? 0 : work ? 3 : 1.7, 2.4, dt)
    hold = ease(hold, halt ? 0 : 1, 3, dt)
    thrown.length = 0
    const here = Math.sin(yaw),
      there = Math.cos(yaw)
    for (const s of squads) {
      const { path, islet } = s,
        speed = path ? pace * (s.first ? hold : 1) : 0,
        go = clamp(speed / 1.2)
      if (path) s.s = (s.s + speed * dt) % path.length
      let c = 1,
        n = 0
      if (islet) {
        const a = islet.tilt + Math.sin(t * 0.2 + islet.phase) * 0.05
        c = Math.cos(a)
        n = Math.sin(a)
      }
      for (const b of s.list) {
        if (b.shown < 1) {
          b.shown = clock > b.born + 0.4 ? 1 : clock > b.born ? back((clock - b.born) / 0.4) : 0
          if (!b.shown) continue
        }
        if (path) {
          const { data } = path,
            at = ((s.s - b.behind + path.length) % path.length) / STEP,
            i = Math.floor(at) % path.n,
            u = at - Math.floor(at),
            o = i * 5,
            e = ((i + 1) % path.n) * 5,
            dx = data[o + 3],
            dz = data[o + 4]
          b.x = data[o] + (data[e] - data[o]) * u - dz * b.aside
          b.y = data[o + 1] + (data[e + 1] - data[o + 1]) * u
          b.z = data[o + 2] + (data[e + 2] - data[o + 2]) * u + dx * b.aside
          // In step: the whole row lifts the same foot.
          b.phase = (s.s - b.behind * 0.25) * 3.6
          b.dx = go > 0.3 ? dx : here
          b.dz = go > 0.3 ? dz : there
        } else {
          if (islet) {
            b.x = islet.now[0] + c * b.ox + n * b.oz
            b.y = islet.now[1]
            b.z = islet.now[2] + c * b.oz - n * b.ox
          }
          b.dx = here
          b.dz = there
        }
        b.stride = go
        const to = site.x - b.x,
          on = site.z - b.z,
          far = Math.sqrt(to * to + on * on)
        if (work && !path && !islet) {
          b.dx = to / far
          b.dz = on / far
        }
        if (party) {
          // A wave that starts at the project.
          const beat = t * 5.6 - far * 0.32 + b.luck * 0.8
          b.jump = Math.abs(Math.sin(beat)) * (0.34 + b.luck * 0.3)
          b.right = b.luck < 0.75 ? -1.4 : 0
          b.squeeze = 1 + (Math.abs(Math.sin(beat)) - 0.5) * 0.14
          b.load = null
          continue
        }
        b.squeeze = 1 + Math.sin(t * 1.8 + b.luck * 9) * 0.02
        if (go > 0.3) {
          b.jump = Math.abs(Math.sin(b.phase)) * 0.09 * go
          b.right = 0
        } else {
          // Now and then a wave of arms runs through the ones who stand.
          const wave = Math.sin(t * 0.55 - far * 0.09 + s.id * 0.4),
            up = halt && s.first ? wave > 0.2 : wave > 0.93 || (work && Math.sin(t * 2.2 - far * 0.3) > 0.55)
          b.right = ease(b.right, up ? -1.5 : 0, 12, dt)
          b.jump = ease(b.jump, up ? Math.abs(Math.sin(t * 7 + b.luck * 2)) * 0.26 : 0, 14, dt)
        }
        // Crates: carried for a while, and close to the project they fly over to it.
        if (work && path && colors) {
          const u = (t * 0.17 + b.luck) % 1
          if (u < 0.7) b.load ??= colors[Math.floor(b.luck * 97) % colors.length]
          else if (b.load) {
            if (far < 15) thrown.push(b)
            b.load = null
          }
        } else b.load = null
      }
    }
  }
  /**
   * The banners: a pole, a small flag in the color of the harness, and its sign. `low` takes them down in front of
   * the project, where its name is.
   */
  function banners(sparks, plates, t, dt, low) {
    for (const s of squads) {
      const b = s.path ? s.list[0] : s.bearer
      if (!b?.shown || b.near < 0.5) continue
      const front = low && Math.abs(b.x - site.x) < 8.2 && b.z > site.z + 5 && b.z < site.z + 10
      s.flag = ease(s.flag ?? 1, front ? 0 : 1, 7, dt)
      if (s.flag < 0.03) continue
      const k = b.shown * s.flag,
        x = b.x + 0.42,
        y = b.y + b.jump,
        lean = Math.sin(t * 1.7 + s.id) * 0.3
      sparks.box(x, y + 1.25 * k, b.z, 0.07, 2.3 * k, 0.07, '#8a5a3c')
      sparks.box(x + 0.3, y + 1.72 * k, b.z - 0.02, 0.56 * k, 0.3 * k, 0.05, Fl.signs.all[s.sign].color, { glow: 0.06 })
      plates.add(s.sign, x, y + 2.62 * k, b.z, 0.42 * k, 1, lean)
    }
  }
  return { list, squads, roads, update, banners, thrown }
}
