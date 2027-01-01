/**
 * Fledgent itself: the figure of the logo. It is flat like everybody here, only bigger, and it always looks at whoever
 * watches. In front of it is what it helps with. All shapes are the ones of docs/assets/bit, counted as in those
 * drawings: 96 steps wide, 91 high, from the top left corner.
 */
Fl.bit = (() => {
  const { turn, spin, rotate, add, sub, times } = Fl.math
  const X = [1, 0, 0],
    Y = [0, 1, 0],
    Z = [0, 0, 1]
  const INK = '#102b22',
    CREAM = '#fff5d0',
    MINT = '#85f4c0',
    LIME = '#d5ff67',
    VIOLET = '#a59cff',
    ORANGE = '#ffb86b',
    WHITE = '#f2f7f4'
  /** The colors in which there is one: the head, and the arms and feet. */
  // In the warm light here a light green turns yellow. So this is the color of its paint, and in the picture it is the lime of the logo.
  const TONES = { lime: ['#bbff8a', '#7cd7a3'], mint: ['#7cf5c4', '#4fae86'], violet: [VIOLET, '#7d75d8'], orange: [ORANGE, '#d98a3a'], white: [WHITE, '#a9bdb5'] }

  /** Draws on a model like with a pencil on that paper. `z` is how far in front of the paper, `deep` how thick. */
  const pencil = (m, glow) => {
    // Only what is light shines. The dark lines stay dark, or one could not see the face.
    const shines = (hex) => (hex === INK ? 0 : glow)
    const rect = ([x0, y0, x1, y1], hex, z = 0, deep = 4, more) => m.box((x0 + x1) / 2 - 48, 91 - y1, z, x1 - x0, y1 - y0, deep, hex, 'flat', { glow: shines(hex), ...more })
    const line = (points, wide, hex, z, deep = 2) => {
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]],
          dx = b[0] - a[0],
          dy = a[1] - b[1]
        m.box((a[0] + b[0]) / 2 - 48, 91 - (a[1] + b[1]) / 2 - wide / 2, z, Math.hypot(dx, dy) + wide * 0.62, wide, deep, hex, 'flat', { glow: shines(hex), turn: turn(Z, Math.atan2(dy, dx)) })
      }
    }
    /** Round things are made of rows, as everything here. */
    const disc = (x, y, r, hex, z, deep) => {
      const rows = Math.max(3, Math.round(r / 2)),
        s = (r * 2) / rows
      for (let i = 0; i < rows; i++) {
        const v = -r + (i + 0.5) * s,
          half = Math.round(Math.sqrt(Math.max(0, r * r - v * v)) / 2) * 2
        if (half > 0) rect([x - half, y + v - s / 2, x + half, y + v + s / 2 + 0.02], hex, z, deep)
      }
    }
    /** The same once more behind it, a bit bigger and dark. So one sees it in front of everything. */
    const edged = (list, hex, z = 0, deep = 4, edge = 3) => {
      for (const [x0, y0, x1, y1] of list) rect([x0 - edge, y0 - edge, x1 + edge, y1 + edge], INK, z - 0.9, deep - 0.6)
      for (const r of list) rect(r, hex, z, deep)
    }
    return { rect, line, disc, edged }
  }

  const HEAD = [[19, 26, 77, 76], [12, 33, 19, 68], [77, 33, 84, 68]],
    SPROUT = [[24, 5, 31, 16], [31, 5, 40, 21], [40, 10, 43, 21], [43, 10, 48, 30], [48, 6, 53, 30], [53, 6, 55, 19], [55, 1, 66, 19], [66, 1, 72, 13]]
  /** What it has in front of it. `at` is the point around which that nods. */
  const TOOLS = {
    rules: { at: [77, 78], draw({ rect, line }) {
      rect([47, 47, 107, 109], INK, 6, 3)
      rect([53, 53, 101, 103], CREAM, 7, 3)
      for (const y of [0, 16, 32]) {
        line([[57, 63 + y], [62, 68 + y], [70, 59 + y]], 5, '#3e9c74', 8.6, 1.4)
        rect([76, 61 + y, y > 20 ? 90 : 97, 67 + y], INK, 8.6, 1.4)
      }
    } },
    memory: { at: [76, 76], draw({ rect }) {
      rect([61, 45, 107, 95], INK, 5.4, 3)
      rect([66, 50, 102, 90], VIOLET, 6.4, 3)
      rect([50, 54, 96, 104], INK, 7.4, 3)
      rect([55, 59, 91, 99], CREAM, 8.4, 3)
      for (const [y, x] of [[67, 85], [78, 79], [89, 73]]) rect([60, y, x, y + 6], INK, 10, 1.4)
    } },
    check: { at: [86, 22], draw({ line }) {
      line([[70, 16], [81, 27], [103, 2]], 17, INK, 4, 2.4)
      line([[70, 16], [81, 27], [103, 2]], 10, MINT, 5.6, 2.4)
    } },
    screen: { at: [74, 79], draw({ rect }) {
      rect([32.5, 48.5, 115.5, 109.5], INK, 5.4, 3)
      rect([35.5, 51.5, 112.5, 106.5], MINT, 6.4, 3)
      rect([40.5, 56.5, 107.5, 101.5], '#0d1714', 7.2, 3)
      for (const r of [[58, 77, 80, 81], [76, 66, 80, 92], [78, 64, 88, 68], [78, 90, 88, 94]]) rect(r, MINT, 8.8, 1.4)
      rect([46, 71, 62, 87], LIME, 9, 1.6)
      rect([87, 60, 101, 73], VIOLET, 9, 1.6)
      rect([87, 85, 101, 98], ORANGE, 9, 1.6)
    } },
    coins: { at: [78, 80], draw({ rect, disc }) {
      disc(60, 90, 17, INK, 5, 3)
      disc(60, 90, 12, '#d98a3a', 6.2, 3)
      disc(85, 74, 24, INK, 6.6, 3)
      disc(85, 74, 18, ORANGE, 7.8, 3)
      rect([81, 62, 89, 86], CREAM, 9.6, 1.4)
      rect([72, 72, 77, 82], '#d98a3a', 9.6, 1.4)
    } },
    book: { at: [48, 84], draw({ rect, line }) {
      for (const s of [-1, 1]) {
        const x = (v) => 48 + s * v
        line([[x(35), 78.6], [x(3), 86.2]], 33, INK, 5.2, 3)
        line([[x(31), 79.2], [x(7), 85]], 25, VIOLET, 6.4, 3)
        line([[x(31), 70.6], [x(5), 76.8]], 6, CREAM, 8, 1.6)
      }
      rect([45, 73, 51, 101], INK, 8.4, 1.6)
    } },
    plug: { at: [78, 78], draw({ rect, edged }) {
      edged([[62, 47, 69, 66], [87, 47, 94, 66]], CREAM, 6, 3)
      edged([[75, 92, 81, 109]], VIOLET, 6, 3)
      edged([[52, 65, 104, 81], [55, 81, 101, 86], [59, 86, 97, 92]], MINT, 7.4, 3)
    } },
    flask: { at: [79, 72], draw({ rect, disc, edged }) {
      const wide = (y) => 7 + Math.max(0, y - 61) * 0.53
      const rows = [[72, 47, 86, 61]]
      for (let y = 61; y < 90; y += 4.9) rows.push([79 - wide(y + 2), y, 79 + wide(y + 2), y + 4.95])
      edged(rows, '#efffd9', 6.4, 3)
      for (let y = 71; y < 87; y += 5.3) rect([79 - wide(y + 1) + 4, y, 79 + wide(y + 1) - 4, y + 5.35], '#6462ba', 8, 1.6)
      disc(94, 31, 6, '#8f88f0', 6.4, 3)
    } },
    flag: { at: [64, 80], draw({ rect, edged }) {
      rect([55, 41, 69, 109], INK, 5.6, 3)
      edged([[65, 48, 104, 56], [65, 56, 98, 63], [65, 63, 104, 71]], ORANGE, 6.4, 3)
      rect([59, 44, 65, 106], CREAM, 7.4, 3)
    } },
    lens: { at: [80, 70], draw({ line, disc, rect }) {
      line([[84, 75], [101, 91]], 12, INK, 5.6, 3)
      disc(74, 65, 21, INK, 6.4, 3)
      disc(74, 65, 14, MINT, 7.6, 3)
      rect([66, 56, 74, 64], LIME, 9.4, 1.4)
    } },
  }
  /** The feathers of one wing, from the top down. Each one is something that a project has already. */
  const FEATHERS = [
    [MINT, [[78, 24, 104, 34], [104, 16, 126, 34], [126, 16, 132, 26], [132, 8, 158, 26], [158, 8, 172, 18]]],
    [VIOLET, [[78, 36, 116, 46], [116, 28, 152, 46], [152, 28, 168, 38]]],
    [ORANGE, [[78, 48, 128, 58], [128, 40, 142, 58], [142, 40, 158, 50]]],
    [WHITE, [[78, 60, 118, 70], [118, 52, 128, 70], [128, 52, 144, 62]]],
  ]
  // Parts that move on their own, and the point around which they turn.
  const PARTS = [['body', [48, 76]], ['cursor', [63.6, 59.4]], ['left', [18, 46]], ['right', [78, 46]], ['feet', [48, 91]], ['tool', [48, 80]], ['wingL', [19, 48]], ['wingR', [77, 48]]]
  let free = 96 // the groups below belong to what stands on the planets

  /**
   * One of them, `high` units high with its feet at `at`. `still` ones are one piece. `draw(m)` puts it into a model,
   * and `pose` says where everything of it is right now.
   */
  function make({ at, high = 4, tone = 'lime', tool, wings, still, glow = 0.06 }) {
    const from = free,
      s = high / 91,
      [head, limbs] = TONES[tone],
      kit = TOOLS[tool],
      pivots = PARTS.map(([name, p]) => (name === 'tool' && kit ? kit.at : p))
    free += still ? 1 : PARTS.length
    const group = (i) => (still ? from : from + i)
    function draw(m) {
      const part = (i, fn) => m.at({ x: at[0], y: at[1], z: at[2], s, group: group(i) }, () => fn(pencil(m, glow)))
      part(4, ({ edged }) => edged([[21, 71, 38, 91], [58, 71, 75, 91]], limbs, -1.4, 4))
      part(2, ({ edged }) => edged([[2, 45, 18, 65]], limbs, -1.4, 4))
      part(3, ({ edged }) => edged([[78, 45, 94, 65]], limbs, -1.4, 4))
      part(0, ({ edged, line }) => {
        edged([...SPROUT, ...HEAD], head, 0, 6)
        line([[24.6, 37.5], [42.4, 50]], 11, INK, 3.3, 1.4)
        line([[24.6, 62.5], [42.4, 50]], 11, INK, 3.3, 1.4)
      })
      part(1, ({ rect }) => rect([52.2, 54.2, 75, 64.6], INK, 3.3, 1.4))
      if (kit) part(5, kit.draw)
      if (wings) for (const [i, side] of [[6, -1], [7, 1]]) part(i, (p) => feathers(p, side))
    }
    /** `yaw` is where it looks. `move` is away from its place. `size` is how much of it is there, and `spread` how much of its wings, from 0 to 1. */
    function pose(R, { t = 0, yaw = 0, lean = 0, roll = 0, move = [0, 0, 0], size = 1, arms = 0, hop = 0, flap = 0, spread = 1 }) {
      const face = spin(turn(Y, yaw), spin(turn(X, -lean), turn(Z, roll)))
      const put = (g, [px, py], { by = [0, 0], r = null, k = 1 } = {}) => {
        const q = times([px - 48, 91 - py, 0], s),
          to = rotate(face, times(add(q, [by[0] * s, by[1] * s, 0]), size))
        R.group(g, { pivot: add(at, q), turn: r ? spin(face, r) : face, size: size * k, move: sub(add(to, move), q) })
      }
      if (still) return put(from, pivots[0], { by: [0, hop] })
      const breath = Math.sin(t * 2.1) * 1.1 + hop,
        up = (side) => ({ by: [-side * arms * 3, breath * 0.8 + arms * (24 + Math.sin(t * 9 + side) * 5)], r: turn(Z, side * (arms * 0.5 + Math.sin(t * 2.1) * 0.05)) })
      put(from, pivots[0], { by: [0, breath] })
      put(from + 1, pivots[1], { by: [0, breath], k: (t * 0.85) % 1 < 0.62 ? 1 : 0 })
      put(from + 2, pivots[2], up(-1))
      put(from + 3, pivots[3], up(1))
      put(from + 4, pivots[4], { by: [0, hop] })
      if (kit) put(from + 5, pivots[5], { by: [0, breath * 1.3], r: turn(Z, Math.sin(t * 1.7) * 0.06) })
      if (wings) for (const [i, side] of [[6, -1], [7, 1]]) put(from + i, pivots[i], { by: [0, breath], k: spread, r: spin(turn(Y, -side * flap * 0.5), turn(Z, side * flap * 0.34)) })
    }
    return { at, high, draw, pose, groups: [from, free] }
  }
  /** One wing. `each(k, boxes)` gets the boxes of each feather, for whoever grows them one by one. */
  function feathers({ edged }, side, each) {
    FEATHERS.forEach(([hex, rows], k) => {
      const list = side > 0 ? rows : rows.map(([a, b, c, d]) => [96 - c, b, 96 - a, d])
      const draw = () => edged(list, hex, -3.4 - k * 0.5, 3, 2)
      each ? each(k, draw) : draw()
    })
  }
  return { make, feathers, pencil, FEATHERS, TONES, TOOLS: Object.keys(TOOLS) }
})()
