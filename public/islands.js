// A voxel village. One unit is one paving stone. Terrain, collision and
// navigation share the same height field, with bridges spanning the river.
const Worlds = (() => {
  const { abs, max, min, round, sin, hypot, floor } = Math
  const themes = [
    {
      name: 'Sprout Valley',
      sky: ['#071526', '#19416a', '#49bcc3'],
      haze: '#5eacbf',
      leaves: ['#174942', '#1a7350', '#3da54d', '#7aba4a', '#b2dc54'],
      land: ['#549848', '#74b949', '#86c450', '#99cd57'],
      roof: ['#9e3c34', '#c64832', '#e15d39', '#ff8945'],
      rock: ['#4c505b', '#70605c', '#7f6860'],
      path: ['#d6a468', '#e2b778', '#edc788'],
      water: ['#198aaf', '#24b1be', '#42ced3'],
    },
    {
      name: 'Ember Hills',
      sky: ['#190e30', '#6e345b', '#f7ad69'],
      haze: '#e68e75',
      leaves: ['#732747', '#a73745', '#db4639', '#fe8832', '#ffbd44'],
      land: ['#cc7345', '#db913d', '#e99840', '#f2b34b'],
      roof: ['#174354', '#276175', '#2e8b91', '#66cab1'],
      rock: ['#79484f', '#974f4d', '#bd684b'],
      path: ['#edb97a', '#ffd189', '#f1c083'],
      water: ['#245c8e', '#2f83b2', '#6fc1cc'],
    },
    {
      name: 'Frost Peak',
      sky: ['#0c1736', '#374a86', '#8ae1ef'],
      haze: '#91bde0',
      leaves: ['#214569', '#256585', '#3b96ae', '#a2ddf5', '#e8faff'],
      land: ['#a6cfe4', '#c5e9ff', '#d3efff', '#ecfcff'],
      roof: ['#572858', '#8c3c67', '#b54b68', '#eb6580'],
      rock: ['#415778', '#58769b', '#628cb0'],
      path: ['#95acbb', '#a4b9ce', '#bfd5e7'],
      water: ['#2563a3', '#379acb', '#7bdbe4'],
    },
  ]
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const colorTable = new Map()
  const ink = '#342337',
    beam = '#73412c',
    wood = '#b66331',
    plank = '#eac184',
    cream = '#ffedb0',
    lit = '#ffda64'
  function make(index) {
    let seed = 47129 + 673 * index
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const rand = (a, b) => a + floor(random() * (b - a + 1))
    const pick = (arr) => arr[rand(0, arr.length - 1)]
    const t = themes[index],
      boxes = [],
      obstacles = [],
      mill = [],
      lights = [],
      steam = [],
      water = []
    const grid = new Map()
    function box(x, y, z, w, h, d, c, shine = false) {
      if (!colorTable.has(c)) colorTable.set(c, rgb(c))
      const [r, g, b] = colorTable.get(c)
      boxes.push(x, y, z, w, h, d, r + (shine ? 2 : 0), g, b)
    }
    // x,z designate the center of the bottom face.
    const block = (x, y, z, w, h, d, c, shine) => box(x - w / 2, y, z - d / 2, w, h, d, c, shine)
    function solid(x, y, z, w, h, d) {
      obstacles.push({ x, z, rx: w / 2, rz: d / 2, top: h + y })
    }
    const key = (x, z) => round(x) + 128 * round(z)
    const tile = (x, z) => grid.get(key(x, z))
    const level = (x, z) => tile(x, z)?.y ?? -2
    const river = (z) => round(7 - z * 0.23 + sin(z * 0.34) * 1.6)
    const cross = (z) => abs(z - 5) <= 1 || abs(z + 11) <= 1 || abs(z - 15) <= 1
    function soil(x, z) {
      const bank = abs(x - river(z))
      const end = abs(x) + abs(z) * 0.56
      const border = max(abs(x) / 34, abs(z) / 23, end / 41)
      if (border > 1 + sin(x * 0.7) * 0.024 + sin(z) * 0.015) return
      const cliff = floor(max(0, border - 0.73) * 17)
      const hill = max(0, round(4 - hypot(x + 15, z - 2) * 0.57), round(3 - hypot(x - 15, z + 7) * 0.52))
      let y = max(cliff, hill) * 0.48
      if (abs(x) < 9 && abs(z) < 9) y = 0
      if (bank < 5) y = 0
      if (z < -14 && abs(x) > 12) y += floor((-z - 14) * 0.48) * 0.6
      const bridge = cross(z) && bank <= 3
      const wet = bank <= 2 && !bridge
      const path =
        abs(z - 5) < 2 ||
        abs(z + 11) < 2 ||
        abs(z - 15) < 2 ||
        abs(x + 6) < 2 ||
        abs(x - 15) < 2 ||
        abs(x + 21) < 2 ||
        (abs(x) < 2 && z < 4) ||
        (abs(x) < 5 && abs(z) < 4)
      if (wet) y = -0.57
      if (bridge) y = 0.12
      if (abs(x + 15) < 4 && abs(z - 2) < 4) y = 1.45
      if (abs(x - 15) < 4 && abs(z + 7) < 4) y = 1.12
      const cell = { x, z, y, wet, bridge, path }
      grid.set(key(x, z), cell)
      const deep = -4 - rand(0, 4)
      const color = bridge ? wood : wet ? pick(t.water.slice(0, 2)) : path ? pick(t.path) : pick(t.land)
      if (!wet) block(x, deep, z, 1, y - 0.31 - deep, 1, pick(t.rock))
      block(x, wet ? -5 : y - 0.32, z, 1, wet ? 5 + y : 0.32, 1, color)
      if (wet) {
        water.push([x, y, z])
        if (random() < 0.36) block(x, y, z, 0.74, 0.025, 0.085, t.water[2])
      } else if (bridge) {
        block(x, y, z, 0.94, 0.075, 1, plank)
        if (z === 6 || z === 4 || z === -10 || z === -12 || z === 16 || z === 14) {
          block(x, y + 0.5, z + (z === 6 || z === -10 || z === 16 ? 0.39 : -0.39), 1, 0.13, 0.14, beam)
          if (x % 2 === 0)
            block(x, y, z + (z === 6 || z === -10 || z === 16 ? 0.39 : -0.39), 0.22, 0.82, 0.22, wood)
        }
      } else if (path && random() > 0.76) block(x + 0.17, y, z - 0.14, 0.32, 0.012, 0.17, pick(t.path))
    }
    for (let x = -35; x <= 35; x++) for (let z = -24; z <= 24; z++) soil(x, z)
    for (const cell of grid.values()) {
      const { x, y, z, bridge, wet } = cell
      if (wet || bridge) continue
      if (!tile(x, z + 1)) {
        block(x, y - 10, z, 1, 8, 1, pick(t.rock))
        if (random() < 0.5) block(x, y - 1.67, z + 0.51, 0.7, 1.5, 0.18, t.leaves[1])
      }
      if (tile(x, z + 1)?.wet || tile(x + 1, z)?.wet || tile(x - 1, z)?.wet)
        block(x, y - 0.59, z, 0.99, 0.37, 0.99, plank)
    }
    function lamp(x, z) {
      const y = level(x, z)
      block(x, y, z, 0.45, 0.25, 0.45, ink)
      block(x, y, z, 0.16, 1.66, 0.16, beam)
      block(x, y + 1.52, z, 0.43, 0.61, 0.43, lit, true)
      block(x, y + 2.13, z, 0.7, 0.15, 0.7, ink)
      block(x, y + 2.28, z, 0.34, 0.18, 0.34, wood)
      lights.push([x, y + 1.88, z])
    }
    function fence(x, z, len, along = false) {
      for (let i = 0; i <= len; i++) {
        const x1 = x + (along ? 0 : i),
          z1 = z + (along ? i : 0),
          y = level(x1, z1)
        block(x1, y, z1, 0.19, 0.77, 0.19, beam)
        block(x1, y + 0.77, z1, 0.22, 0.08, 0.22, plank)
        if (i < len) {
          for (const h of [0.25, 0.56])
            block(
              x1 + (along ? 0 : 0.5),
              y + h,
              z1 + (along ? 0.5 : 0),
              along ? 0.1 : 1,
              0.12,
              along ? 1 : 0.1,
              wood,
            )
        }
      }
    }
    function pine(x, y, z, s) {
      solid(x, y, z, 1.5 * s, 4 * s, 1.5 * s)
      block(x, y, z, 0.57 * s, 2.9 * s, 0.57 * s, beam)
      const p = t.leaves
      for (let i = 0; i < 5; i++) {
        const r = [2.75, 2.35, 1.95, 1.4, 0.7][i] * s
        const b = y + (1.05 + i * 0.72) * s
        block(x, b, z, r, 0.79 * s, r, p[i === 4 ? 4 : i + 1])
        if (index === 2 || i === 4) block(x, b + 0.72 * s, z, r + 0.045, 0.18 * s, r + 0.045, p[4])
        if (i < 3) {
          block(x, b - 0.16 * s, z, r * 1.18, 0.63 * s, r * 0.55, p[i + 1])
          block(x, b - 0.16 * s, z, r * 0.55, 0.63 * s, r * 1.18, p[i])
        }
      }
    }
    function orchard(x, y, z, s) {
      solid(x, y, z, 2.8 * s, 4.2 * s, 2.8 * s)
      const pink = index === 0 && random() < 0.28
      const palette = pink ? ['#ae4457', '#d85973', '#ff8593', '#ffb2af', '#ffdabc'] : t.leaves
      block(x, y, z, 0.64 * s, 3 * s, 0.68 * s, beam)
      block(x, y + 1.4 * s, z, 2 * s, 0.4 * s, 0.4 * s, wood)
      block(x, y + 1.94 * s, z, 3.25 * s, 1.72 * s, 2.56 * s, palette[1])
      for (let i = 0; i < 10; i++) {
        const dx = rand(-2, 2) * 0.63,
          dz = rand(-2, 2) * 0.61,
          level = 3 - floor(hypot(dx, dz))
        block(
          x + dx * s,
          y + (1.56 + level * 0.54) * s,
          z + dz * s,
          s * 1.6,
          (rand(9, 17) / 10) * s,
          s * 1.62,
          palette[min(4, level + rand(0, 1))],
        )
      }
    }

    function cottage(x, y, z, s, style, stage = 1, project = false) {
      const roofs = [
        t.roof,
        ['#174052', '#206576', '#27a190', '#53ce9b'],
        ['#4c316e', '#684493', '#a164bf', '#dd99db'],
        ['#203c6b', '#2864a3', '#438ecf', '#78cdda'],
      ]
      const roof = roofs[style],
        d = 3.8,
        w = 4.6
      function b(dx, dy, dz, width, height, depth, c, shine) {
        if (project && dy > stage * 8) return
        block(x + dx * s, y + dy * s, z + dz * s, width * s, height * s, depth * s, c, shine)
      }
      if (!project) solid(x, y, z, w * s, 5.15 * s, d * s)
      b(0, 0, 0, 5, 0.32, 4.1, '#60545a')
      b(0, 0.32, 0, 4.8, 0.19, 4, beam)
      for (let row = 0; row < 6; row++)
        b(0, 0.52 + row * 0.44, 0, w, 0.44, d, row % 3 ? cream : '#ffda91')
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) b(sx * 2.26, 0.35, sz * 1.85, 0.26, 2.97, 0.26, beam)
        b(sx * 2.3, 1.97, 0, 0.11, 1, 3.5, beam)
        for (let i = 0; i < 3; i++) {
          b(sx * 2.38, 1.57, i - 1, 0.1, 0.97, 0.8, lit, true)
          b(sx * 2.45, 1.42, i - 1, 0.25, 0.15, 0.98, beam)
        }
        for (const a of [-1, 1]) {
          b(1.48 * a, 1.17, sx * 1.94, 1.16, 1.45, 0.19, beam)
          b(1.48 * a, 1.34, sx * 2.05, 0.94, 1.13, 0.07, lit, true)
          b(1.48 * a, 1.31, sx * 2.1, 0.09, 1.16, 0.06, wood)
          b(1.48 * a, 1.87, sx * 2.11, 0.99, 0.1, 0.06, wood)
          b(1.48 * a, 1.18, sx * 2.16, 1.35, 0.15, 0.43, wood)
          b(1.48 * a, 1.3, sx * 2.23, 1.13, 0.18, 0.22, '#4d9043')
          for (let i = 0; i < 4; i++)
            b(a * (1.03 + i * 0.29), 1.47, sx * 2.25, 0.15, 0.15, 0.15, i % 2 ? '#fff1a9' : '#ff6958')
        }
      }
      b(0, 0.5, 2, 1.27, 2.25, 0.14, beam)
      b(0, 0.51, 2.095, 1, 2, 0.14, wood)
      b(0, 1.62, 2.18, 0.72, 0.65, 0.1, lit, true)
      b(0.29, 1.21, 2.21, 0.17, 0.17, 0.12, '#ffe07c', true)
      b(0, 0, 2.36, 1.75, 0.22, 0.91, wood)
      b(0, 0.19, 2.17, 1.62, 0.23, 0.63, plank)
      b(0, 2.99, 0, 4.95, 0.31, 4.08, beam)
      // Each ridge is a stack of narrower blocks, with projecting eaves.
      for (let i = 0; i < 7; i++) {
        const r = 2.59 - i * 0.39
        b(0, 3.27 + i * 0.36, 0, 2 * r - 0.29, 0.38, 3.86, cream)
        b(0, 3.26 + i * 0.36, 1.97, 0.24, 0.38, 0.23, beam)
        for (const a of [-1, 1]) {
          b(a * r, 3.23 + i * 0.36, 0, 0.55, 0.4, 4.88, roof[1])
          b(a * r, 3.47 + i * 0.36, 0, 0.57, 0.19, 4.92, roof[2])
          b(a * r, 3.18 + i * 0.36, 2.47, 0.53, 0.5, 0.18, roof[3])
          for (let k = 0; k < 4; k++)
            b(a * r, 3.656 + i * 0.36, k * 1.2 - 1.8, 0.47, 0.022, 0.74, roof[k % 2 ? 2 : 3])
        }
      }
      b(0, 5.65, 0, 0.45, 0.38, 5.18, roof[1])
      b(0, 5.97, 0, 0.48, 0.11, 5.22, roof[3])
      b(0, 3.43, 2.03, 1.01, 1.14, 0.19, beam)
      b(0, 3.57, 2.15, 0.74, 0.82, 0.09, lit, true)
      b(0, 3.57, 2.21, 0.13, 0.83, 0.1, beam)
      b(1.28, 4.11, -0.95, 0.69, 1.97, 0.76, '#914735')
      b(1.28, 6, -0.95, 0.88, 0.32, 0.93, '#d68954')
      if (!project) steam.push([x + s * 1.28, y + s * 6.32, z - 0.95 * s])
      if (!style || project) {
        for (let k = -4; k <= 4; k++) {
          const color = k % 2 === 0 ? roof[2] : '#ffefc1'
          b(k * 0.54, 2.83, 2.31, 0.54, 0.18, 0.82, color)
          b(k * 0.54, 2.55, 2.83, 0.54, 0.34, 0.31, color)
        }
      }
      if (project && stage >= 0.83) {
        b(0, 6, 0, 0.13, 1.8, 0.13, beam)
        b(
          0.85,
          6.95,
          0,
          1.63,
          0.79,
          0.2,
          style === 0 ? '#ff7545' : style === 2 ? '#cf72ff' : '#66ffc3',
          true,
        )
      }
    }
    function windmill(x, y, z, s) {
      const b = (u, v, w, i, j, k, c, shine) =>
        block(x + u * s, y + v * s, z + w * s, i * s, j * s, k * s, c, shine)
      solid(x, y, z, 4 * s, 8 * s, 4 * s)
      for (let row = 0; row < 4; row++) {
        const d = 4.65 - row * 0.45
        b(0, row * 1.72, 0, d, 1.68, d, row === 0 ? '#d3905b' : cream)
        b(0, row * 1.72 + 1.61, 0, d + 0.3, 0.15, d + 0.3, beam)
        for (const side of [-1, 1]) {
          b((side * d) / 2, row * 1.72 + 0.38, 0, 0.16, 0.9, 0.64, wood)
          b((side * (d + 0.2)) / 2, row * 1.72 + 0.46, 0, 0.1, 0.71, 0.49, lit, true)
          b((side * (d - 0.36)) / 2, row * 1.72, d / 2, 0.22, 1.65, 0.17, beam)
        }
      }
      for (let k = 0; k < 5; k++)
        b(0, 6.86 + 0.48 * k, 0, 4.31 - 0.83 * k, 0.5, 4.31 - 0.83 * k, t.roof[min(3, 1 + floor(k / 2))])
      b(0, 0, 2.33, 1.3, 2.24, 0.2, beam)
      b(0, 0.1, 2.44, 1.05, 1.87, 0.2, wood)
      b(0, 6.35, 1.94, 0.65, 0.71, 1.2, beam)
      mill.push([x, y + 6.35 * s, z + 2.64 * s, s])
    }
    function iceCastle(x, y, z) {
      // Snow-capped gatehouse and a high keep above the pass.
      const stone = '#9ebedf',
        snow = '#e7fdff',
        shade = '#5079a5'
      block(x, y, z, 6.9, 0.56, 5.6, shade)
      block(x, y, z + 0.55, 5.6, 3.6, 2.83, stone)
      block(x, y + 3.55, z + 0.55, 5.87, 0.34, 3, snow)
      block(x, y + 0.43, z + 2, 1.51, 2.12, 0.28, shade)
      block(x, y + 0.51, z + 2.16, 1.16, 1.85, 0.17, wood)
      for (const a of [-1, 1]) {
        block(x + a * 0.35, y + 1.44, z + 2.25, 0.15, 0.21, 0.16, lit, true)
        block(x + a * 1.35, y + 1.5, z + 2.06, 0.21, 1.3, 0.14, t.roof[2])
      }
      for (let i = -4; i <= 4; i++) block(x + 0.57 * i, y + 3.8, z + 1.76, 0.35, 0.57, 0.5, snow)
      function tower(dx, dz, w, h) {
        const u = x + dx,
          v = z + dz
        solid(u, y, v, w, h + 2.1, w)
        block(u, y, v, w, h, w, stone)
        for (let layer = 0; layer < 2; layer++) {
          const k = y + h * (0.27 + layer * 0.42)
          for (const a of [-1, 1]) {
            block(u, k, v + (a * w) / 2, 0.51, 1.14, 0.2, shade)
            block(u, k + 0.08, v + a * (w / 2 + 0.09), 0.34, 0.86, 0.12, lit, true)
            block(u + (a * w) / 2, k, v, 0.21, 1.14, 0.51, shade)
            block(u + a * (w / 2 + 0.09), k + 0.08, v, 0.11, 0.86, 0.34, lit, true)
          }
          block(u, k - 0.3, v, w + 0.2, 0.19, w + 0.2, snow)
        }
        for (let i = 0; i < 7; i++) {
          const width = (w + 0.86) * (1 - i / 7)
          block(u, y + h + i * 0.4, v, width, 0.41, width, i < 2 ? '#365196' : '#4369ba')
          block(u, y + h + i * 0.4 + 0.36, v, width + 0.12, 0.12, width + 0.12, i > 4 ? snow : '#96bef6')
        }
        block(u, y + h + 2.8, v, 0.12, 1.39, 0.12, beam)
        block(u + 0.63, y + h + 3.55, v, 1.2, 0.64, 0.13, '#f53065')
        block(u + 1.32, y + h + 3.43, v, 0.5, 0.6, 0.12, '#bd234f')
        block(u, y + h + 4.2, v, 0.22, 0.24, 0.22, lit, true)
      }
      solid(x, y, z, 6.9, 3.8, 5.6)
      tower(0, -1.3, 3.15, 7.1)
      tower(-2.35, 1.25, 1.98, 4.5)
      tower(2.35, 1.25, 1.98, 4.5)
    }
    if (index === 0) windmill(-15, 1.45, 2, 1.15)
    if (index === 1) {
      // Timber landing stage for the supply balloon.
      solid(-15, 1.45, 2, 5.5, 2.5, 5)
      for (let i = -3; i <= 3; i++) block(-15 + i * 0.87, 2.64, 2, 0.82, 0.24, 5.3, plank)
      for (const x of [-17.55, -12.45])
        for (const z of [-0.4, 4.4]) {
          block(x, 1.45, z, 0.48, 2.22, 0.48, wood)
          block(x, 3.67, z, 0.44, 0.4, 0.44, lit, true)
        }
      for (let i = 0; i < 4; i++) block(-15, 2.55 - i * 0.35, 4.87 + i * 0.43, 2.46, 0.36, 0.5, wood)
      for (let j = 0; j < 6; j++) {
        const x = -17 + (j % 2) * 0.98,
          z = 0.6 + floor(j / 2) * 1.04
        block(x, 2.86, z, 0.9, 0.81, 0.9, wood)
        block(x, 3.14, z, 0.97, 0.2, 0.97, plank)
      }
    }
    if (index === 2) iceCastle(-15, 1.45, 2)
    cottage(15, 1.12, -7, 1.35, index === 0 ? 0 : 2)
    cottage(21, level(21, 1), 1, 0.99, 1)
    cottage(-23, level(-23, -6), -6, 1.03, 3)
    cottage(-11, level(-11, -8), -8, 0.84, 1)
    cottage(3, 0, -10, 0.76, 3)
    cottage(-23, level(-23, 12), 12, 0.97, 2)
    cottage(13, level(13, 13), 13, 0.88, 2)
    cottage(-9, level(-9, 18), 18, 0.91, 0)
    cottage(21, level(21, 11), 11, 0.89, 0)
    cottage(-4, level(-4, 20), 20, 0.79, 3)
    for (const [x, z] of [
      [-11, 7],
      [-5, 2],
      [5, 7],
      [10, 3],
      [11, -4],
      [18, -3],
      [-18, 4],
      [-16, -6],
      [-8, -9],
      [5, -9],
      [-4, 13],
      [8, 12],
      [-16, 11],
      [18, 10],
    ])
      lamp(x, z)
    for (const [x, z, n] of [
      [-19, 7, 6],
      [-13, -4, 5],
      [12, -2, 6],
      [12, 8, 6],
      [-19, 13, 6],
      [-1, -6, 5],
    ])
      fence(x, z, n)
    for (let j = 0; j < 6; j++) {
      for (let i = 0; i < 5; i++) {
        const x = 12 + j,
          z = 0.1 + i * 0.63
        block(x, 0, z, 0.9, 0.08, 0.57, '#9c5a30')
        block(x, 0.08, z, 0.62, 0.4 * random() + 0.12, 0.37, i % 2 ? '#efb246' : '#ffda62')
      }
    }
    for (const cell of grid.values()) {
      const { x, z, y, wet, path } = cell
      if (path || wet || (abs(x) < 6 && abs(z) < 7)) continue
      if (obstacles.some((o) => abs(o.x - x) < o.rx + 0.55 && abs(o.z - z) < o.rz + 0.55)) continue
      const outer = abs(x) > 18 || abs(z) > 14
      if (random() < (outer ? 0.37 : 0.066)) {
        const s = (0.52 + random() * 0.63) * (outer ? 1.25 : 0.9)
        if (random() < 0.67) pine(x, y, z, s)
        else orchard(x, y, z, s)
      } else if (random() < 0.32) {
        const green = pick(t.leaves.slice(1))
        block(x, y, z, 0.14, 0.31, 0.11, green)
        if (random() < 0.43)
          block(x, y + 0.29, z, 0.24, 0.21, 0.23, pick(['#ff8667', '#ffcff3', '#ffe189', '#fff4c9']))
        else block(x + 0.18, y, z + 0.15, 0.13, 0.19, 0.1, green)
      }
    }

    for (let i = 0; i < 85; i++) {
      const x = rand(-53, 48),
        z = -rand(28, 45)
      const h = rand(1, 8) + min(8, abs(x + 11) * 0.28)
      for (let j = 0; j < 4; j++) {
        const width = rand(8, 15) - j * 2.1
        block(x, -24, z, width, 24 + h * (0.32 + 0.22 * j), width, t.leaves[j % 3])
      }
    }
    for (const cell of grid.values()) {
      const { x, z, y, wet } = cell
      if (wet || abs(x) > 28 || abs(z) > 20 || (abs(x) < 3.8 && abs(z) < 3.7)) continue
      if (obstacles.some((o) => abs(o.x - x) < o.rx + 0.25 && abs(o.z - z) < o.rz + 0.25)) continue
      if (x >= 12 && x <= 17 && z >= 0 && z <= 3) continue
      cell.open = true
      cell.routes = []
    }
    for (const q of grid.values())
      if (q.open) {
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const next = tile(q.x + dx, q.z + dz)
          if (next?.open && abs(next.y - q.y) < 0.66) q.routes.push(next)
        }
      }
    // Only dispatch Bits from places with a route back to the project.
    const connected = new Set([tile(-6, 5)])
    for (const cell of connected) for (const next of cell.routes) connected.add(next)
    const roads = [...connected].filter((cell) => cell.routes.length > 1)
    function route(start, target) {
      const queue = [start],
        prev = new Map([[start, null]])
      for (let i = 0; i < queue.length; i++) {
        const cell = queue[i]
        if (cell === target) {
          const path = []
          for (let node = cell; node; node = prev.get(node)) path.push(node)
          return path.reverse()
        }
        for (const next of cell.routes) {
          if (!prev.has(next)) {
            prev.set(next, cell)
            queue.push(next)
          }
        }
      }
      return [start]
    }
    // Check the view ray against a coarse height grid so 2D workers pass
    // behind houses when the visitor turns the world.
    const cover = new Map()
    for (const o of obstacles) {
      for (let z = Math.ceil(o.z - o.rz); z <= o.z + o.rz; z++)
        for (let x = Math.ceil(o.x - o.rx); x <= o.x + o.rx; x++) cover.set(key(x, z), o.top)
    }
    let buildingHeight = 0
    function blocked(x, y, z, eye) {
      for (let i = 1; i < 22; i++) {
        const u = x + i * eye[0],
          v = z + i * eye[2],
          h = y + i * eye[1]
        if (abs(u) < 3.1 && abs(v) < 2.76 && h < buildingHeight - abs(u) * 0.65) return true
        if ((cover.get(key(u, v)) ?? -1) > h) return true
      }
      return false
    }
    const base = boxes.length
    function site(kind, part) {
      boxes.length = base
      buildingHeight = kind == null ? 0 : min(7.5, part * 0.84)
      if (kind == null) {
        // The empty plaza is a fountain, until a project takes its place.
        for (let k = 0; k < 3; k++) {
          block(
            0,
            k * 0.28,
            0,
            4.1 - k * 0.44,
            0.28,
            4.1 - k * 0.44,
            ['#755849', '#d5b996', '#b8a895'][k],
          )
        }
        block(0, 0.84, 0, 2.8, 0.05, 2.8, t.water[1])
        for (let k = 0; k < 4; k++)
          block(
            0,
            0.89 + k * 0.39,
            0,
            1.3 - k * 0.27,
            0.42,
            1.3 - k * 0.27,
            k % 2 ? t.water[2] : t.water[1],
          )
      } else {
        const stage = part / 12
        if (stage < 0.8) {
          block(0, 0.01, 0, 6, 0.12, 5.6, '#4599a5')
          for (let i = -2; i <= 2; i++) {
            block(i, 0.13, 0, 0.04, 0.02, 5.6, '#8bf6fd', true)
            block(0, 0.13, i, 6, 0.02, 0.04, '#8bf6fd', true)
          }
          for (const x of [-3, 3])
            for (const z of [-2.7, 2.7]) {
              block(x, 0.1, z, 0.18, 2 + stage * 5, 0.18, wood)
              block(x, 2.1 + stage * 5, z, 0.24, 0.23, 0.24, lit, true)
            }
          for (const z of [-2.7, 2.7])
            for (let i = 0; i < stage * 3; i++) block(0, 0.85 + 2 * i, z, 6.2, 0.15, 0.19, plank)
        }
        if (part >= 2) cottage(0, 0.06, 0, 1.22, [0, 2, 1][kind], stage, true)
      }
      return boxes
    }
    return { t, grid, tile, level, roads, route, blocked, lights, water, steam, mill, site }
  }
  return { make, rgb, themes }
})()
