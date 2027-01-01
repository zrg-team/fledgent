/**
 * Who works on a planet: seven or eight flat Bits, like figures of paper. Before there is order they argue, wait or
 * sleep. When the wave has passed them they hop to the place where they are needed, and back again when it goes back.
 */
Fl.crew = (kit, sheet) => {
  const { mix, clamp, smooth, ease } = Fl.math
  const { gl } = kit
  const { pose, POSES } = Fl.bits
  const SIZE = 0.06, // of one pixel of a figure
    EACH = 12,
    HALF = Math.PI / 2
  let born = 0

  /** The same figure can only be at one place, so everybody gets the next one from the sheet. */
  function group(plan) {
    const { heart, top, crew } = plan
    const ground = (x, z, y) => (Math.abs(y - top(x, z)) < 0.5 ? (a, b) => top(a, b) : () => y)
    /** What somebody does before or after, with everything that it needs for that. */
    const state = (s, more) => {
      const { at, act, look = 0, path, load, ...rest } = { ...s, ...more }
      return { at: path && !more?.at ? [path[0][0], at[1], path[0][1]] : at, act, look, path: act === 'walk' || act === 'carry' ? path : null, load: act === 'carry' ? load : null, floor: ground(at[0], at[2], at[1]), ...rest }
    }
    const bits = crew.map((c) => {
      const { then, sign, ...first } = c,
        before = state(first),
        after = state(first, then),
        i = born++
      return {
        i, sign, before, after,
        is: before,
        far: [before, after].map((s) => Math.hypot(s.at[0] - heart[0], s.at[1] - heart[1], s.at[2] - heart[2]) + 1),
        luck: (i * 0.618) % 1,
        x: before.at[0], y: before.at[1], z: before.at[2],
        from: null, way: 1, side: 1, angle: HALF, stride: 0, jump: 0, squeeze: 1, lean: 0, pose: pose.stand, load: null, hop: 0, shown: 0, glow: 0, mood: 0,
      }
    })
    const data = new Float32Array(bits.length * EACH),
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

    /** There and back on a short way, with a rest at both ends. */
    function stroll(b, s, t, dt) {
      const [a, c] = s.path,
        long = Math.hypot(c[0] - a[0], c[1] - a[1]),
        pace = 1.15 + b.luck * 0.5,
        go = long / pace,
        rest = 0.7 + b.luck * 1.6,
        k = (t + b.luck * 30) % (2 * (go + rest)),
        out = k < go + rest,
        u = clamp((out ? k : k - go - rest) / go),
        w = out ? u : 1 - u,
        x = mix(a[0], c[0], w),
        z = mix(a[1], c[1], w),
        moves = u < 1
      b.x = x
      b.z = z
      b.y = ease(b.y, s.floor(x, z), 12, dt || 1)
      if (moves && Math.abs(c[0] - a[0]) > 0.2) b.side = (out ? 1 : -1) * Math.sign(c[0] - a[0])
      b.stride = moves ? 1 : 0
      const step = Math.sin(t * 9 + b.i)
      b.jump = moves ? Math.abs(step) * 0.07 : 0
      b.lean = moves ? step * 0.05 : 0
      // It brings something, and comes back for more.
      b.load = s.load && (out || !moves) ? s.load : null
      b.pose = b.load ? (moves && step > 0 ? pose.loadB : pose.loadA) : moves ? (step > 0 ? pose.sideA : pose.sideB) : pose.stand
    }
    const blink = (b, t) => (t * 0.31 + b.luck) % 1 > 0.965
    /** What somebody does who stays where they are. */
    const acts = {
      stand(b, t) {
        const eyes = (t * 0.23 + b.luck) % 1
        b.pose = blink(b, t) ? pose.blink : eyes > 0.3 && eyes < 0.5 ? pose.look : pose.stand
      },
      read(b, t) {
        b.pose = blink(b, t) ? pose.blink : (t * 0.17 + b.luck) % 1 < 0.8 ? pose.look : pose.stand
        b.lean = Math.sin(t * 0.8 + b.i) * 0.02
      },
      /** Both are right, and each says it with the arms. */
      argue(b, t) {
        const on = Math.sin(t * 0.85 + (b.side > 0 ? 0 : Math.PI)) > -0.15,
          beat = Math.sin(t * 7.5 + b.i)
        b.pose = on && beat > -0.2 ? pose.up : pose.look
        b.jump = on ? Math.max(0, beat) * 0.16 : 0
        b.lean = on ? beat * 0.05 : 0
      },
      hammer(b, t) {
        const beat = Math.sin(t * (5 + b.luck) + b.i)
        b.pose = beat > 0.1 ? pose.hit : pose.up
        b.jump = Math.max(0, beat) * 0.08
        b.squeeze = 1 - Math.max(0, -beat) * 0.05
      },
      ask(b, t) {
        const k = (t * 0.3 + b.luck) % 1
        b.pose = k < 0.42 ? pose.up : blink(b, t) ? pose.blink : k < 0.7 ? pose.look : pose.stand
        b.jump = k < 0.42 ? Math.abs(Math.sin(k * 36)) * 0.08 : 0
        if (k > 0.72) b.side = k > 0.86 ? 1 : -1
      },
      sleep(b, t) {
        b.pose = pose.blink
        b.squeeze = 0.95 + Math.sin(t * 1.4 + b.i) * 0.045
        b.lean = 0.07 * (b.i & 1 ? 1 : -1)
      },
      cheer(b, t) {
        const k = (t * 0.21 + b.luck) % 1,
          hop = Math.abs(Math.sin(t * 6.2 + b.i))
        b.pose = k < 0.55 || b.mood > t ? pose.happy : pose.stand
        b.jump = k < 0.55 || b.mood > t ? hop * 0.5 : 0
        b.squeeze = k < 0.55 ? 1 + (hop - 0.5) * 0.14 : 1
      },
      wave(b, t) {
        const k = (t * 0.26 + b.luck) % 1
        b.pose = k < 0.46 ? (Math.sin(t * 8) > 0 ? pose.up : pose.look) : blink(b, t) ? pose.blink : pose.stand
      },
    }

    let count = 0
    const api = {
      bits,
      get count() {
        return count
      },
      /** `far` is how far the wave has come. With `now` nobody is on their way. */
      update(t, dt, far, now) {
        for (const b of bits) {
          const goal = far > b.far[b.is === b.before ? 0 : 1] ? b.after : b.before
          if (goal !== b.is) {
            b.is = goal
            b.from = [b.x, b.y, b.z]
            b.way = now ? 1 : 0
            b.long = Math.hypot(goal.at[0] - b.x, goal.at[1] - b.y, goal.at[2] - b.z)
          }
          const s = b.is
          b.stride = b.lean = b.jump = 0
          b.squeeze = 1
          b.load = null
          if (b.way < 1) {
            // One big hop, and everybody is glad about it.
            b.way = Math.min(1, b.way + dt / (0.5 + b.long * 0.055))
            const k = smooth(0, 1, b.way),
              [x, y, z] = s.at
            if (Math.abs(x - b.from[0]) > 0.4) b.side = Math.sign(x - b.from[0])
            b.x = mix(b.from[0], x, k)
            b.z = mix(b.from[2], z, k)
            b.y = mix(b.from[1], s.path ? s.floor(x, z) : y, k)
            b.jump = Math.sin(b.way * Math.PI) * (1.3 + b.long * 0.16)
            b.pose = s === b.after ? pose.happy : pose.up
            if (b.way >= 1) b.mood = t + 1.6
            continue
          }
          if (s.path) stroll(b, s, t, dt)
          else {
            b.x = s.at[0]
            b.y = s.at[1]
            b.z = s.at[2]
            if (s.look) b.side = s.look
            ;(acts[s.act] ?? acts.stand)(b, t)
            if (b.squeeze === 1) b.squeeze = 1 + Math.sin(t * 1.7 + b.i) * 0.02
          }
          if (b.hop > 0) {
            // Somebody touched it, or it has something to say.
            b.hop = Math.max(0, b.hop - dt * 2.3)
            b.jump += Math.sin((1 - b.hop) * Math.PI) * 0.8
            b.squeeze *= 1 + Math.sin((1 - b.hop) * Math.PI * 2) * 0.12
          }
        }
      },
      /** Writes down who can be seen. `shown` is for the moment when they arrive. */
      pack(dt, shown = 1) {
        count = 0
        const ready = sheet.tall.length
        for (const b of bits) {
          if (b.i >= ready) continue
          b.shown = Math.min(1, b.shown + dt * 3)
          // Paper has two sides: to show the other one it turns around once.
          const goal = b.side < 0 ? -HALF : HALF,
            left = goal - b.angle,
            go = (dt || 1) * 13
          b.angle = Math.abs(left) <= go ? goal : b.angle + Math.sign(left) * go
          const flat = Math.sin(b.angle),
            o = count++ * EACH
          data[o] = b.x
          data[o + 1] = b.y
          data[o + 2] = b.z
          data[o + 3] = SIZE * shown * b.shown
          data[o + 4] = b.i * POSES + b.pose
          data[o + 5] = Math.abs(flat) < 0.07 ? 0.07 : flat
          data[o + 6] = b.squeeze
          data[o + 7] = b.lean
          data[o + 8] = b.jump
          data[o + 9] = b.glow
        }
        if (!count) return
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * EACH)
      },
      draw({ shade, program, sun, camera, soft, stand }) {
        program.use()
        if (shade) {
          // The shadow is the one of the whole figure, wherever the light comes from.
          const l = Math.hypot(sun[0], sun[2]) || 1
          program.set({ uFace: [sun[2] / l, -sun[0] / l, 0, 1], uUp: [0, 1, 0] })
        } else {
          const { unit, sub, cross, dot, mix3 } = Fl.math,
            v = unit(sub(camera.eye, camera.at)),
            l = Math.hypot(v[0], v[2]) || 1,
            right = [v[2] / l, 0, -v[0] / l],
            up = cross(v, right),
            // Upright as long as that looks right, and further above it lies down more and more.
            best = unit(mix3([0, 1, 0], up, smooth(0.5, 0.95, v[1])))
          program.set({ uFace: [right[0], right[2], 0, 1 / Math.max(0.72, dot(best, up))], uUp: best })
        }
        stand(program)
        program.bind('uSheet', 2, sheet.tex)
        gl.bindVertexArray(vao)
        if (soft) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count)
        if (soft) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
        gl.bindVertexArray(null)
      },
      /** The place above the head of somebody, on the planet. */
      head: (b, more = 0.3) => [b.x, b.y + b.jump + (sheet.tall[b.i] ?? 22) * SIZE + more, b.z],
    }
    return api
  }
  return { group, SIZE }
}
