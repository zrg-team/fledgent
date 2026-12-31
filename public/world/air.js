/**
 * A part of the army can fly. It takes off in long lines, everybody with a brick of light, and in the sky each one has
 * its place in a letter. The hand of the visitor goes through them like through water, and a click scatters them. When
 * there is nothing left to write they come down again, with parachutes in the colors of their harnesses.
 */
Fl.air = ({ army, ground, phone, tall }) => {
  const { random, clamp, smooth, TAU } = Fl.math
  const MOST = phone ? 420 : 1100, // so many can be up there
    SMALL = 0.86, // up there they are a little smaller, so that there is room for more of them
    COLUMN = 0.66, // from one Bit to the next, where there is room for more than one in a dot
    ROW = 1.14,
    REACH = 8, // so far around the hand they make room
    TONES = ['#d1fe69', '#c3f152', '#dcff8c'],
    WAIT = 0,
    WAY = 1,
    THERE = 2,
    DOWN = 3
  const r = random(404)
  /** Where the words are: their middle, from which side one reads them, and how much room there is. */
  const sky = { at: [1, 26, 10], yaw: -0.12, wide: 56, high: 17.5 }
  const up = [], // everybody with a place in a letter, also on the way there
    down = [] // everybody on the way back
  let word = '',
    late = false,
    brick = [0.7, 0.4],
    half = [0, 0],
    there = 0
  const right = [1, 0],
    front = [0, 1]
  // The ones who stay close to the flag stay on the ground.
  const crew = army.squads.filter((s) => !s.islet).sort((a, b) => b.rank - a.rank)
  for (const s of crew) s.away = 0

  // ---- Letters -----------------------------------------------------------------------------------------------------
  /** One line, or two when the letters get bigger by it. */
  function lay(text) {
    const words = text.split(' '),
      ways = [[text], ...words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])]
    let best = null
    for (const lines of ways) {
      const rows = lines.map((l) => Fl.letters.dots(l)),
        width = Math.max(...rows.map((l) => l.width)),
        height = rows.length * 7 + (rows.length - 1) * 2,
        cell = Math.min(sky.wide / width, sky.high / height)
      if (!best || cell > best.cell * 1.08) best = { rows, width, height, cell }
    }
    return best
  }
  /** A place for everybody. A dot of a big letter is a whole group. */
  function spell(text) {
    const { rows, height, cell, width } = lay(text),
      dots = rows.flatMap(({ list, width }, i) => list.map(([x, y]) => [x - width / 2, (rows.length - 1 - i) * 9 + y - height / 2]))
    let wide = clamp(Math.round(cell / COLUMN), 1, 5),
      high = clamp(Math.round(cell / ROW), 1, 4)
    while (dots.length * wide * high > MOST && wide + high > 2) wide >= high ? wide-- : high--
    brick = [Math.min(0.86, (cell / wide) * 0.9), clamp((cell / high) * 0.24, 0.2, 0.4)]
    half = [(width * cell) / 2, (height * cell) / 2]
    const seats = []
    for (const [x, y] of dots) for (let i = 0; i < wide; i++) for (let j = 0; j < high; j++) seats.push([(x + (i + 0.5) / wide) * cell, (y + (j + 0.5) / high) * cell - 0.6])
    return seats.slice(0, MOST).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  }

  // ---- Who goes where ----------------------------------------------------------------------------------------------
  /** Everybody who can still take off, one squad after the other. The one with the sign stays and holds it. */
  function* free() {
    let line = 0
    for (const s of crew) {
      let n = 0
      for (const b of s.list) {
        if (b.fly || b === s.bearer || b.shown < 1) continue
        if (!n++) s.bend = [(r() - 0.5) * 16, 9 + r() * 9, (r() - 0.5) * 12, (r() - 0.5) * 26, -9 + r() * 14, 16 + r() * 16]
        b.fly = { state: WAIT, turn: line * 0.05 + n * 0.034, bend: s.bend, home: null, from: null, by: null, via: null, seat: null, next: null, start: 0, takes: 1, u: 0, off: [0, 0, 0], v: [0, 0, 0], speed: 0, lost: 0, sink: 0, size: b.size, small: 0, tone: TONES[Math.floor(b.luck * 3)] }
        s.away++
        yield b
      }
      if (n) line++
    }
  }
  /** So much room there is in this window. */
  function fit(wide, high, t) {
    if (Math.abs(wide - sky.wide) < 0.5 && Math.abs(high - sky.high) < 0.5) return
    sky.wide = wide
    sky.high = high
    if (word) fill(t)
  }
  /** Writes a word, or nothing at all. Whoever is up there already flies over to the new letters. */
  function write(text, t) {
    text = text.replace(/<3|❤️?/g, '♥').trim().replace(/\s+/g, ' ')
    if (text === word) return
    word = text
    right[0] = Math.cos(sky.yaw)
    right[1] = -Math.sin(sky.yaw)
    front[0] = Math.sin(sky.yaw)
    front[1] = Math.cos(sky.yaw)
    fill(t)
  }
  /** At the very beginning nobody has come out of the houses yet. Then the word waits for them. */
  function fill(t) {
    const seats = word ? spell(word) : [],
      need = seats.length - up.length - down.length,
      more = free()
    late = need > 0 && army.list.filter((b) => b.shown >= 1 && !b.fly && b !== b.squad.bearer && !b.squad.islet).length < need
    if (late) return
    while (up.length < seats.length) {
      const b = down.pop() ?? more.next().value
      if (!b) break
      b.fly.state = WAIT
      up.push(b)
    }
    while (up.length > seats.length) drop(up.splice(Math.floor(r() * up.length), 1)[0], t)
    const x = (b) => (b.x - sky.at[0]) * right[0] + (b.z - sky.at[2]) * right[1]
    up.map((b) => [x(b), b])
      .sort((p, q) => p[0] - q[0])
      .forEach(([side, b], i) => {
        b.fly.next = seats[i]
        b.fly.start = t + (b.air ? clamp((side + 30) / 60) * 0.55 + b.luck * 0.25 : b.fly.turn)
      })
  }
  function drop(b, t) {
    const f = b.fly
    if (!b.air) return land(b)
    f.state = DOWN
    f.next = null
    f.off.fill(0)
    f.v.fill(0)
    f.start = t + b.luck * 1.5
    f.sink = 4.4 + r() * 3.2
    down.push(b)
  }
  function land(b) {
    b.squad.away--
    b.size = b.fly.size
    b.fly = null
    if (!b.air) return
    b.air = false
    b.load = null
    b.glow = b.vx = b.vz = b.jump = 0
    b.hop = 1
  }

  // ---- One step ----------------------------------------------------------------------------------------------------
  /** Where a place in a letter is right now. The whole word moves like cloth in the wind. */
  function place([x, y], t, out) {
    const w = Math.sin(x * 0.13 - t * 1.1) * 1.2
    out[0] = sky.at[0] + right[0] * x + front[0] * w
    out[1] = sky.at[1] + y + Math.sin(t * 1.5 + x * 0.19) * 0.24
    out[2] = sky.at[2] + right[1] * x + front[1] * w
  }
  const end = [0, 0, 0],
    hand = { on: false, x: 0, y: 0, vx: 0, vy: 0 }
  /** How far beside the hand somebody is, and how far above it. */
  const beside = (b) => [(b.x - sky.at[0]) * right[0] + (b.z - sky.at[2]) * right[1] - hand.x, b.y + 0.7 - sky.at[1] - hand.y]
  /** Where a line from the eye goes through the plane of the letters. */
  function meet(eye, way) {
    const to = way[0] * front[0] + way[2] * front[1]
    if (to > -0.05) return null
    const far = ((sky.at[0] - eye[0]) * front[0] + (sky.at[2] - eye[2]) * front[1]) / to
    return [(eye[0] + way[0] * far - sky.at[0]) * right[0] + (eye[2] + way[2] * far - sky.at[2]) * right[1], eye[1] + way[1] * far - sky.at[1]]
  }
  /** Whether somebody points at the word. */
  const over = (eye, way) => {
    const p = up.length && way && meet(eye, way)
    return !!p && Math.abs(p[0]) < half[0] + 5 && Math.abs(p[1]) < half[1] + 5
  }
  /** Off to the next place: from the ground, or from another letter. */
  function go(b, f) {
    const { bend, off } = f
    f.from = [b.x - off[0], b.y - off[1], b.z - off[2]]
    if (b.air) {
      f.by = [(b.luck - 0.5) * 5, (r() - 0.5) * 7, 3 + r() * 9]
      f.via = [0, (r() - 0.5) * 5, 2 + r() * 5]
      f.takes = 0.85 + b.luck * 0.4
    } else {
      // Up out of the squad, around in a wide turn, and from the front into the letter.
      // Some leap over water right now. They land beside it.
      f.home = ground.closest(b.x, b.z)
      f.by = bend.slice(0, 3)
      f.via = bend.slice(3)
      f.takes = 1.9 + b.luck * 0.25
    }
    f.seat = f.next
    f.next = null
    f.state = WAY
    f.u = 0
    b.air = true
    b.load = f.tone
    b.stride = b.jump = 0
    b.squeeze = 1
    b.glow = 0.7
  }
  /** On the way, or in the letter, and always with some room for the wind and the hand. */
  function fly(b, f, dt, t, rush) {
    const { from, by, via, off, v } = f
    place(f.seat, t, end)
    let [x, y, z] = end
    if (f.u < 1) {
      f.u = Math.min(1, f.u + dt / f.takes)
      const e = smooth(0, 1, f.u),
        i = 1 - e,
        a = i * i * (i + 3 * e),
        c = e * e * (e + 3 * i),
        out = 3 * i * i * e,
        back = 3 * i * e * e
      x = from[0] * a + x * c + by[0] * out + via[0] * back
      y = from[1] * a + y * c + by[1] * out + via[1] * back
      z = from[2] * a + z * c + by[2] * out + via[2] * back
    } else {
      f.state = THERE
      there++
    }
    // The hand pushes them aside and takes them along, and then they swing back. After a click they drift first.
    f.lost = Math.max(0, f.lost - dt * 0.72)
    const pull = 46 * (1 - Math.min(1, f.lost * 1.6)) + 1,
      slow = 6.4 - f.lost * 2.6
    let ax = -pull * off[0] - slow * v[0],
      ay = -pull * off[1] - slow * v[1],
      az = -pull * off[2] - slow * v[2]
    if (hand.on) {
      const [side, high] = beside(b),
        d = Math.sqrt(side * side + high * high) + 0.001
      if (d < REACH) {
        const k = (1 - d / REACH) ** 1.5,
          out = (side / d) * k * 340 + hand.vx * k * 7,
          deep = k * 150 * (0.3 + rush) * (b.luck - 0.2)
        ax += out * right[0] + front[0] * deep
        az += out * right[1] + front[1] * deep
        ay += (high / d) * k * 340 + hand.vy * k * 7
      }
    }
    v[0] += ax * dt
    v[1] += ay * dt
    v[2] += az * dt
    for (let j = 0; j < 3; j++) off[j] += v[j] * dt
    x += off[0]
    y += off[1]
    z += off[2]
    f.speed = dt ? Math.sqrt((x - b.x) ** 2 + (y - b.y) ** 2 + (z - b.z) ** 2) / dt : 0
    b.x = x
    b.y = y
    b.z = z
  }
  /** With a parachute to where it came from. Returns whether it is there. */
  function sink(b, f, dt, t, now) {
    const g = ground.at(...f.home),
      floor = g === ground.NONE ? 0 : g,
      left = b.y - floor,
      step = f.sink * dt
    if (now || left <= step + 0.02) {
      ;[b.x, b.z] = f.home
      b.y = b.floor = floor
      return true
    }
    const k = Math.min(1, step / left)
    b.x += (f.home[0] - b.x) * k + Math.cos(t * 1.7 + b.luck * TAU) * 0.6 * dt
    b.z += (f.home[1] - b.z) * k
    b.y -= step
    b.glow *= Math.exp(-2 * dt)
    return false
  }
  /** `now` puts everybody into place at once, for a village that stands still. */
  function update(dt, t, { eye, way, yaw = 0, now = false }) {
    if (late) fill(t)
    if (!up.length && !down.length) return
    const p = way && meet(eye, way)
    if (p) {
      const k = hand.on && dt ? 1 - Math.exp(-18 * dt) : 0
      hand.vx += ((p[0] - hand.x) / (dt || 1) - hand.vx) * k
      hand.vy += ((p[1] - hand.y) / (dt || 1) - hand.vy) * k
      hand.x = p[0]
      hand.y = p[1]
    } else hand.vx = hand.vy = 0
    hand.on = !!p
    const rush = clamp(Math.hypot(hand.vx, hand.vy) / 60)
    there = 0
    /** They look at the visitor, and up there they are a little smaller. */
    const show = (b, f, small) => {
      f.small = clamp(small)
      b.size = f.size * (1 - (1 - SMALL) * f.small)
      b.dx = Math.sin(yaw)
      b.dz = Math.cos(yaw)
    }
    for (const b of up) {
      const f = b.fly
      if (f.next && (now || t >= f.start)) go(b, f)
      if (f.state === WAIT) continue
      if (now) {
        f.u = 1
        f.off.fill(0)
        f.v.fill(0)
      }
      fly(b, f, dt, t, rush)
      show(b, f, now ? 1 : f.small + dt)
    }
    for (let i = down.length - 1; i >= 0; i--) {
      const b = down[i],
        f = b.fly
      if (t < f.start && !now) continue
      show(b, f, f.small - dt * 0.4)
      if (!sink(b, f, dt, t, now)) continue
      down.splice(i, 1)
      land(b)
    }
  }
  /** Everybody close to the hand flies apart, and comes back. */
  function scatter() {
    if (!hand.on) return false
    let n = 0
    for (const b of up) {
      if (!b.air) continue
      const [x, y] = beside(b),
        d = Math.sqrt(x * x + y * y),
        k = (120 * (0.5 + b.luck)) / (1 + d * 0.1)
      if (d > 34) continue
      n++
      const { v } = b.fly,
        a = Math.atan2(y, x) + (r() - 0.5) * 1.3,
        side = Math.cos(a) * k,
        z = (r() - 0.3) * k * 0.8
      b.fly.lost = 1
      v[0] += side * right[0] + front[0] * z
      v[1] += Math.sin(a) * k
      v[2] += side * right[1] + front[1] * z
    }
    return n > 0
  }

  // ---- What they carry ---------------------------------------------------------------------------------------------
  function draw(sparks, t) {
    const LIGHT = { glow: 0.62, look: 0 },
      FIRE = { glow: 1, look: 0 },
      CLOTH = { look: 0, glow: 0.12 }
    for (const b of up) {
      if (!b.air) continue
      const f = b.fly
      sparks.box(b.x, b.y + tall(b) + brick[1] / 2 - 0.02, b.z, brick[0], brick[1], 0.36, f.tone, LIGHT)
      // Where nobody can stand one needs something to push with.
      const k = clamp(f.speed / 16, 0.18, 1)
      sparks.box(b.x, b.y - 0.1 - k * 0.42, b.z, 0.2, 0.2 + k * (0.6 + Math.sin(t * 40 + b.luck * 50) * 0.14), 0.2, k > 0.5 ? '#ffb45c' : '#ffd98a', FIRE)
    }
    for (const b of down) {
      const y = b.y + tall(b) + 0.95,
        color = Fl.signs.all[b.sign]?.color ?? '#ff9a72',
        lean = Math.cos(t * 1.7 + b.luck * TAU) * 0.2
      sparks.box(b.x + lean, y + 0.2, b.z, 1.02, 0.2, 0.9, color, CLOTH)
      sparks.box(b.x + lean, y + 0.02, b.z, 1.4, 0.2, 0.62, '#fff1cf', CLOTH)
      for (const s of [-0.5, 0.5]) sparks.box(b.x + lean * 0.5 + s * 0.72, y - 0.42, b.z, 0.05, 0.8, 0.05, '#fff6e2', CLOTH)
    }
  }
  return {
    sky, fit, write, update, scatter, draw, over, up, down,
    get word() {
      return word
    },
    /** How much of the word is there, from 0 to 1. */
    get part() {
      return up.length ? there / up.length : 0
    },
  }
}
