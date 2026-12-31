/**
 * Where the Bits go and what they do: stroll, run to work, carry, hammer and celebrate. It also draws everybody, the
 * army of world/army.js included.
 */
Fl.crowd = (kit, land, sheet, team) => {
  const { random, mix, clamp, TAU } = Fl.math
  const { gl } = kit
  const r = random(41)
  const SIZE = 0.041 // of one pixel of a Bit
  const open = land.all.filter((c) => c.free),
    roads = open.filter((c) => c.road)
  const height = (c) => (c.bridge ? 0.14 : c.y)
  const steps = (c) => {
    const list = []
    for (const [dx, dz] of land.near) {
      const n = land.tile(c.x + dx, c.z + dz)
      if (n?.free && Math.abs(height(n) - height(c)) < 0.62) list.push(n)
    }
    return list
  }
  for (const c of open) c.steps = steps(c)
  // Only places that are connected with the building site.
  const start = land.tile(1, -5)
  const joined = land.flow([start], (n, c) => n.free && Math.abs(height(n) - height(c)) < 0.62)
  const reach = (c) => joined[land.key(c.x, c.z)] >= 0
  const homes = roads.filter(reach)

  const bits = []
  function add(i, cell = r.pick(homes)) {
    const b = {
      i,
      who: team[i % team.length],
      x: cell.x + 0.5 + (r() - 0.5) * 0.7,
      z: cell.z + 0.5 + (r() - 0.5) * 0.7,
      y: height(cell),
      cell,
      next: null,
      yaw: r() * TAU,
      size: SIZE * (0.95 + r() * 0.1),
      off: [(r() - 0.5) * 0.62, (r() - 0.5) * 0.62],
      pace: 0.85 + r() * 0.4,
      phase: r() * TAU,
      wait: r() * 4,
      stride: 0,
      jump: 0,
      fall: 0,
      squeeze: 1,
      right: 0,
      angle: Math.PI / 2, // how far the paper has turned: the two ends are the two directions
      rear: false,
      glow: 0,
      shown: 1,
      near: 1, // 0 for somebody who stands in front of the lens
      mode: 'stroll',
      sign: 0,
      load: null,
    }
    bits.push(b)
    return b
  }

  /** Ways to a place: for each cell the number of steps that are left. */
  const ways = new Map()
  let avoid = null
  function way(name, cells, not) {
    const field = land.flow(cells, (n, c) => n.free && !not?.(n) && Math.abs(height(n) - height(c)) < 0.62)
    ways.set(name, field)
    return field
  }
  function choose(b) {
    const c = b.cell
    if (!c.steps?.length) return null
    if (b.way) {
      const field = ways.get(b.way)
      let best = null,
        low = field[land.key(c.x, c.z)]
      if (low === 0) return null
      // Somebody who starts in a place without a way takes the first step that leads to one.
      if (low < 0) low = 1e9
      const at = Math.floor(r() * c.steps.length)
      for (let i = 0; i < c.steps.length; i++) {
        const n = c.steps[(i + at) % c.steps.length],
          d = field[land.key(n.x, n.z)]
        if (d >= 0 && d < low) {
          low = d
          best = n
        }
      }
      return best
    }
    let best = null,
      score = -1
    for (const n of c.steps) {
      if (avoid?.(n) && r() > 0.02) continue
      const ahead = b.last ? (n.x - c.x) * (c.x - b.last.x) + (n.z - c.z) * (c.z - b.last.z) : 0
      const s = r() + ahead * 0.75 + (n.road ? 0.5 : 0) + (n === b.last ? -1 : 0)
      if (s > score) {
        score = s
        best = n
      }
    }
    return best
  }
  const face = (b, yaw, dt, speed = 9) => {
    const d = ((yaw - b.yaw + Math.PI * 3) % TAU) - Math.PI
    b.yaw += d * (1 - Math.exp(-speed * dt))
  }

  /** `then` runs when a Bit has arrived. */
  function sendTo(b, name, speed, then) {
    b.way = name
    b.mode = 'go'
    b.speed = speed
    b.then = then
    b.wait = 0
    b.next = null
  }
  function stroll(b) {
    b.way = null
    b.mode = 'stroll'
    b.load = null
    b.then = null
    b.wait = r() * 2
    b.next = null
  }

  function walk(b, dt, seconds) {
    if (b.wait > 0) {
      b.wait -= dt
      b.stride = mix(b.stride, 0, clamp(dt * 9))
      return
    }
    if (!b.next) {
      const n = choose(b)
      if (!n) {
        if (b.then) {
          const done = b.then
          b.then = null
          b.way = null
          done(b)
        } else b.wait = 1
        return
      }
      b.last = b.cell
      b.next = n
    }
    const speed = b.mode === 'go' ? b.speed : b.pace
    const spread = b.mode === 'go' ? 1 : 0.9
    const tx = b.next.x + 0.5 + b.off[0] * spread,
      tz = b.next.z + 0.5 + b.off[1] * spread
    const dx = tx - b.x,
      dz = tz - b.z,
      far = Math.hypot(dx, dz),
      go = speed * dt
    if (far <= go + 0.02) {
      b.x = tx
      b.z = tz
      b.cell = b.next
      b.next = null
      if (b.mode === 'stroll' && r() < 0.07) b.wait = 0.6 + r() * 3.4
    } else {
      b.x += (dx / far) * go
      b.z += (dz / far) * go
    }
    face(b, Math.atan2(dx, dz), dt, b.mode === 'go' ? 14 : 8)
    b.stride = mix(b.stride, 1, clamp(dt * 9))
    b.phase += dt * (3.4 + speed * 3.1)
    const y = height(b.next ?? b.cell)
    b.y = mix(b.y, y, clamp(dt * (y > b.y ? 13 : 8)))
    b.jump = Math.abs(Math.sin(b.phase)) * (0.035 + speed * 0.022)
    b.squeeze = 1 + Math.sin(b.phase * 2) * 0.03
  }

  let seconds = 0
  function update(dt) {
    seconds += dt
    for (const b of bits) {
      if (b.shown <= 0 && !b.fall) continue
      if (b.fall > 0) {
        // On the way down with a parachute.
        b.fall -= dt * (b.sink ?? 3.4)
        b.sway = Math.sin(seconds * 2 + b.i) * 0.12 * Math.min(1, b.fall)
        if (b.fall <= 0) {
          b.fall = 0
          b.sway = 0
          b.squeeze = 0.7
          b.landed?.(b)
        }
        continue
      }
      if (b.act) {
        b.act(b, dt, seconds)
        continue
      }
      if (b.mode === 'stroll' || b.mode === 'go') walk(b, dt, seconds)
      else if (b.mode === 'hammer') {
        const t = seconds * (5.5 + (b.i % 5) * 0.5) + b.i
        b.right = Math.max(0, Math.sin(t)) * 1.5 - 0.5
        b.jump = Math.max(0, Math.sin(t)) * 0.09
        b.squeeze = 1 - Math.max(0, -Math.sin(t)) * 0.06
        b.stride *= 0.9
        if (b.look) face(b, Math.atan2(b.look[0] - b.x, b.look[1] - b.z), dt)
      } else if (b.mode === 'cheer') {
        const t = seconds * (6.4 + (b.i % 7) * 0.35) + b.i * 1.7
        b.jump = Math.abs(Math.sin(t)) * (0.45 + (b.i % 3) * 0.16)
        b.squeeze = 1 + (Math.abs(Math.sin(t)) - 0.5) * 0.18
        b.right = -Math.abs(Math.sin(t)) * 1.7
        b.stride *= 0.9
        if (b.look) face(b, Math.atan2(b.look[0] - b.x, b.look[1] - b.z), dt)
      } else {
        const t = seconds * 1.7 + b.i
        b.squeeze = 1 + Math.sin(t) * 0.022
        b.jump = mix(b.jump, 0, clamp(dt * 8))
        b.right = mix(b.right, b.wave ? -2.3 + Math.sin(seconds * 9) * 0.35 : 0, clamp(dt * 7))
        b.stride *= 0.86
        if (b.look) face(b, Math.atan2(b.look[0] - b.x, b.look[1] - b.z), dt, 6)
      }
      if (b.hop > 0) {
        // Somebody touched it.
        b.hop -= dt * 2.1
        b.jump += Math.sin(clamp(1 - b.hop) * Math.PI) * 0.7
        b.squeeze = 1 + Math.sin(clamp(1 - b.hop) * Math.PI * 2) * 0.14
      } else if (b.mode === 'stroll' && b.wait > 0) {
        b.jump = mix(b.jump, 0, clamp(dt * 9))
        b.squeeze = 1 + Math.sin(seconds * 1.8 + b.i) * 0.022
      }
    }
  }

  // ---- Pictures ----------------------------------------------------------------------------------------------------
  const { pose, POSES } = Fl.bits,
    MOST = 4000,
    EACH = 12
  const data = new Float32Array(MOST * EACH),
    buffer = kit.buffer(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW),
    vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  for (const i of [0, 1, 2]) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, EACH * 4, i * 16)
    gl.vertexAttribDivisor(i, 1)
  }
  gl.bindVertexArray(null)
  const HALF = Math.PI / 2
  let count = 0
  /** Which picture of a Bit one sees, from what it does and from where one looks. */
  function poseOf(b, front, step) {
    // Raised arms swing up and down.
    const up = b.right < -2.3 || (b.right < -0.7 && b.right > -1.9)
    if (b.rear) return b.load || up ? pose.backUp : b.stride > 0.3 ? (step ? pose.backA : pose.backB) : pose.back
    if (b.load) return step || b.stride < 0.3 ? pose.loadA : pose.loadB
    if (b.stride > 0.3) return front ? (step ? pose.frontA : pose.frontB) : step ? pose.sideA : pose.sideB
    if (b.mode === 'hammer') return b.right > 0.15 ? pose.hit : pose.up
    if (up) return b.mode === 'cheer' ? pose.happy : pose.up
    const eyes = (seconds * 0.31 + (b.luck ?? b.i * 0.37)) % 1
    return eyes > 0.965 ? pose.blink : eyes > 0.3 && eyes < 0.42 ? pose.look : pose.stand
  }
  /** Writes down everybody who can be seen. `yaw` is where the camera stands, `eye` its exact place. */
  function pack(dt, yaw, eye, close, ...groups) {
    count = 0
    const ready = sheet.tall.length,
      here = Math.sin(yaw),
      there = Math.cos(yaw)
    for (const list of groups)
      for (const b of list) {
        if (count >= MOST) return
        const shown = b.shown
        if (shown <= 0 || b.i >= ready) continue
        // Nobody walks through the picture right in front of the lens.
        const free = !close || b.keep || Math.abs(b.x - eye[0]) + Math.abs(b.z - eye[2]) > close
        if (b.near !== 1 || !free) {
          const goal = free ? 1 : 0
          b.near = Math.abs(goal - b.near) < 0.01 ? goal : b.near + (goal - b.near) * Math.min(1, dt * 10)
          if (b.near < 0.02) continue
        }
        // Where it goes, as seen from here: to the side, and towards the camera. Whoever is in the army knows its
        // direction, the others have an angle.
        const alone = b.dx === undefined,
          side = alone ? Math.sin(b.yaw - yaw) : b.dx * there - b.dz * here,
          to = alone ? Math.cos(b.yaw - yaw) : b.dz * there + b.dx * here,
          moves = b.stride > 0.3,
          front = !moves || (to > 0.5 && Math.abs(side) < 0.8)
        const rear = moves || b.mode === 'hammer' || b.mode === 'troop' ? to < (b.rear ? -0.3 : -0.5) : false
        if (Math.abs(side) > 0.25) b.toRight = side > 0
        // Paper has two sides: to show the other one it turns around once.
        const goal = rear !== b.rear ? 0 : b.toRight === false ? -HALF : HALF,
          way = goal - b.angle,
          go = dt * 13
        b.angle = Math.abs(way) <= go ? goal : b.angle + Math.sign(way) * go
        if (rear !== b.rear && b.angle === 0) b.rear = rear
        const flat = b.angle === HALF ? 1 : b.angle === -HALF ? -1 : Math.sin(b.angle),
          swing = b.stride > 0 ? Math.sin(b.phase) : 0,
          o = count++ * EACH
        data[o] = b.x + (b.sway ?? 0)
        data[o + 1] = b.y + b.fall
        data[o + 2] = b.z
        data[o + 3] = b.size * shown * b.near
        data[o + 4] = (b.i % team.length) * POSES + poseOf(b, front, swing > 0)
        data[o + 5] = Math.abs(flat) < 0.07 ? 0.07 : flat
        data[o + 6] = b.squeeze
        data[o + 7] = swing * 0.07 * b.stride + (b.sway ?? 0) * 0.8
        data[o + 8] = b.jump
        data[o + 9] = b.glow
      }
  }
  let sent = -1
  function send() {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    if (count) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * EACH)
    sent = count
  }
  function draw({ shade, program, sun, lamps, camera, soft }) {
    if (shade || sent < 0) send()
    if (!sent) return
    program.use()
    if (shade) {
      // The shadow is the one of the whole figure, wherever the sun stands.
      const l = Math.hypot(sun[0], sun[2]) || 1
      program.set({ uFace: [sun[2] / l, -sun[0] / l, 0, 1], uUp: [0, 1, 0] })
    } else {
      lamps(program)
      const v = Fl.math.unit(Fl.math.sub(camera.eye, camera.at)),
        l = Math.hypot(v[0], v[2]) || 1,
        right = [v[2] / l, 0, -v[0] / l],
        up = Fl.math.cross(v, right),
        // Upright as long as that looks right, and further above it lies down more and more.
        lie = Fl.math.smooth(0.5, 0.95, v[1]),
        top = Fl.math.unit(Fl.math.mix3([0, 1, 0], up, lie))
      program.set({ uFace: [right[0], right[2], 0, 1 / Math.max(0.72, Fl.math.dot(top, up))], uUp: top })
    }
    program.bind('uSheet', 2, sheet.tex)
    gl.bindVertexArray(vao)
    if (soft) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, sent)
    if (soft) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
    gl.bindVertexArray(null)
    if (!shade) sent = -1
  }
  const tall = (b) => (sheet.tall[b.i % team.length] ?? 20) * b.size * b.shown

  return {
    bits, add, update, pack, draw, way, ways, send: sendTo, stroll, face, tall, homes, open, height, SIZE,
    get count() {
      return count
    },
    /** Places where nobody strolls for now. */
    set avoid(f) {
      avoid = f
    },
    get seconds() {
      return seconds
    },
  }
}
