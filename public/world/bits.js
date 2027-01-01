/**
 * The Bits: the flat pixel figures of the app, standing on the planets like figures of paper. Each one gets a row of
 * poses in one big picture, so that the graphics card can draw thousands of them with a single call.
 */
Fl.bits = (() => {
  const W = 28,
    CELL = 32,
    POSES = 16,
    ROW = 64 // cells in a row of the picture
  // What each pose is for. `A` and `B` are the two steps of a march.
  const pose = {
    stand: 0, blink: 1, up: 2, sideA: 3, sideB: 4, loadA: 5, loadB: 6, frontA: 7, frontB: 8, hit: 9, happy: 10, back: 11,
    backA: 12, backB: 13, backUp: 14, look: 15,
  }

  function pixels(text) {
    const grid = new Uint8Array(W * W)
    if (!text) return grid
    const bytes = atob(text)
    for (let i = 0, k = 0; i < bytes.length; i += 2) {
      const c = bytes.charCodeAt(i),
        n = bytes.charCodeAt(i + 1)
      grid.fill(c, k, k + n)
      k += n
    }
    return grid
  }
  /** The stretches of pixels in a row. */
  function runs(grid, y) {
    const list = []
    for (let x = 0; x < W; ) {
      if (!grid[y * W + x]) {
        x++
        continue
      }
      const from = x
      while (x < W && grid[y * W + x]) x++
      list.push([from, x])
    }
    return list
  }
  const most = (count) => Number(Object.entries(count).sort((p, q) => q[1] - p[1])[0]?.[0] ?? 0)
  /** From behind, one sees fur and cloth, and no face or buttons. */
  function behind(grid) {
    const back = new Uint8Array(grid)
    for (let y = 0; y < W; y++)
      for (const [a, b] of runs(grid, y)) {
        const count = {}
        for (let x = a; x < b; x++) count[grid[y * W + x]] = (count[grid[y * W + x]] ?? 0) + (x < a + 3 || x >= b - 3 ? 1.6 : 1)
        if (b - a > 6) back.fill(most(count), y * W + a + 2, y * W + b - 2)
      }
    return back
  }

  /** All poses of one figure, side by side: numbers of colors, 0 is nothing. */
  function poses(bit) {
    const part = {}
    for (const k of ['back', 'base', 'eyes', 'glasses', 'face', 'hat', 'left', 'right']) part[k] = bit[k] ? pixels(bit[k]) : null
    const colors = bit.pal.match(/.{6}/g).map((c) => [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16))),
      light = (c) => colors[c - 1][0] * 0.3 + colors[c - 1][1] * 0.6 + colors[c - 1][2] * 0.1
    const { base } = part
    // Feet are where the lowest rows fall into two pieces. Whoever has none gets two small ones to march with.
    let feet = W
    for (let y = W - 1; y > W - 4; y--) {
      const r = runs(base, y)
      if (r.length === 2 && r[0][1] <= 14 && r[1][0] >= 14) feet = y
      else if (r.length) break
    }
    const own = feet < W,
      down = own ? 2 : 0,
      count = {}
    for (const c of base) if (c) count[c] = (count[c] ?? 0) + 1
    const main = most(count)
    let low = W - 1
    while (low > 0 && !runs(base, low).length) low--
    const [left, right] = [runs(base, low)[0][0], runs(base, low).at(-1)[1]]
    let middle = [left, right]
    for (const [a, b] of runs(base, 20)) if (b - a > 6) middle = [a, b]
    let top = W
    for (const g of [base, part.hat]) if (g) for (let k = 0; k < g.length; k++) if (g[k]) {
      top = Math.min(top, Math.floor(k / W))
      break
    }

    // Closed eyes are one line.
    let shut = null
    if (part.eyes) {
      shut = new Uint8Array(W * W)
      let dark = 0
      for (const c of part.eyes) if (c && (!dark || light(c) < light(dark))) dark = c
      for (let x = 0; x < W; x++) {
        const rows = []
        for (let y = 0; y < W; y++) if (part.eyes[y * W + x]) rows.push(y)
        if (rows.length) shut[Math.round((rows[0] + rows.at(-1)) / 2) * W + x] = dark
      }
    }
    // The tool on its side, as after a blow.
    let blow = null
    if (part.right) {
      blow = new Uint8Array(W * W)
      let gy = 0,
        gx = 0
      for (let k = 0; k < part.right.length; k++) if (part.right[k]) {
        gy = Math.floor(k / W)
        gx = k % W
      }
      for (let k = 0; k < part.right.length; k++) {
        if (!part.right[k]) continue
        const x = gx - 1 + (gy - Math.floor(k / W)),
          y = gy - 1 + ((k % W) - gx)
        if (x >= 0 && x < W && y >= 0 && y < W) blow[y * W + x] = part.right[k]
      }
    }
    const fur = behind(base),
      cap = part.hat && behind(part.hat)
    const all = new Uint8Array(CELL * CELL * POSES)
    let at = 0
    const put = (x, y, c) => {
      if (x >= 0 && x < CELL && y >= 0 && y < CELL) all[y * CELL * POSES + at * CELL + x] = c
    }
    const stamp = (grid, dx = 0, dy = 0, keep) => {
      if (!grid) return
      for (let k = 0; k < grid.length; k++) {
        const c = grid[k]
        if (!c) continue
        const x = k % W,
          y = Math.floor(k / W)
        if (!keep || keep(x, y)) put(x + 2 + dx, y + 1 + down + dy, c)
      }
    }
    /** `step`: 0 stands, 1 and 2 lift one foot each. */
    const walk = (grid, step) => {
      if (own) {
        stamp(grid, 0, step === 1 ? -1 : 0, (x, y) => y >= feet && x < 14)
        stamp(grid, 0, step === 2 ? -1 : 0, (x, y) => y >= feet && x >= 14)
      } else
        for (const [x, up] of [[left, step === 1], [right - 3, step === 2]])
          for (let i = 0; i < 3; i++) for (let j = 0; j < (up ? 1 : 2); j++) put(x + i + 2, low + 2 + j, main)
    }
    const body = (x, y) => y < feet
    const front = (name, { step = 0, look = 0, eyes = part.eyes, up = false, hit = false } = {}) => {
      at = pose[name]
      stamp(part.back)
      walk(base, step)
      stamp(base, 0, 0, body)
      for (const g of [eyes, part.glasses, part.face]) stamp(g, look)
      stamp(part.hat, look ? 1 : 0)
      // Tools swing with the steps, or go up with the arms.
      const lift = Math.min(8, 14 + down)
      if (up) {
        stamp(part.left, 1, -lift)
        stamp(part.right, -1, -lift)
        for (const [has, x] of [[part.left, middle[0] - 2], [part.right, middle[1]]])
          if (!has) for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) put(x + i + 2, 13 + j + down, main)
      } else {
        stamp(part.left, 0, step === 1 ? -1 : 0)
        if (hit) stamp(blow ?? part.right, 0, 0)
        else stamp(part.right, 0, step === 2 ? -1 : 0)
      }
    }
    const rear = (name, { step = 0, up = false } = {}) => {
      at = pose[name]
      const lift = up ? 8 : 0
      stamp(part.left, up ? 1 : 0, -lift - (step === 1 ? 1 : 0))
      stamp(part.right, up ? -1 : 0, -lift - (step === 2 ? 1 : 0))
      walk(fur, step)
      stamp(fur, 0, 0, body)
      if (up) for (const x of [middle[0] - 2, middle[1]]) for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) put(x + i + 2, 13 + j + down, main)
      stamp(cap)
      stamp(part.back)
    }
    front('stand')
    front('blink', { eyes: shut })
    front('up', { up: true })
    front('sideA', { step: 1, look: 2 })
    front('sideB', { step: 2, look: 2 })
    front('loadA', { step: 1, look: 2, up: true })
    front('loadB', { step: 2, look: 2, up: true })
    front('frontA', { step: 1 })
    front('frontB', { step: 2 })
    front('hit', { hit: true, look: 1 })
    front('happy', { up: true, eyes: shut })
    rear('back')
    rear('backA', { step: 1 })
    rear('backB', { step: 2 })
    rear('backUp', { up: true })
    front('look', { look: 2 })
    return { all, colors, tall: W - top + 2 - down }
  }

  /** The picture with everybody. It is filled a few figures at a time, so that the page can already move. */
  function sheet(kit, team) {
    const { gl } = kit,
      wide = ROW * CELL,
      high = Math.ceil((team.length * POSES) / ROW) * CELL,
      LEVELS = 3
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texStorage2D(gl.TEXTURE_2D, LEVELS, gl.RGBA8, wide, high)
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v)
    const tall = []
    const strip = CELL * POSES,
      bytes = Array.from({ length: LEVELS }, (_, l) => new Uint8Array((strip >> l) * (CELL >> l) * 4))
    function draw(i) {
      const { all, colors, tall: t } = poses(team[i]),
        [first] = bytes
      first.fill(0)
      for (let k = 0; k < all.length; k++) {
        if (!all[k]) continue
        const c = colors[all[k] - 1],
          o = k * 4
        first[o] = c[0]
        first[o + 1] = c[1]
        first[o + 2] = c[2]
        first[o + 3] = 255
      }
      // The same smaller, for everybody who is far away.
      for (let l = 1; l < LEVELS; l++) {
        const from = bytes[l - 1],
          to = bytes[l],
          w = strip >> l,
          h = CELL >> l,
          line = w * 8
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++)
            for (let c = 0; c < 4; c++) {
              const o = y * 2 * line + x * 8 + c
              to[(y * w + x) * 4 + c] = (from[o] + from[o + 4] + from[o + line] + from[o + line + 4] + 2) >> 2
            }
      }
      const cell = i * POSES,
        x = (cell % ROW) * CELL,
        y = Math.floor(cell / ROW) * CELL
      gl.bindTexture(gl.TEXTURE_2D, tex)
      for (let l = 0; l < LEVELS; l++) gl.texSubImage2D(gl.TEXTURE_2D, l, x >> l, y >> l, strip >> l, CELL >> l, gl.RGBA, gl.UNSIGNED_BYTE, bytes[l])
      tall.push(t)
    }
    return {
      tex,
      /** How many pixels a figure is high, for everybody who is drawn already. */
      tall,
      get done() {
        return tall.length >= team.length
      },
      sew(ms = 6) {
        const end = performance.now() + ms
        while (tall.length < team.length && performance.now() < end) draw(tall.length)
      },
    }
  }

  /** The figure in a picture of its own, as the app shows it. `size` is how big one of its pixels is. */
  function face(canvas, bit, size = 1) {
    canvas.width = canvas.height = W * size
    const g = canvas.getContext('2d')
    for (const part of ['back', 'base', 'eyes', 'glasses', 'face', 'hat', 'left', 'right']) {
      if (!bit[part]) continue
      const grid = pixels(bit[part])
      for (let k = 0; k < grid.length; k++) {
        if (!grid[k]) continue
        g.fillStyle = '#' + bit.pal.slice((grid[k] - 1) * 6, grid[k] * 6)
        g.fillRect((k % W) * size, Math.floor(k / W) * size, size, size)
      }
    }
    return canvas
  }
  return { sheet, poses, pixels, face, pose, SIZE: W, CELL, POSES }
})()
