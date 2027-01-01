/** Models made of boxes, and how they get to the graphics card. */
Fl.boxes = (() => {
  const { rgb, turn, spin } = Fl.math
  /** What a surface looks like. The numbers are the ones in the shader. */
  const looks = {
    plain: 0, grass: 1, planks: 2, stone: 3, leaves: 4, tiles: 5, rock: 6, snow: 7, screen: 8, water: 9, fall: 10,
    star: 11, flat: 12,
  }
  const colors = new Map()
  const color = (hex) => {
    let c = colors.get(hex)
    if (!c) colors.set(hex, (c = rgb(hex).map((v) => Math.round(v * 255))))
    return c
  }

  /** `seam` says on which sides a box goes on in the next one, so that no edge is seen there: x-, x+, z-, z+. */
  const seams = [1, 2, 4, 8]

  /** How a brick lies around before it has its place: on the ground, or turning slowly in space. */
  const lies = { ground: 1, space: 2 }

  /**
   * A list of boxes with a pen: x and z are the middle, y is the floor of the box. `at` moves, scales and turns
   * everything that is drawn inside, so that a house can stand anywhere.
   */
  function model() {
    const list = []
    let pen = { x: 0, y: 0, z: 0, s: 1, angle: 0, group: 0 }
    const m = {
      list,
      box(x, y, z, w, h, d, hex, look = 'plain', more = {}) {
        const { s, angle, group } = pen,
          c = Math.cos(angle),
          n = Math.sin(angle)
        // Quarter turns keep the box straight: only its sides change places.
        const quarter = Math.round(angle / (Math.PI / 2)),
          straight = Math.abs(angle - (quarter * Math.PI) / 2) < 1e-4,
          swap = straight && quarter & 1
        let t = more.turn
        if (!straight) t = t ? spin(turn([0, 1, 0], angle), t) : turn([0, 1, 0], angle)
        else if (t && quarter) t = spin(turn([0, 1, 0], angle), t)
        const cx = pen.x + (c * x + n * z) * s,
          cz = pen.z + (c * z - n * x) * s,
          keep = swap && !(more.turn && quarter)
        const b = {
          x: cx,
          y: pen.y + (y + h / 2) * s,
          z: cz,
          w: (keep ? d : w) * s,
          h: h * s,
          d: (keep ? w : d) * s,
          hex,
          look: looks[look],
          glow: more.glow ?? 0,
          night: more.night ?? 0,
          shine: more.shine ?? (look === 'plain' || look === 'tiles' ? 0.5 : 0.25),
          wind: more.wind ?? 0,
          group: more.group ?? group,
          turn: t,
          seam: more.seam ?? 0,
        }
        if (more.air) b.air = 1
        // A quarter turn also turns the sides on which the box goes on.
        if (b.seam && straight) for (let q = ((quarter % 4) + 4) % 4; q > 0; q--) b.seam = ((b.seam & 1) << 3) | ((b.seam & 2) << 1) | ((b.seam & 4) >> 2) | ((b.seam & 8) >> 2)
        list.push(b)
        return b
      },
      /** Draws with another place, size, direction or group. */
      at({ x = 0, y = 0, z = 0, s = 1, angle = 0, group }, draw) {
        const old = pen,
          c = Math.cos(old.angle),
          n = Math.sin(old.angle)
        pen = {
          x: old.x + (c * x + n * z) * old.s,
          y: old.y + y * old.s,
          z: old.z + (c * z - n * x) * old.s,
          s: old.s * s,
          angle: old.angle + angle,
          group: group ?? old.group,
        }
        draw(m)
        pen = old
        return m
      },
      get pen() {
        return pen
      },
      /** A round shape out of rows of small cubes. */
      disc(x, y, z, r, h, hex, look, more = {}) {
        const cell = (more.cell ?? 0.25) * api.coarse,
          rows = Math.max(1, Math.round((r * 2) / cell)),
          step = (r * 2) / rows
        for (let i = 0; i < rows; i++) {
          const v = -r + (i + 0.5) * step,
            half = Math.round(Math.sqrt(Math.max(r * r - v * v, 0)) / step) * step
          if (half > 0) m.box(x, y, z + v, half * 2, h, step * 1.001, hex, look, { ...more, seam: (i ? 4 : 0) | (i < rows - 1 ? 8 : 0) })
        }
      },
      /** A ball; `paint(x, y, z)` can give each cube a color of its own. */
      ball(x, y, z, r, hex, look, more = {}) {
        const cell = (more.cell ?? 0.34) * api.coarse,
          n = Math.round((r * 2) / cell),
          step = (r * 2) / n,
          squash = more.squash ?? 1
        for (let j = 0; j < n; j++)
          for (let k = 0; k < n; k++) {
            const v = -r + (j + 0.5) * step,
              w = -r + (k + 0.5) * step,
              left = r * r - v * v - w * w
            if (left <= 0) continue
            const half = Math.round(Math.sqrt(left) / step) * step
            if (!half) continue
            if (!more.paint) {
              m.box(x, y + (v - step / 2) * squash, z + w, half * 2, step * squash * 1.001, step * 1.001, hex, look, more)
              continue
            }
            const cells = Math.round((half * 2) / step)
            for (let i = 0; i < cells; ) {
              const c = more.paint(-half + (i + 0.5) * step, v, w)
              let e = i + 1
              while (e < cells && more.paint(-half + (e + 0.5) * step, v, w) === c) e++
              // Only what can be seen from outside.
              if (c)
                m.box(
                  x - half + ((i + e) / 2) * step,
                  y + (v - step / 2) * squash,
                  z + w,
                  (e - i) * step,
                  step * squash * 1.001,
                  step * 1.001,
                  c,
                  look,
                  more,
                )
              i = e
            }
          }
      },
      /**
       * Any body out of small cubes. `inside(x, y, z)` says what belongs to it, and `paint(x, y, z, up)` gives a cube its
       * color; `up` is whether nothing is above it. Only the cubes that can be seen are made, and neighbors with the
       * same color become one box.
       */
      solid(lo, hi, cell, inside, paint, look, more = {}) {
        const [nx, ny, nz] = hi.map((v, i) => Math.ceil((v - lo[i]) / cell - 1e-6) + 2),
          full = new Uint8Array(nx * ny * nz),
          at = (i, j, k) => i + nx * (j + ny * k),
          // The outermost cells stay empty, so that each one has neighbors.
          place = (i, axis) => lo[axis] + (i - 0.5) * cell
        for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) if (inside(place(i, 0), place(j, 1), place(k, 2))) full[at(i, j, k)] = 1
        for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) {
          let from = 0,
            hex = null,
            kind = look
          const close = (i) => {
            if (from && hex) m.box((place(from, 0) + place(i - 1, 0)) / 2, place(j, 1) - cell / 2, place(k, 2), (i - from) * cell, cell * 1.001, cell * 1.001, hex, kind, more)
            from = 0
            hex = null
          }
          for (let i = 1; i < nx; i++) {
            const o = at(i, j, k)
            if (!full[o]) {
              close(i)
              continue
            }
            const deep = full[o - 1] && full[o + 1] && full[o - nx] && full[o + nx] && full[o - nx * ny] && full[o + nx * ny]
            let c = deep ? null : paint(place(i, 0), place(j, 1), place(k, 2), !full[o + nx]),
              l = look
            if (c && typeof c !== 'string') [c, l] = c
            if (from && c && hex && (c !== hex || l !== kind)) close(i)
            if (!from) from = i
            if (!hex && c) {
              hex = c
              kind = l
            }
          }
        }
      },
      /** Round things that grow into each other. `balls` are x, y, z, radius and radius upwards. */
      blob(balls, paint, look, more = {}) {
        const lo = [1e9, 1e9, 1e9],
          hi = [-1e9, -1e9, -1e9]
        for (const [x, y, z, r, up = r] of balls)
          [[x, r], [y, up], [z, r]].forEach(([v, k], i) => {
            lo[i] = Math.min(lo[i], v - k)
            hi[i] = Math.max(hi[i], v + k)
          })
        m.solid(lo, hi, (more.cell ?? 0.34) * api.coarse, (x, y, z) => balls.some(([a, b, c, r, up = r]) => ((x - a) / r) ** 2 + ((y - b) / up) ** 2 + ((z - c) / r) ** 2 <= 1), paint, look, more)
      },
    }
    return m
  }

  const BYTES = 64
  function pack(list, view, from = 0) {
    const f = new Float32Array(view.buffer, view.byteOffset),
      u = new Uint8Array(view.buffer, view.byteOffset),
      s = new Int16Array(view.buffer, view.byteOffset)
    let i = from * 16
    for (const b of list) {
      f[i] = b.x
      f[i + 1] = b.y
      f[i + 2] = b.z
      f[i + 3] = b.start ?? 0
      f[i + 4] = b.w / 2
      f[i + 5] = b.h / 2
      f[i + 6] = b.d / 2
      f[i + 7] = b.group ?? 0
      const c = color(b.hex),
        k = i * 4 + 32
      u[k] = c[0]
      u[k + 1] = c[1]
      u[k + 2] = c[2]
      u[k + 3] = (b.seam ?? 0) | ((b.lies ?? 0) << 4)
      u[k + 4] = b.night ? 128 + Math.min(b.night, 1) * 127 : Math.min(b.glow ?? 0, 1) * 127
      u[k + 5] = b.look ?? 0
      u[k + 6] = (b.shine ?? 0.4) * 255
      u[k + 7] = (b.wind ?? 0) * 255
      const t = b.turn,
        q = i * 2 + 20
      s[q] = t ? t[0] * 32767 : 0
      s[q + 1] = t ? t[1] * 32767 : 0
      s[q + 2] = t ? t[2] * 32767 : 0
      s[q + 3] = t ? t[3] * 32767 : 32767
      const p = b.from
      f[i + 12] = p ? p[0] : 0
      f[i + 13] = p ? p[1] : 0
      f[i + 14] = p ? p[2] : 0
      f[i + 15] = p ? (b.needs ?? 0.8) : 0
      i += 16
    }
  }
  function attributes(gl, offset = 0) {
    for (const [slot, size, type, norm, at] of [
      [0, 4, gl.FLOAT, false, 0],
      [1, 4, gl.FLOAT, false, 16],
      [2, 4, gl.UNSIGNED_BYTE, true, 32],
      [3, 4, gl.UNSIGNED_BYTE, true, 36],
      [4, 4, gl.SHORT, true, 40],
      [5, 4, gl.FLOAT, false, 48],
    ]) {
      gl.enableVertexAttribArray(slot)
      gl.vertexAttribPointer(slot, size, type, norm, BYTES, offset + at)
      gl.vertexAttribDivisor(slot, 1)
    }
  }

  /** Boxes that stay as they are. They lie in tiles, so that only the ones in the picture are drawn. */
  function batch(kit, list, { tile = 13, arc = 5, turns = 1, waits = false } = {}) {
    const { gl } = kit
    const tiles = new Map()
    for (const b of list) {
      const key = b.group ? 'g' + b.group : Math.floor(b.x / tile) + ':' + Math.floor(b.z / tile)
      if (!tiles.has(key)) tiles.set(key, [])
      tiles.get(key).push(b)
    }
    const data = new DataView(new ArrayBuffer(list.length * BYTES)),
      parts = []
    let first = 0
    for (const boxes of tiles.values()) {
      // From the top down, because one always looks from above: then little is painted twice.
      boxes.sort((a, b) => b.y + b.h / 2 - a.y - a.h / 2)
      pack(boxes, data, first)
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9]
      for (const b of boxes) {
        const r = b.turn ? Math.hypot(b.w, b.h, b.d) / 2 : 0
        ;[b.x, b.y, b.z].forEach((v, i) => {
          const half = r || [b.w, b.h, b.d][i] / 2
          // Where it waits belongs to the picture as well.
          const other = waits && b.needs > 0 ? b.from[i] : v
          lo[i] = Math.min(lo[i], v - half, other - half)
          hi[i] = Math.max(hi[i], v + half, other + half)
        })
      }
      parts.push({
        first,
        count: boxes.length,
        group: boxes[0].group ?? 0,
        middle: lo.map((v, i) => (v + hi[i]) / 2),
        radius: Math.hypot(...lo.map((v, i) => hi[i] - v)) / 2 + 0.6,
      })
      first += boxes.length
    }
    const buffer = kit.buffer(gl.ARRAY_BUFFER, data)
    for (const p of parts) {
      p.vao = gl.createVertexArray()
      gl.bindVertexArray(p.vao)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      attributes(gl, p.first * BYTES)
    }
    gl.bindVertexArray(null)
    return {
      parts,
      count: list.length,
      clock: 1e6,
      arc,
      turns,
      waits,
      shown: true,
      free() {
        gl.deleteBuffer(buffer)
        for (const p of parts) gl.deleteVertexArray(p.vao)
      },
    }
  }

  /**
   * Boxes that move on their own: what Bits carry, birds, confetti. They are written straight into the memory that
   * goes to the graphics card, again for each picture.
   */
  function stream(kit, most) {
    const { gl } = kit,
      data = new DataView(new ArrayBuffer(most * BYTES)),
      f = new Float32Array(data.buffer),
      u = new Uint8Array(data.buffer),
      s = new Int16Array(data.buffer),
      buffer = kit.buffer(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW),
      vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    attributes(gl)
    gl.bindVertexArray(null)
    const part = { vao, count: 0, group: 0, middle: [0, 0, 0], radius: 1e6 }
    return {
      parts: [part],
      clock: 1e6,
      arc: 0,
      turns: 0,
      shown: true,
      begin() {
        part.count = 0
      },
      box(x, y, z, w, h, d, hex, look, glow, shine, turn) {
        if (part.count >= most) return
        const i = part.count++ * 16,
          k = i * 4 + 32,
          q = i * 2 + 20,
          c = color(hex)
        f[i] = x
        f[i + 1] = y
        f[i + 2] = z
        f[i + 4] = w / 2
        f[i + 5] = h / 2
        f[i + 6] = d / 2
        u[k] = c[0]
        u[k + 1] = c[1]
        u[k + 2] = c[2]
        u[k + 4] = Math.min(glow, 1) * 127
        u[k + 5] = look
        u[k + 6] = shine * 255
        s[q] = turn ? turn[0] * 32767 : 0
        s[q + 1] = turn ? turn[1] * 32767 : 0
        s[q + 2] = turn ? turn[2] * 32767 : 0
        s[q + 3] = turn ? turn[3] * 32767 : 32767
      },
      send() {
        if (!part.count) return
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, part.count * BYTES)
      },
    }
  }
  /** `coarse` makes all round things out of bigger cubes, for phones. */
  const api = { model, batch, stream, looks, seams, lies, coarse: 1 }
  return api
})()
