/** Two cranes that come up while a project is built. Their arms turn and their hooks bring one crate after the other. */
Fl.cranes = (kit) => {
  const { turn, clamp, back, light } = Fl.math
  const m = Fl.boxes.model(),
    { x, z } = Fl.land.site,
    C = Fl.works.C
  void light
  const all = [
    { x: x - 7.1, z: z - 6.4, high: 13.5, groups: [40, 41], tone: ['#ffc53d', '#f2a92c'], phase: 0.4, swing: 0.9, base: -0.75 },
    { x: x + 7.2, z: z - 6.2, high: 17, groups: [42, 43], tone: ['#ff7a5c', '#e2503f'], phase: 2.6, swing: 0.8, base: 3.9 },
  ]
  for (const c of all) {
    m.at({ x: c.x, z: c.z, group: c.groups[0] }, () => {
      m.box(0, 0, 0, 2, 0.5, 2, '#8d8496', 'stone')
      const n = Math.round(c.high / 1.1)
      for (let i = 0; i < n; i++) {
        const y = 0.5 + i * 1.1
        for (const a of [-0.42, 0.42]) for (const b of [-0.42, 0.42]) m.box(a, y, b, 0.16, 1.1, 0.16, c.tone[i & 1])
        m.box(0, y + 0.98, 0, 1, 0.12, 1, c.tone[1])
        for (const s of [-1, 1]) m.box(0, y + 0.1, s * 0.42, 0.09, 1.16, 0.09, c.tone[0], 'plain', { turn: turn([0, 0, 1], (i & 1 ? 1 : -1) * s * 0.66) })
      }
    })
    m.at({ x: c.x, y: c.high + 0.4, z: c.z, group: c.groups[1] }, () => {
      // The arm shows along +x.
      m.box(0, 0, 0, 1.3, 0.4, 1.3, C.ink)
      m.box(0.2, 0.4, 0.2, 1.1, 1.2, 1, c.tone[0])
      m.box(0.62, 0.7, 0.2, 0.3, 0.6, 0.8, C.warm, 'flat', { night: 0.9, glow: 0.12 })
      for (let i = 0; i < 9; i++) {
        m.box(1.4 + i * 1.05, 0.5, 0, 1.05, 0.14, 0.7, c.tone[i & 1])
        m.box(1.4 + i * 1.05, 1.16, 0, 1.05, 0.12, 0.16, c.tone[1])
        m.box(1.4 + i * 1.05, 0.56, 0, 0.1, 0.94, 0.1, c.tone[0], 'plain', { turn: turn([0, 0, 1], i & 1 ? 0.7 : -0.7) })
      }
      for (let i = 0; i < 3; i++) m.box(-1.2 - i * 1.05, 0.5, 0, 1.05, 0.16, 0.7, c.tone[i & 1])
      m.box(-3.3, -0.5, 0, 1.2, 1.4, 1, '#8d8496', 'stone')
      m.box(0, 1.6, 0, 0.3, 1.9, 0.3, c.tone[1])
      m.box(2.6, 2.15, 0, 5.4, 0.08, 0.08, C.ink, 'plain', { turn: turn([0, 0, 1], -0.35) })
      m.box(10.6, 0.7, 0, 0.24, 0.24, 0.24, '#ff5d5d', 'flat', { glow: 0.9 })
    })
  }
  const batch = Fl.boxes.batch(kit, m.list, { turns: 0 })
  batch.shown = false
  let size = 0,
    wish = 0
  return {
    batch,
    set up(v) {
      wish = v ? 1 : 0
    },
    move(R, dt, t, sparks, colors) {
      size = clamp(size + (wish - size > 0 ? dt * 1.1 : -dt * 1.4) * (size === wish ? 0 : 1))
      if (Math.abs(size - wish) < 0.02) size = wish
      batch.shown = size > 0.01
      if (!batch.shown) return
      const s = back(size)
      all.forEach((c, k) => {
        const yaw = c.base + Math.sin(t * 0.42 + c.phase) * c.swing,
          top = (c.high + 0.4) * s
        R.group(c.groups[0], { size: s, pivot: [c.x, 0, c.z] })
        R.group(c.groups[1], { size: s, pivot: [c.x, 0, c.z], turn: turn([0, 1, 0], yaw), glow: 1 })
        // Rope and crate. The arm turns around the mast, so the hook is where it shows to.
        const far = (6.4 + Math.sin(t * 0.31 + c.phase * 2) * 2.4) * s,
          hx = c.x + Math.cos(yaw) * far,
          hz = c.z - Math.sin(yaw) * far,
          low = top - (3.4 + Math.sin(t * 0.66 + c.phase) * 2.2) * s,
          q = turn([0, 1, 0], yaw + Math.sin(t * 1.3 + k) * 0.3)
        sparks.box(hx, (top + low) / 2 + 0.3, hz, 0.07, top - low + 0.5, 0.07, C.ink)
        sparks.box(hx, low - 0.5, hz, 1.25 * s, 1.05 * s, 1.25 * s, colors[(Math.floor(t * 0.1 + k) + k) % colors.length], { look: 2, turn: q })
        sparks.box(hx, low - 0.5, hz, 1.3 * s, 0.2 * s, 1.3 * s, '#fff1cf', { turn: q })
      })
    },
  }
}
