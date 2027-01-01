/**
 * The desk on which all of this happens. The camera flies backwards out of a monitor, and the star system was on its
 * screen all the time. The screen is a hole in the wall, so the system behind it is the real one.
 */
Fl.desk = (kit) => {
  const { turn, light, random, unit, PI } = Fl.math
  const m = Fl.boxes.model(),
    r = random(9)
  const shot = { at: [0, 0, 0], yaw: 0.16, pitch: 0.3, far: 215, fov: 30, shift: [0, 0], blur: 0, focus: 0 }
  const D = 256, // how far the screen is from the middle of the system
    K = 2.1, // how much bigger everything is than it is drawn here
    P = shot.pitch,
    Y = shot.yaw,
    W = 38,
    T = (W * 9) / 16
  const C = [shot.at[0] + Math.sin(Y) * Math.cos(P) * D, shot.at[1] + Math.sin(P) * D, shot.at[2] + Math.cos(Y) * Math.cos(P) * D]
  const cp = Math.cos(P),
    sp = Math.sin(P),
    lean = turn([1, 0, 0], -P)
  /** A box on the plane of the monitor: right, up and towards the viewer from the middle of the screen. */
  const plate = (u, v, w, a, b, c, hex, look, more = {}) => m.box(u, v * cp + w * sp - b / 2, w * cp - v * sp, a, b, c, hex, look, { turn: more.turn ? Fl.math.spin(lean, more.turn) : lean, ...(({ turn: _, ...x }) => x)(more) })
  const world = (u, v, w) => {
    const y = v * cp + w * sp,
      z = w * cp - v * sp
    return [C[0] + (Math.cos(Y) * u + Math.sin(Y) * z) * K, C[1] + y * K, C[2] + (Math.cos(Y) * z - Math.sin(Y) * u) * K]
  }
  const DESK = -T / 2 - 4.6

  m.at({ x: C[0], y: C[1], z: C[2], s: K, angle: Y, group: 92 }, () => {
    // The wall, with the hole for the screen.
    const wall = '#5b4f7d',
      far = -7.5,
      hw = W / 2 + 1.1,
      up = T / 2 + 0.35,
      down = T / 2 + 2.75
    // Portrait shots leave more wall above the monitor for the project summary.
    m.box(-hw - 60, -40, far, 120, 180, 1, wall)
    m.box(hw + 60, -40, far, 120, 180, 1, wall)
    m.box(0, up, far, hw * 2 + 0.1, 130, 1, wall)
    m.box(0, -down - 40, far, hw * 2 + 0.1, 40, 1, wall)
    // A strip of wood along the wall.
    m.box(0, DESK - 0.2, far + 0.8, 240, 2.2, 0.6, '#3f3763')

    // The monitor.
    const dark = '#2a3048',
      edge = '#454e70'
    for (const s of [-1, 1]) plate(s * (W / 2 + 0.75), 0, -2.6, 1.5, T + 3.2, 7, dark)
    plate(0, T / 2 + 0.75, -2.6, W + 3, 1.5, 7, dark)
    plate(0, -T / 2 - 1.1, -2.6, W + 3, 2.2, 7, dark)
    for (const s of [-1, 1]) plate(s * (W / 2 + 0.75), 0, 1.02, 1.5, T + 3, 0.3, edge)
    plate(0, T / 2 + 0.75, 1.02, W + 3, 1.5, 0.3, edge)
    plate(0, -T / 2 - 1.1, 1.02, W + 3, 2.2, 0.3, edge)
    plate(0, -T / 2 - 1.1, 1.3, 1, 0.44, 0.1, '#d1fe69', 'flat', { glow: 0.55 })
    m.box(0, DESK + 0.5, -4.6, 4.4, 2, 2, dark)
    m.box(0, DESK, -3.4, 15, 0.7, 9, edge)
    // Notes on its edge.
    for (const [u, c, a] of [[-16.4, '#ffe07c', 0.08], [-12.7, '#ff9fbf', -0.1], [15.6, '#9be8c4', 0.06]]) {
      plate(u, -T / 2 - 1.5, 1.35, 2.9, 2.9, 0.12, c, 'plain', { turn: turn([0, 0, 1], a) })
      for (let i = 0; i < 3; i++) plate(u - 0.2 + i * 0.05, -T / 2 - 0.8 - i * 0.62, 1.44, 1.9 - i * 0.4, 0.2, 0.06, '#5d5566', 'flat', { turn: turn([0, 0, 1], a) })
    }

    // The desk.
    m.box(0, DESK - 1.6, 17, 128, 1.6, 50, '#a8683f', 'planks')
    // Its front with drawers, for tall screens.
    m.box(0, DESK - 46, 39.4, 124, 44.4, 1, '#8c5534', 'planks')
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++) {
        m.box(s * 40, DESK - 12.6 - i * 11.6, 40, 36, 10.4, 0.9, '#a8683f', 'planks')
        m.box(s * 40, DESK - 7.6 - i * 11.6, 40.8, 5, 1, 0.9, '#ffd98a')
      }
    m.box(1, DESK, 11.5, 50, 0.16, 17, '#2f8f86')
    m.box(1, DESK + 0.03, 11.5, 48.6, 0.16, 15.6, '#3aa79b')

    // Keyboard and mouse.
    m.at({ x: -3, y: DESK + 0.2, z: 11.6 }, () => {
      m.box(0, 0, 0, 27, 0.9, 10.4, '#e9e4f0')
      const tones = ['#ffffff', '#f3eefa', '#d9d3e8']
      for (let row = 0; row < 5; row++) {
        const n = row === 4 ? 9 : 14
        for (let i = 0; i < n; i++) {
          const w = row === 4 ? (i === 4 ? 9.4 : 1.94) : 1.74,
            x = row === 4 ? (i < 4 ? -12 + i * 2.1 : i === 4 ? 0 : 6.1 + (i - 5) * 2.1) : -12.1 + i * 1.86
          m.box(x, 0.85, -3.8 + row * 1.9, w, 0.75, 1.7, (row === 0 && i === 0) || (row === 2 && i === 13) ? '#ff7a5c' : row === 1 && i === 13 ? '#c9f55c' : tones[(i + row) % 3 === 0 ? 1 : r() < 0.12 ? 2 : 0])
        }
      }
    })
    m.at({ x: 18, y: DESK + 0.2, z: 12 }, () => {
      m.box(0, 0, 0, 3.2, 1.1, 5, '#f3eefa')
      m.box(0, 1.1, 0.2, 2.6, 0.5, 3.8, '#ffffff')
      m.box(0, 1.4, -1, 0.5, 0.5, 1.1, '#ff7a5c')
    })
    // A cup with something hot.
    m.at({ x: -29, y: DESK, z: 9 }, () => {
      m.disc(0, 0, 0, 2.6, 5.2, '#79e2c1', 'plain', { cell: 0.32 })
      m.disc(0, 5.2, 0, 2.6, 0.3, '#a6f0d8', 'plain', { cell: 0.32 })
      m.disc(0, 5.22, 0, 2.1, 0.32, '#5b3423', 'flat', { cell: 0.32 })
      for (const [x, y, w, h] of [[-3.2, 3.6, 1.6, 0.8], [-3.7, 1.7, 0.8, 2.4], [-3.2, 1.2, 1.6, 0.8]]) m.box(x, y, 0, w, h, 0.9, '#79e2c1')
      for (const [x, y] of [[-0.8, 2.2], [0.8, 2.2]]) m.box(x, y, 2.62, 0.5, 1.1, 0.12, '#12303a')
    })
    // The lamp.
    m.at({ x: -44, y: DESK, z: 5 }, () => {
      m.disc(0, 0, 0, 4, 0.9, '#ff7a5c', 'plain', { cell: 0.32 })
      m.box(1.1, 0.4, 0, 0.8, 11, 0.8, '#ffd45c', 'plain', { turn: turn([0, 0, 1], -0.22) })
      m.box(5.9, 8.4, 0, 0.8, 9.6, 0.8, '#ffd45c', 'plain', { turn: turn([0, 0, 1], 0.9 - PI / 2) })
      m.at({ x: 9.8, y: 14.6 }, () => {
        for (let i = 0; i < 6; i++) m.disc(0, 2.6 - i * 0.7, 0, 1.3 + i * 0.55, 0.72, i === 5 ? '#ffb59f' : '#ff7a5c', 'plain', { cell: 0.32 })
        m.disc(0, -1.5, 0, 2.6, 0.5, '#fff0b8', 'flat', { glow: 1, cell: 0.32 })
      })
    })
    // Somebody has to sleep here.
    m.at({ x: 38, y: DESK, z: 7, angle: -0.35 }, () => {
      const fur = '#ffb469',
        dark_ = '#e2904a'
      m.ball(0, 2.5, 0, 3.6, fur, 'plain', { cell: 0.5, squash: 0.72 })
      for (let i = 0; i < 4; i++) m.box(1.6 - i * 1.2, 4.5, 0, 0.5, 0.8, 3.4, dark_)
      m.box(-4.2, 0.4, 1.4, 3.4, 3, 3.4, fur)
      m.box(-5.1, 3.2, 0.5, 0.8, 1.1, 0.8, dark_)
      m.box(-5.1, 3.2, 2.3, 0.8, 1.1, 0.8, dark_)
      m.box(-5.95, 1.7, 0.7, 0.14, 0.24, 0.8, '#5b3423')
      m.box(-5.95, 1.7, 2.1, 0.14, 0.24, 0.8, '#5b3423')
      m.box(-5.95, 1.2, 1.4, 0.14, 0.34, 0.4, '#ff8fbd')
      for (const [x, z, w, d] of [[1.8, 3.4, 4.6, 1], [-0.6, 3.9, 1.6, 1], [3.7, 2.4, 1, 2]]) m.box(x, 0, z, w, 1, d, dark_)
    })
    // A duck, because somebody has to listen.
    m.at({ x: 27.5, y: DESK, z: 12, angle: 0.4 }, () => {
      m.ball(0, 1.6, 0, 1.9, '#ffd84a', 'plain', { cell: 0.325, squash: 0.85 })
      m.ball(0, 4, 0.7, 1.3, '#ffd84a', 'plain', { cell: 0.3 })
      m.box(0, 3.5, 2.2, 1.1, 0.45, 0.9, '#ff8a3c')
      for (const s of [-1, 1]) m.box(s * 0.65, 4.1, 1.9, 0.32, 0.5, 0.2, '#22202e')
    })
    // Books.
    for (const [i, c] of ['#5bb7ff', '#a57bff', '#ffc84a', '#ff8fbd'].entries()) {
      m.box(-50 + i * 0.5, DESK + i * 1.7, 12 - i * 0.3, 11 - i * 0.7, 1.6, 8, c)
      m.box(-49.6 + i * 0.5, DESK + 0.24 + i * 1.7, 12.3 - i * 0.3, 11 - i * 0.7, 1.12, 7.8, '#fff4dd')
    }
    // Pictures on the wall.
    const frame = (x, y, w, h, c, draw) => m.at({ x, y, z: far + 0.7 }, () => {
      m.box(0, 0, 0, w, h, 0.5, '#e7c9a0')
      m.box(0, 0.6, 0.12, w - 1.2, h - 1.2, 0.5, c)
      draw()
    })
    frame(-33, 3.4, 13, 16, '#1f5560', () => {
      const bit = ['...ss.....', '....sll...', '..mllllm..', '.mlllllllm', '.mldlldllm', '.mllddlllm', '..llllll..', '..mm..mm..']
      bit.forEach((row, j) => [...row].forEach((k, i) => k !== '.' && m.box(-4.5 + i, 11.4 - j * 1.05, 0.5, 1.02, 1.07, 0.3, { l: '#d5ff67', m: '#7cd7a3', s: '#7cd7a3', d: '#102b22' }[k])))
    })
    // A window, and it is night outside.
    m.at({ x: 37, y: 0, z: far + 0.7 }, () => {
      m.box(0, 0, 0, 21, 19, 0.5, '#e7c9a0')
      m.box(0, 0.9, 0.12, 19, 17.2, 0.5, '#1b2f6b', 'flat', { glow: 0.12 })
      for (let i = 0; i < 16; i++) m.box(-8.6 + r() * 17, 2 + r() * 15, 0.42, 0.24, 0.24, 0.1, '#ffffff', 'flat', { glow: 0.3 + r() * 0.5 })
      for (const [x, y, w, h] of [[4.4, 11, 3, 4.2], [3.8, 11.6, 4.2, 3]]) m.box(x, y, 0.44, w, h, 0.12, '#fff3c4', 'flat', { glow: 0.75 })
      m.box(0, 0, 0.6, 0.7, 19, 0.5, '#e7c9a0')
      m.box(0, 9, 0.6, 21, 0.7, 0.5, '#e7c9a0')
      m.box(0, -0.7, 1, 22.6, 0.8, 2, '#f1d9b4')
      // A plant on the sill.
      m.box(-6, 0.1, 1.3, 2.6, 2.3, 1.8, '#c9744d')
      for (let i = 0; i < 7; i++) m.box(-6 + (r() - 0.5) * 2, 2.2 + r() * 2.6, 1.3 + (r() - 0.5), 0.9, 1.5, 0.9, r.pick(['#6fbf5a', '#8fd46c', '#4f9f52']), 'leaves', { turn: turn([0, 0, 1], (r() - 0.5) * 1.3) })
    })
    // Lights on a string.
    for (let i = 0; i < 25; i++) {
      const u = i / 24,
        x = -57 + u * 114,
        y = 32.5 - Math.sin(((u * 3) % 1) * PI) * 3.4
      m.box(x, y, far + 1.2, 0.9, 1.1, 0.9, ['#ffd45c', '#ff9a72', '#79e2c1', '#c6a7ff', '#c9f55c'][i % 5], 'flat', { glow: 0.7 })
      m.box(x, y + 1.1, far + 1.2, 0.4, 0.5, 0.4, '#1f2643')
    }
  })
  const batch = Fl.boxes.batch(kit, m.list, { turns: 0 })
  return {
    /** The room as the renderer wants it, with a light of its own. */
    world: { at: [0, 0, 0], batches: [batch], sun: unit([-0.5, 0.75, 0.52]), color: light('#fff0dc', 1.1), shade: { middle: world(0, 0, 8), reach: 130 } },
    shot,
    /** The opening of the monitor, and how far it is from the middle of the system. */
    size: [W * K, T * K],
    away: D,
    /** How far the upper edge of its frame is above the middle. */
    top: (T / 2 + 1.5) * K,
    /** Whether the camera is close to the glass or already in the room. */
    near: (s) => s.far > D * 0.7 && Math.hypot(s.at[0] - shot.at[0], s.at[1] - shot.at[1], s.at[2] - shot.at[2]) < 0.6 && Math.abs(s.yaw - Y) < 0.02 && Math.abs(s.pitch - P) < 0.02,
    points: [
      // The lamp, the glow of the screen, and a little light from the string above.
      { at: world(-33, -4, 8), reach: 84 * K, color: light('#ffb35c', 2.7) },
      { at: world(2, -3, 13), reach: 62 * K, color: light('#a9c8ff', 0.75) },
      { at: world(16, 22, 30), reach: 120 * K, color: light('#ffc9a0', 1.05) },
    ],
  }
}
