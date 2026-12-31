/**
 * The army: a few thousand Bits in squads, and each squad comes from one harness. What it does depends on who leads.
 *
 * Before there is a project a squad only knows what its harness says: it takes away the bricks that another one has
 * brought, walks in circles or waits for an answer. Close to the flag of the visitor everybody knows what to do, but a
 * flag is in one place only. With a project they belong together: they follow the flag in rank and file, work on the
 * same thing, or march along the roads.
 */
Fl.army = ({ land, team, ground, mess, size, islets, phone }) => {
  const { random, clamp, ease, back, TAU } = Fl.math
  const { site, near, tile, key } = land,
    r = random(101)
  const STEP = 0.25, // between two points of a trip
    WIDE = 6,
    DEEP = 5,
    EACH = WIDE * DEEP, // Bits in a squad
    SIDE = 0.55, // from one Bit to the next
    ROW = 0.6, // from one row to the next
    JOBS = 24 // Bits with the same job are this far apart in `Fl.team`
  const MANY = phone ? 32 : 80,
    CROWD = phone ? 110 : 420 // so many can follow a flag without a project

  // ---- Trips -------------------------------------------------------------------------------------------------------
  /** A round trip over these corners, a little rounded: the place and the direction at every point. */
  function trip(corners, reach = 3) {
    const pts = []
    corners.forEach(([x, z], i) => {
      const [a, b] = corners[(i + 1) % corners.length],
        n = Math.max(1, Math.round(Math.hypot(a - x, b - z) / STEP))
      for (let k = 0; k < n; k++) pts.push([x + ((a - x) * k) / n, z + ((b - z) * k) / n])
    })
    const n = pts.length,
      soft = (axis) => pts.map((_, i) => {
        let sum = 0
        for (let k = -reach; k <= reach; k++) sum += pts[(i + k + n) % n][axis]
        return sum / (reach * 2 + 1)
      }),
      x = soft(0),
      z = soft(1),
      data = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        far = Math.hypot(x[j] - x[i], z[j] - z[i]) || 1
      data.set([x[i], z[i], (x[j] - x[i]) / far, (z[j] - z[i]) / far], i * 4)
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
  ].map((c) => trip(c))

  // From every part of the island to the project and back, where one can walk.
  const level = (c) => (c.bridge ? 0.14 : c.y),
    walks = (n, c) => n.free && Math.abs(level(n) - level(c)) < 0.62,
    front = (c) => c.z >= -1 && c.z <= 1 && c.x >= 6 && c.x <= 15
  const gates = land.all.filter((c) => c.free && !front(c) && near.some(([dx, dz]) => tile(c.x + dx, c.z + dz)?.site)),
    left = land.flow(gates, walks)
  function toProject(c) {
    const list = [[c.x + 0.5, c.z + 0.5]]
    let way = null
    for (let d = left[key(c.x, c.z)]; d > 0; d--) {
      let next = null
      for (const [dx, dz] of near) {
        const n = tile(c.x + dx, c.z + dz)
        if (!n || left[key(n.x, n.z)] !== d - 1 || !walks(c, n)) continue
        // Straight on, as long as that is right.
        if (!next || (way && way[0] === dx && way[1] === dz)) next = n
      }
      if (!next) break
      way = [next.x - c.x, next.z - c.z]
      c = next
      list.push([c.x + 0.5, c.z + 0.5])
    }
    // The last step is up to the edge of the plot.
    const [x, z] = list.at(-1)
    list.push([x + clamp(site.x - x, -0.5, 0.5), z + clamp(site.z - z, -0.5, 0.5)])
    return trip([...list, ...list.slice(1, -1).reverse()], 6)
  }
  const starts = land.all
    .filter((c) => c.free && left[key(c.x, c.z)] > 7 && left[key(c.x, c.z)] < (phone ? 20 : 27))
    .map((c) => ({ c, a: Math.atan2(c.z - site.z, c.x - site.x) + r() * 0.05 }))
    .sort((a, b) => a.a - b.a)
    .map((s) => s.c)

  /** Places that are far away from each other, all over the island. */
  const used = []
  const open = land.all.filter((c) => !c.site && c.coast > 1 && ground.plot(c.x + 0.5, c.z + 0.5, 2.4) > 1)
  function spot(more = 14) {
    let best = null,
      most = -1
    for (let i = 0; i < more; i++) {
      const c = r.pick(open),
        far = used.reduce((low, u) => Math.min(low, Math.hypot(u.x - c.x, u.z - c.z)), 99)
      if (far > most) {
        most = far
        best = c
      }
    }
    used.push(best)
    return { x: best.x + 0.5, z: best.z + 0.5 }
  }

  // ---- Squads ------------------------------------------------------------------------------------------------------
  const list = [],
    squads = []
  const jobs = [0, 4, 11, 23, 2, 8, 3, 22, 7, 21, 1, 12, 5, 17, 6, 14, 9, 20, 10, 15, 13, 18, 16, 19]
  function bit(s, n, more) {
    const i = s.job + JOBS * ((s.id * 2 + (n < 0 ? 4 : 0)) % 9),
      luck = r(),
      b = {
        i, n, who: team[i], sign: s.sign, squad: s,
        x: 0, y: 0, z: 0, vx: 0, vz: 0, dx: 0, dz: 1, fall: 0, jump: 0, near: 1, shown: 0, squeeze: 1, stride: 0, phase: r() * TAU, right: 0, glow: 0,
        load: null, angle: Math.PI / 2, rear: false, toRight: true, mode: 'troop', luck, size: size * (0.94 + r() * 0.12),
        ox: 0, oz: 0, tx: 0, tz: 0, next: 0, led: -1, knows: false, cheered: -1, since: -99, mark: 0, until: 0, hop: 0, floor: 0, face: r() * TAU, born: 0,
        ...more,
      }
    s.list.push(b)
    list.push(b)
    return b
  }
  function squad(more) {
    const id = squads.length,
      s = { id, job: jobs[id % jobs.length], sign: id % 3 === 0 ? (id / 3) % 3 : 3 + ((id * 5) % Fl.signs.free.length), list: [], islet: null, post: null, ...more }
    squads.push(s)
    return s
  }
  // What each squad does as long as nobody leads. Two of them always share one line: what the first one carries there,
  // the second one carries back.
  const pairs = []
  {
    const ends = [...mess.stacks, ...mess.wrecks],
      far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
    const all = ends.flatMap((a, i) => ends.slice(i + 1).map((b) => [a, b])).filter(([a, b]) => far(a, b) > 6 && far(a, b) < 14 && ground.plot((a.x + b.x) / 2, (a.z + b.z) / 2, 2) > 1)
    const often = new Map()
    for (const [a, b] of all.sort((p, q) => far(...p) - far(...q))) {
      if ((often.get(a) ?? 0) > 1 || (often.get(b) ?? 0) > 1) continue
      for (const e of [a, b]) often.set(e, (often.get(e) ?? 0) + 1)
      pairs.push([a, b])
    }
  }
  const kinds = ['haul', 'haul', 'roam', 'stand', 'haul', 'haul', 'fight', 'roam', 'haul', 'haul', 'stand', 'fight']
  let hauls = 0,
    fights = 0
  for (let id = 0; id < MANY; id++) {
    const kind = kinds[id % kinds.length],
      s = squad({ kind, rank: (id * 37) % MANY })
    if (kind === 'haul') {
      const [a, b] = pairs[(hauls >> 1) % pairs.length],
        far = Math.hypot(b.x - a.x, b.z - a.z),
        [u, v] = [(b.x - a.x) / far, (b.z - a.z) / far]
      s.back = !!(hauls++ & 1)
      s.tones = (s.back ? b.tones : a.tones) ?? mess.stacks[id % mess.stacks.length].tones
      s.trip = trip([[a.x + u * 1.3, a.z + v * 1.3], [b.x - u * 1.3, b.z - v * 1.3]])
      s.pace = 2.1 + r() * 0.8
      s.spot = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
    } else if (kind === 'roam') {
      const c = spot()
      s.spot = c
      const corners = []
      for (let k = 0; k < 40 && corners.length < 6; k++) {
        const a = r() * TAU,
          d = 2 + r() * 6,
          p = [c.x + Math.cos(a) * d, c.z + Math.sin(a) * d]
        if (ground.stands(...p) && ground.plot(...p, 1.6) > 1) corners.push(p)
      }
      s.trip = trip(corners, 5)
      s.pace = 1.7 + r() * 0.6
    } else if (kind === 'fight') {
      const [x, z] = mess.fights[(fights++ >> 1) % mess.fights.length]
      s.spot = { x, z }
    } else s.spot = spot()
    s.at = s.trip ? r() * s.trip.length : 0
    s.road = roads[[4, 0, 2, 3, 4, 1, 5, 2, 4, 3, 1, 5, 4, 6, 2, 7][id % 16]]
    s.roadAt = r() * s.road.length
    s.work = toProject(starts[Math.floor(((id + 0.5) / MANY) * starts.length)])
    s.workAt = r() * s.work.length
    const flagman = 2 + (id & 1)
    for (let n = 0; n < EACH; n++) {
      const col = n % WIDE,
        row = Math.floor(n / WIDE)
      const b = bit(s, n === flagman ? -1 : n, { ox: (col - (WIDE - 1) / 2) * SIDE + (r() - 0.5) * 0.06, oz: ((DEEP - 1) / 2 - row) * ROW + (r() - 0.5) * 0.06 })
      b.n = n
      // On a road: two and two, the one with the sign first.
      const k = n === flagman ? 0 : n < flagman ? n + 1 : n
      b.behind = k ? Math.ceil(k / 2) * 0.62 + 0.1 : 0
      b.aside = k ? (k & 1 ? -1 : 1) * 0.27 + (r() - 0.5) * 0.05 : 0
      if (n === flagman) s.bearer = b
    }
  }
  for (const islet of islets) {
    const s = squad({ islet })
    s.sign = islet.sign
    for (const [far, n] of phone ? [[0.78, 6]] : [[0.82, 11], [0.66, 8]])
      for (let k = 0; k < n; k++) {
        const a = -1.15 + (1.8 * k) / (n - 1)
        bit(s, k, { ox: Math.sin(a) * islet.R * far, oz: Math.cos(a) * islet.R * far, size: size * 1.25 })
      }
    for (const b of s.list) b.sign = islet.sign
  }
  for (const s of squads) {
    const from = s.islet ? 1.6 + r() * 1.2 : 0.5 + (Math.hypot(s.spot.x - site.x, s.spot.z - site.z) / 40) * 1.4 + r() * 0.3
    for (const b of s.list) b.born = from + r() * 0.4
  }

  // ---- Places around the flag --------------------------------------------------------------------------------------
  // With a project: one place for each squad, with lanes between them.
  const posts = []
  for (let i = -9; i < 9; i++)
    for (let j = -8; j < 8; j++) {
      const x = (i + 0.5) * 3.85,
        z = (j + 0.5) * 3.45
      posts.push({ x, z, far: Math.hypot(x, z * 1.1), who: null, ok: false })
    }
  posts.sort((a, b) => a.far - b.far)
  posts.length = 190
  const HX = ((WIDE - 1) / 2) * SIDE,
    HZ = ((DEEP - 1) / 2) * ROW
  /** Whether a whole squad can stand there. Whoever is there already may lean out a little. */
  const fits = (x, z, k) => ground.stands(x, z) && ground.stands(x - HX * k, z - HZ * k) && ground.stands(x + HX * k, z - HZ * k) && ground.stands(x - HX * k, z + HZ * k) && ground.stands(x + HX * k, z + HZ * k)
  /** Nobody stands in this part of the island: from x to x, and from z to z. */
  let clear = null
  const barred = (x, z) => clear && x + HX > clear[0] && x - HX < clear[1] && z + HZ > clear[2] && z - HZ < clear[3]
  function leave(s) {
    if (s.post) s.post.who = null
    s.post = null
  }
  function take(s, p) {
    leave(s)
    s.post = p
    p.who = s
  }
  function arrange(flag) {
    let free = 0
    for (const p of posts) {
      p.ok = fits(flag.x + p.x, flag.z + p.z, p.who ? 0.7 : 1) && !barred(flag.x + p.x, flag.z + p.z)
      if (!p.ok && p.who) leave(p.who)
    }
    const next = () => {
      while (free < posts.length && (!posts[free].ok || posts[free].who)) free++
      return posts[free]
    }
    for (const s of squads) if (s.follows && !s.post && next()) take(s, posts[free])
    // Nobody stays behind when there is room in front.
    for (let k = 0; k < 2; k++) {
      const p = next()
      if (!p) return
      let last = null
      for (const s of squads) if (s.post && (!last || s.post.far > last.post.far)) last = s
      if (!last || last.post.far < p.far + 3) return
      take(last, p)
    }
  }
  // Without a project: circles around the flag, for everybody who happens to be there.
  const seats = []
  for (let k = 0; seats.length < CROWD + 260; k++) {
    const R = 1.25 + k * 0.62,
      n = Math.floor((TAU * R) / 0.58)
    for (let i = 0; i < n; i++) {
      const a = ((i + (k & 1) * 0.5) / n) * TAU
      seats.push({ x: Math.cos(a) * R, z: Math.sin(a) * R, far: R })
    }
  }
  const led = []
  function forget(b, t) {
    const last = led.pop()
    if (last !== b) {
      led[b.led] = last
      last.led = b.led
    }
    b.led = -1
    b.next = 0
    b.mark = Fl.signs.mark.ask
    b.until = b.luck < 0.5 ? t + 1.2 + b.luck : 0
  }

  // ---- Joy ---------------------------------------------------------------------------------------------------------
  let cheers = []
  /** From this place a wave of joy runs through everybody who knows what is going on. */
  const cheer = (x, z, t) => (cheers = [...cheers.slice(-2), { x, z, t }])
  function joins(b, t) {
    for (const c of cheers) {
      if (b.cheered >= c.t) continue
      const a = b.x - c.x,
        e = b.z - c.z
      if (Math.sqrt(a * a + e * e) > (t - c.t) * 24) continue
      b.cheered = c.t
      if (b.knows || b.led >= 0) b.hop = 1.2
    }
  }

  // ---- One step ----------------------------------------------------------------------------------------------------
  const thrown = [],
    was = [0, 0]
  let taught = 0
  /**
   * `far` is how far the wave has come. `work`: everybody carries. `party`: everybody jumps. `yaw` is where the camera
   * stands. `stay` keeps all of them at the flag, also when nobody moves it.
   */
  function update(dt, clock, t, { far = 0, flag, work = false, party = false, stay = false, colors, yaw = 0, calm = false }) {
    thrown.length = 0
    const here = Math.sin(yaw),
      there = Math.cos(yaw),
      grip = calm ? 1 : 1 - Math.exp(-9 * dt),
      up = 1 - Math.exp(-18 * dt),
      down = 1 - Math.exp(-10 * dt),
      soft = 1 - Math.exp(-12 * dt),
      { mark } = Fl.signs
    let join = calm ? 999 : 12
    cheers = cheers.filter((c) => t - c.t < 3)
    const glad = cheers.length > 0
    const crowd = led.length ? seats[Math.min(seats.length - 1, led.length + 20)].far : 1.2
    flag.crowd = led.length
    flag.reach = ease(flag.reach, crowd + 2.2, 4, dt)
    for (const s of squads) if (!s.islet) {
      // Whoever flies needs no place on the ground.
      s.follows = far > 40 && !work && !(s.away > 12) && (stay || flag.idle < 9 + s.rank * 0.22 || s.rank < 14)
      if (!s.follows) leave(s)
    }
    if (far > 40 && !work) arrange(flag)
    // Places around the flag that are on the island.
    let seat = 0
    for (const b of led) {
      while (seat < seats.length - 1 && !ground.stands(flag.x + seats[seat].x, flag.z + seats[seat].z)) seat++
      b.tx = flag.x + seats[seat].x
      b.tz = flag.z + seats[seat].z
      if (seat < seats.length - 1) seat++
    }

    for (const s of squads) {
      const { islet, kind, post } = s
      if (islet) {
        guard(s, dt, clock, t, here, there, party)
        continue
      }
      if (s.trip) s.at = (s.at + s.pace * dt) % s.trip.length
      s.roadAt = (s.roadAt + 1.9 * dt) % s.road.length
      s.workAt = (s.workAt + 8.6 * dt) % s.work.length
      if (post) flag.ago(post.far * 0.017, was)
      for (const b of s.list) {
        // It pops up a little too big and then settles, so more than 1 is not the end yet.
        if (b.shown !== 1) {
          b.shown = clock > b.born + 0.4 ? 1 : clock > b.born ? back((clock - b.born) / 0.4) : 0
          if (!b.shown) continue
        }
        if (b.air) continue
        const ax = b.x - site.x,
          az = b.z - site.z,
          away = Math.sqrt(ax * ax + az * az)
        if (b.knows ? far < away - 0.8 : far > away + 0.4) {
          b.knows = !b.knows
          b.since = t
          b.next = 0
          if (b.led >= 0) forget(b, t)
          b.mark = b.knows ? mark.yes : mark.ask
          b.until = b.knows && b.luck > 0.55 ? 0 : t + 1.3 + b.luck * 0.8
          b.hop = 1
        }
        if (glad) joins(b, t)
        let tx = b.x,
          tz = b.z,
          most = 4.6,
          gain = 6,
          load = null,
          looks = 0 // 1: at the visitor, 2: where it wants, 3: at the place of the trouble
        if (b.knows) {
          if (work) {
            const L = s.work.length,
              at = (s.workAt + (b.n / EACH) * L) % L,
              i = Math.floor(at / STEP) % s.work.n,
              o = i * 4,
              d = s.work.data,
              side = 0.3 + b.luck * 0.5
            tx = d[o] - d[o + 3] * side
            tz = d[o + 1] + d[o + 2] * side
            most = 13
            const there_ = at < L / 2
            if (there_ && colors && Math.abs(tx - b.x) + Math.abs(tz - b.z) < 3.4) load = colors[(b.n * 7 + s.id) % colors.length]
            if (b.load && !there_) thrown.push(b)
          } else if (post) {
            const wide = 1 + clamp(flag.speed / 30) * 0.16
            tx = was[0] + post.x + b.ox * wide
            tz = was[1] + post.z + b.oz * wide
            const a = tx - b.x,
              e = tz - b.z
            most = 5 + Math.sqrt(a * a + e * e) * 1.9
            if (most > 22) most = 22
            gain = 4.4 + b.luck * 2.6
            looks = 1
          } else {
            const L = s.road.length,
              i = Math.floor(((s.roadAt - b.behind + L) % L) / STEP) % s.road.n,
              o = i * 4,
              d = s.road.data
            tx = d[o] - d[o + 3] * b.aside
            tz = d[o + 1] + d[o + 2] * b.aside
            most = 9
          }
        } else if (b.led >= 0) {
          const a = flag.x - b.x,
            e = flag.z - b.z
          if (a * a + e * e > (crowd + 11) ** 2) forget(b, t)
          else {
            tx = b.tx
            tz = b.tz
            most = 17
            gain = 5 + b.luck * 3
            looks = 1
          }
        } else {
          if (join && led.length < Math.min(CROWD, flag.most) && flag.on > 0.5) {
            const a = flag.x - b.x,
              e = flag.z - b.z
            if (a * a + e * e < (flag.reach - 0.4) ** 2) {
              join--
              b.led = led.push(b) - 1
              b.tx = b.x
              b.tz = b.z
              b.hop = 1
              b.mark = mark.yes
              b.until = b.luck < 0.24 ? t + 0.9 : 0
              taught++
            }
          }
          if (kind === 'haul') {
            const L = s.trip.length,
              at = (s.at + (b.n / EACH) * L) % L,
              o = (Math.floor(at / STEP) % s.trip.n) * 4,
              d = s.trip.data,
              side = 0.32 + b.luck * 0.22
            tx = d[o] - d[o + 3] * side
            tz = d[o + 1] + d[o + 2] * side
            if (at < L / 2 !== s.back && Math.abs(tx - b.x) + Math.abs(tz - b.z) < 2) load = s.tones[b.n % s.tones.length]
          } else if (kind === 'roam') {
            const L = s.trip.length,
              o = (Math.floor(((s.at - b.behind * 1.15 + L) % L) / STEP) % s.trip.n) * 4,
              d = s.trip.data
            tx = d[o] - d[o + 3] * b.aside * 1.5
            tz = d[o + 1] + d[o + 2] * b.aside * 1.5
          } else {
            const fight = kind === 'fight',
              calmer = fight && b.n % 3 === 0
            if (t > b.next) {
              b.next = t + (fight ? (calmer ? 2 + r() * 3 : 0.16 + r() * 0.4) : 1.6 + r() * 5)
              const a = r() * TAU,
                d = fight ? (calmer ? 2 + r() * 1.4 : r() * 1.5) : Math.sqrt(r()) * 3
              const x = s.spot.x + Math.cos(a) * d,
                z = s.spot.z + Math.sin(a) * d
              if (ground.stands(x, z)) {
                b.ox_ = x
                b.oz_ = z
              }
              b.face = r() * TAU
            }
            tx = b.ox_ ?? s.spot.x
            tz = b.oz_ ?? s.spot.z
            most = fight ? (calmer ? 3 : 6.5) : 1.5
            looks = fight ? 3 : 2
          }
        }

        // Towards its place, slower when it is almost there.
        const mx = tx - b.x,
          mz = tz - b.z,
          m = Math.sqrt(mx * mx + mz * mz)
        let vx = 0,
          vz = 0
        if (m > 0.02) {
          const v = Math.min(most, m * gain) / m
          vx = mx * v
          vz = mz * v
        }
        if (calm || b.since < -90) {
          // At the very start everybody is where it belongs.
          b.x = tx
          b.z = tz
          b.vx = b.vz = 0
          b.since = -90
        } else {
          b.vx += (vx - b.vx) * grip
          b.vz += (vz - b.vz) * grip
          b.x += b.vx * dt
          b.z += b.vz * dt
        }
        // Around the plot, not through it.
        const q = ground.plot(b.x, b.z)
        if (q < 1 && q > 1e-4) {
          const k = 1 / Math.sqrt(Math.sqrt(q))
          b.x = site.x + (b.x - site.x) * k
          b.z = site.z + (b.z - site.z) * k
        }
        const g = ground.at(b.x, b.z),
          leaps = g === ground.NONE
        if (!leaps) b.floor = g
        b.y += (b.floor - b.y) * (b.since === -90 && b.shown < 1 ? 1 : b.floor > b.y ? up : down)

        const speed = Math.sqrt(b.vx * b.vx + b.vz * b.vz),
          go = clamp(speed / 1.1)
        b.stride += (go - b.stride) * soft
        b.load = load
        let jump = 0
        if (go > 0.45) {
          b.dx = b.vx / speed
          b.dz = b.vz / speed
          b.phase += dt * (6 + speed * 2.5)
          jump = Math.abs(Math.sin(b.phase)) * (0.05 + speed * 0.012)
          b.right += (0 - b.right) * soft
          b.squeeze = 1
        } else {
          if (looks === 1) {
            b.dx = here
            b.dz = there
          } else if (looks === 2) {
            b.dx = Math.sin(b.face)
            b.dz = Math.cos(b.face)
          } else if (looks === 3) {
            const k = Math.hypot(s.spot.x - b.x, s.spot.z - b.z) || 1
            b.dx = (s.spot.x - b.x) / k
            b.dz = (s.spot.z - b.z) / k
          }
          b.squeeze = 1 + Math.sin(t * 1.9 + b.luck * 9) * 0.022
          let arms = false
          if (looks === 1) {
            // Waves of joy run out from the flag.
            const a = b.x - flag.x,
              e = b.z - flag.z,
              ring = Math.sqrt(a * a + e * e)
            if (party) {
              jump = Math.abs(Math.sin(t * 5.8 - ring * 0.34 + b.luck * 0.9)) * (0.3 + b.luck * 0.24)
              arms = b.luck < 0.8
            } else if (Math.sin(t * 1.5 - ring * 0.32) > 0.9) {
              jump = Math.abs(Math.sin(t * 7.5 - ring * 0.32)) * 0.3
              arms = true
            }
          } else if (looks === 3) {
            jump = Math.abs(Math.sin(t * 8 + b.luck * 30)) * (b.n % 3 ? 0.4 : 0.12)
            arms = b.luck > 0.4
          }
          b.right += ((arms ? -1.5 : 0) - b.right) * soft
        }
        if (b.hop > 0) {
          if (b.hop > 0.2) b.right += (-1.5 - b.right) * soft
          b.hop -= dt * 2.6
          jump += Math.sin(clamp(1 - b.hop) * Math.PI) * 0.5
        }
        // Between two parts of the island they leap.
        if (leaps) jump = 1.5
        b.jump += (jump - b.jump) * (1 - Math.exp((leaps || b.jump > 0.8 ? -9 : -26) * dt))
      }
    }
  }
  /** The ones on the islands stand there and wave. */
  function guard(s, dt, clock, t, here, there, party) {
    const { islet } = s,
      a = islet.tilt + Math.sin(t * 0.2 + islet.phase) * 0.05,
      c = Math.cos(a),
      n = Math.sin(a)
    for (const b of s.list) {
      if (b.shown !== 1) b.shown = clock > b.born + 0.4 ? 1 : clock > b.born ? back((clock - b.born) / 0.4) : 0
      b.x = islet.now[0] + c * b.ox + n * b.oz
      b.y = islet.now[1]
      b.z = islet.now[2] + c * b.oz - n * b.ox
      b.dx = here
      b.dz = there
      const arms = party || Math.sin(t * 0.8 - b.n * 0.3 + s.id) > 0.85
      b.right = ease(b.right, arms ? -1.5 : 0, 12, dt)
      b.jump = ease(b.jump, arms ? Math.abs(Math.sin(t * 7 + b.luck * 2)) * 0.28 : 0, 14, dt)
      b.squeeze = 1 + Math.sin(t * 1.8 + b.luck * 9) * 0.02
    }
  }

  /** The signs of the harnesses, and what somebody thinks. `low` takes them down in front of the project, where its name is. */
  function signs(sparks, plates, t, dt, low) {
    const { mark, all } = Fl.signs
    for (const s of squads) {
      if (s.islet) continue
      for (const b of s.list) {
        if (!b.shown || b.near < 0.5) continue
        const lost = !b.knows && b.led < 0
        // Whoever waits for an answer asks now and then, and there is always one who knows something.
        if (lost && b.until < t && b !== s.bearer) {
          const turn = Math.sin(t * 0.7 + b.luck * 60),
            asks = s.kind === 'stand' ? 0.1 : s.kind === 'roam' ? 0.72 : 0.9
          if (turn > asks) plates.add(b.n === 9 ? mark.idea : mark.ask, b.x, b.y + b.jump + 24 * b.size + 0.42, b.z, 0.3 * clamp((turn - asks) * 14), 1, Math.sin(t * 2 + b.luck * 9) * 0.4)
        } else if (b.until > t) plates.add(b.mark, b.x, b.y + b.jump + 24 * b.size + 0.44, b.z, 0.34 * clamp((b.until - t) * 5), 1, 0)
      }
      const b = s.bearer
      if (!b.shown || b.near < 0.5) continue
      const hide = low && Math.abs(b.x - site.x) < 7 && b.z > site.z + 5 && b.z < site.z + 10
      s.sign_ = ease(s.sign_ ?? 1, hide ? 0 : 1, 7, dt)
      if (s.sign_ < 0.03) continue
      const k = b.shown * s.sign_,
        x = b.x + 0.26,
        y = b.y + b.jump,
        lean = Math.sin(t * 1.7 + s.id) * 0.3
      sparks.box(x, y + 0.9 * k, b.z, 0.06, 1.7 * k, 0.06, '#8a5a3c')
      sparks.box(x + 0.22, y + 1.2 * k, b.z - 0.02, 0.4 * k, 0.22 * k, 0.05, all[s.sign].color, { glow: 0.06 })
      plates.add(s.sign, x, y + 1.96 * k, b.z, 0.36 * k, 1, lean)
    }
  }
  return {
    list, squads, roads, update, signs, cheer, thrown, posts, led,
    /** Everybody who is on the island. */
    size: MANY * EACH,
    /** Makes room in a part of the island, `[x, x, z, z]`, or gives it back. */
    set clear(part) {
      clear = part
    },
    /** How many have learned something from the visitor so far. */
    get taught() {
      return taught
    },
  }
}
