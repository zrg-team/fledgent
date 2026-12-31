// A real orthographic camera for the blocks, and a separate pixel-art
// layer for the Team. Only the camera and construction invalidate the mesh.
const Valley = (() => {
  const { cos, sin, max, min, abs, hypot, PI, floor, round } = Math
  const clamp = (n, lo, hi) => max(lo, min(hi, n))
  let terrain = document.querySelector('#terrain'),
    screen = document.querySelector('#actors')
  const scene = document.querySelector('#world'),
    g = screen.getContext('2d')
  let renderer
  function fallback() {
    // A canvas already bound to WebGL cannot also provide a 2D context.
    const replacement = terrain.cloneNode(false)
    terrain.replaceWith(replacement)
    terrain = replacement
    renderer = painter(terrain)
  }
  try {
    renderer = voxelRenderer(terrain)
    terrain.addEventListener(
      'webglcontextlost',
      (e) => {
        e.preventDefault()
        fallback()
        lastSite = ''
        resize(current)
        refresh?.()
      },
      { once: true },
    )
  } catch (err) {
    console.warn('WebGL unavailable, using the canvas renderer.', err)
    fallback()
  }
  const buttons = Array.from(document.querySelectorAll('.agent'))
  const leads = [11, 0, 2]
  const v = {
    w: 1,
    h: 1,
    scale: 1,
    ox: 0,
    oy: 0,
    eye: [],
    right: [],
    up: [],
    project(x, y, z) {
      const u = v.right,
        k = v.up,
        n = v.eye
      return {
        x: v.ox + (x * u[0] + z * u[2]) * v.scale,
        y: v.oy - (x * k[0] + y * k[1] + z * k[2]) * v.scale,
        depth: n[0] * x + n[1] * y + n[2] * z,
      }
    },
  }
  const P = v.project
  let island,
    current = -1,
    crew,
    visible = [],
    oldT = 0,
    lastSite = '',
    dirty = true,
    hover = null,
    chosen = null
  const defaults = { yaw: 0.405, pitch: 0.53, zoom: 1, focus: null }
  const cam = { ...defaults }
  function orient() {
    const { yaw, pitch } = cam
    v.eye = [sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)]
    v.right = [cos(yaw), 0, -sin(yaw)]
    v.up = [-sin(yaw) * sin(pitch), cos(pitch), -cos(yaw) * sin(pitch)]
    v.scale = min(v.w / 24, v.h / 21.5, max(v.w / 46, v.h / 32)) * cam.zoom
    scene.dataset.zoom = cam.zoom.toFixed(2)
    scene.dataset.yaw = cam.yaw.toFixed(3)
    v.ox = v.w * 0.5
    v.oy = v.h * (v.w < 690 ? 0.69 : 0.625)
    if (cam.focus) {
      const anchor = P(...cam.focus)
      v.ox += 0.5 * v.w - anchor.x
      v.oy += 0.61 * v.h - anchor.y
    }
    dirty = true
  }
  const color = ['#ff9872', '#ccff73', '#c7a0ff']
  function image(bit) {
    const pic = document.createElement('canvas')
    pic.width = pic.height = 30
    const ctx = pic.getContext('2d'),
      bytes = atob(bit.data)
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < bytes.length; i++) {
        const c = bytes.charCodeAt(i)
        if (!c) continue
        const x = (i % 28) + 1,
          y = floor(i / 28) + 1
        ctx.fillStyle = pass ? bit.pal[c] : '#122039'
        if (pass) ctx.fillRect(x, y, 1, 1)
        else {
          ctx.fillRect(x - 1, y, 3, 1)
          ctx.fillRect(x, y - 1, 1, 3)
        }
      }
    return pic
  }
  const art = Team.map(image)
  function icon(canvas, id) {
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(art[id], 0, 0, canvas.width, canvas.height)
  }
  function populate() {
    let seed = 3521
    const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296
    const points = [...island.roads]
    for (let i = points.length - 1; i > 0; i--) {
      const j = floor(rand() * (i + 1))
      ;[points[i], points[j]] = [points[j], points[i]]
    }
    // A busy market in the middle, a few travelers on the outer roads.
    const near = points.filter((c) => abs(c.x) < 18 && abs(c.z) < 12)
    const far = points.filter((c) => abs(c.x) >= 18 || abs(c.z) >= 12)
    const mains = [
      [-6, 5],
      [3, 7],
      [11, 4],
    ]
    crew = Team.map((data, i) => {
      const lead = leads.indexOf(i)
      const from = lead < 0 ? (i % 5 < 3 ? near.pop() : far.pop()) : island.tile(...mains[lead])
      return {
        i,
        data,
        lead,
        from,
        home: from,
        shiftX: 0,
        shiftY: 0,
        next: from,
        frac: 0,
        dx: rand() * 0.4 - 0.2,
        dz: rand() * 0.4 - 0.2,
        phase: rand() * PI * 2,
        speed: 1.3 + rand() * 2.15,
        unit: 0.92 + rand() * 0.49,
        wait: rand() * 0.95,
        walking: false,
        route: [],
        task: -1,
        carrying: rand() < 0.34,
        flip: false,
        stride: rand() * PI,
        x: from.x,
        y: from.y,
        z: from.z,
      }
    })
    scene.dataset.bits = crew.length
  }
  function assign(p, stage, helper) {
    const site = stage >= 0 && stage < 3
    const checkpoint = [
      [
        [-5, 3],
        [3, 6],
        [10, 4],
      ],
      [
        [-4, 5],
        [1, 5],
        [9, 5],
      ],
      [
        [-6, 6],
        [3, 7],
        [8, 4],
      ],
    ]
    const point = site && p.lead >= 0 ? island.tile(...checkpoint[stage][p.lead]) : null
    let goal = point?.open ? point : p.home
    p.delivered = false
    p.delivery = p.lead === -1 && site
    if (p.delivery) {
      const lane = [
        [-6, 3],
        [-5, 5],
        [0, 5],
        [-2, 5],
        [0, 6],
        [1, 4],
        [2, 5],
        [4, 5],
        [6, 5],
        [3, -5],
        [-5, -3],
        [-3, -5],
        [-6, 0],
        [3, 4],
        [-4, 1],
        [-6, -3],
      ]
      const dock = island.tile(...lane[helper ? 2 : (p.i * 7 + stage * 5) % lane.length])
      if (dock?.open) goal = dock
      p.carrying = true
    }
    p.route = island.route(p.next, goal).slice(1).reverse()
    p.wait = 0
    p.task = stage
    p.helping = helper
  }
  function update(p, t, dt, stage, active, helper) {
    if (
      (p.task !== stage || helper !== !!p.helping) &&
      (p.lead >= 0 || helper || p.helping || p.i % 7 === 1)
    )
      assign(p, stage, helper)
    const main = p.lead >= 0,
      working = main && active === p.lead
    if ((main || helper) && p.route.length === 0 && p.from === p.next) {
      p.walking = false
      const busy = working || helper ? 0.14 : 0.28
      p.x = p.from.x + sin(t * 1.14 + p.phase) * busy
      p.z = p.from.z + cos(t * 1.1 + p.phase) * busy * 0.25
      p.y = p.from.y
      return
    }
    if (dt === 0) return
    if (p.wait > 0) {
      p.wait -= dt
      return
    }
    p.delivered = false
    p.walking = true
    if (p.from === p.next) {
      let n = p.route.pop()
      if (!n) {
        let pool = p.from.routes.filter((r) => r !== p.prev)
        if (!pool.length) pool = p.from.routes
        const same = pool.find(
          (c) => c.x - p.from.x === p.from.x - p.prev?.x && c.z - p.from.z === p.from.z - p.prev?.z,
        )
        const path = pool.filter((r) => r.path)
        if (same && Math.random() < 0.8) n = same
        else if (path.length && Math.random() < 0.76) n = path[floor(Math.random() * path.length)]
        else n = pool[floor(Math.random() * pool.length)]
      }
      if (!n) return
      p.next = n
    }
    const speed = main ? 4 : helper ? 7.5 : p.speed * (active >= 0 ? 1.5 : 1)
    p.stride += dt * (6 + speed * 3)
    p.frac += dt * speed
    const q = min(1, p.frac),
      u = p.from,
      r = p.next
    p.x = u.x + (r.x - u.x) * q + (main ? 0 : p.dx)
    p.z = u.z + (r.z - u.z) * q + (main ? 0 : p.dz)
    p.y = u.y + (r.y - u.y) * q
    p.flip = (r.x - u.x) * v.right[0] + (r.z - u.z) * v.right[2] < 0
    if (q >= 1) {
      p.prev = p.from
      p.from = p.next
      p.frac -= 1
      if (!p.route.length && p.delivery) {
        p.walking = p.carrying = p.delivery = false
        p.delivered = true
        p.wait = 0.8
        if (!helper) p.route = island.route(p.from, p.home).slice(1).reverse()
      } else if (!p.route.length && Math.random() < 0.096 && !main) {
        p.wait = 0.36 + Math.random() * 0.82
        p.walking = false
        p.carrying = !p.carrying
      }
    }
  }
  function resize(index) {
    const changed = current !== index
    if (changed) {
      chosen = null
      hover = null
      tip.hidden = true
      current = index
      island = Worlds.make(index)
      populate()
      v.fog = Worlds.rgb(island.t.haze)
      island.t.sky.forEach((c, k) => scene.style.setProperty('--sky' + k, c))
      Object.assign(cam, defaults)
      lastSite = ''
    }
    const rect = terrain.getBoundingClientRect()
    if (!changed && v.w === rect.width && v.h === rect.height && lastSite) return
    v.w = rect.width
    v.h = rect.height
    for (const el of [screen, terrain]) {
      const ratio = min(devicePixelRatio || 1, el === terrain ? 1.4 : 1.75)
      el.width = round(v.w * ratio)
      el.height = round(v.h * ratio)
      if (el === screen) g.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    g.imageSmoothingEnabled = false
    orient()
  }

  function glow(x, y, r, c) {
    const gradient = g.createRadialGradient(x, y, 0, x, y, r)
    gradient.addColorStop(0, c + 'aa')
    gradient.addColorStop(1, c + '00')
    g.fillStyle = gradient
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  function face(points, c) {
    g.fillStyle = c
    g.beginPath()
    for (const { x, y } of points) g.lineTo(x, y)
    g.closePath()
    g.fill()
  }
  // A supply balloon made from horizontal pixel slices. Rotate each
  // around the same center, squash for pitch, then stack bottom to top.
  const canopy = []
  function weave() {
    const gold = ['#a64a26', '#d38830', '#fdb548', '#ffdf70', '#fff1af']
    const ivory = ['#c28162', '#e7ac77', '#ffd99e', '#ffecb2', '#fffcda']
    const red = ['#812347', '#b32649', '#e43c48', '#ff5846', '#ff9261']
    for (let y = -15; y <= 13; y++) {
      const c = document.createElement('canvas')
      c.width = c.height = 27
      const ctx = c.getContext('2d')
      const radius = max(3, 12.8 * Math.sqrt(1 - (y / (y < 0 ? 15 : 13)) ** 2))
      for (let x = -13; x <= 13; x++)
        for (let z = -13; z <= 13; z++) {
          const a = ((Math.atan2(z, x) + PI) * 6) / PI
          if (x * x + z * z > (radius - 0.62 * abs(2 * (a % 1) - 1)) ** 2) continue
          const stripe = y < -12 || y === 1 || y === 2 || y >= 12 ? gold : floor(a) % 2 ? red : ivory
          const light = clamp(round(2 + (y + z * 0.35 - x * 0.72) * 0.151), 0, 4)
          ctx.fillStyle = stripe[light]
          ctx.fillRect(x + 13, z + 13, 1, 1)
        }
      canopy.push(c)
    }
  }
  function balloon(t) {
    if (!canopy.length) weave()
    const { x, y } = P(-15 + sin(t * 0.59) * 0.38, 8.45 + 0.36 * sin(t * 1.32), 3.7)
    const s = v.scale * 0.21,
      step = s * cos(cam.pitch)
    for (const side of [-1, 1]) {
      g.strokeStyle = '#4f2b29'
      g.lineWidth = s * 0.58
      g.beginPath()
      g.moveTo(x + side * 9 * s, y + 5 * step)
      g.lineTo(x + side * 3.7 * s, y + 22 * step)
      g.stroke()
    }
    g.fillStyle = '#643137'
    g.fillRect(x - 4 * s, y + 20 * step, 8 * s, 4 * s)
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i % 2 ? '#db823e' : '#b96735'
      g.fillRect(x + (i * 1.8 - 3.6) * s, y + 20 * step + s, s * 1.73, s * 2.5)
    }
    g.fillStyle = '#ffd056'
    g.fillRect(x - 4.5 * s, y + 20 * step, 9 * s, s)
    glow(x, y + 16 * step, 4 * s, '#ffbb52')
    for (let i = 0; i < canopy.length; i++) {
      g.save()
      g.translate(x, y - (i - 15) * step)
      g.scale(s, s * sin(cam.pitch))
      g.rotate(cam.yaw + t * 0.23)
      g.drawImage(canopy[i], -13.5, -13.5)
      g.restore()
    }
  }
  function snow(t) {
    for (let i = 0; i < 144; i++) {
      const y = (i * 0.6823 + t * (0.085 + (i % 4) * 0.016)) % 1
      const x = (i * 0.309 + t * 0.012 + sin(t + i) * 0.009) % 1
      const r = 1 + (i % 3)
      g.fillStyle = i % 2 ? '#ffffff9c' : '#ffffffdd'
      g.fillRect(x * v.w, y * v.h, r, r)
    }
  }
  function details(t, progress) {
    if (current === 1) balloon(t)
    const s = v.scale
    for (const [x, y, z, k] of island.mill) {
      for (let n = 0; n < 4; n++) {
        const a = t * 0.53 + (n * PI) / 2
        const m = (r, u) => P(x + k * (r * cos(a) + u * sin(a)), y + k * (r * sin(a) - u * cos(a)), z)
        function strip(r, l, u, h, c) {
          face([m(r, u), m(r + l, u), m(r + l, u + h), m(r, u + h)], c)
        }
        strip(-0.17, 4.64, -0.14, 0.28, '#5a281e')
        strip(1.4, 2.97, 0.13, 0.89, '#fff0b4')
        for (let j = 0; j < 5; j++) strip(1.4 + j * 0.72, 0.07, 0.13, 0.89, '#d58352')
        strip(-0.34, 0.68, -0.34, 0.68, '#ffd485')
      }
    }
    for (const xyz of island.lights) {
      const p = P(...xyz)
      glow(p.x, p.y, s * 0.85, '#ffb83d')
    }
    for (const [x, y, z] of island.steam)
      for (let j = 0; j < 4; j++) {
        const f = (t * 0.35 + j * 0.25) % 1,
          p = P(x + f * 1.12, y + f * 2.8, z)
        g.fillStyle = 'rgba(255,241,235,' + 0.4 * (1 - f) + ')'
        g.fillRect(p.x, p.y, s * (0.22 + f * 0.33), -s * (0.22 + f * 0.33))
      }
    for (let i = 0; i < island.water.length; i += 3) {
      const [x, y, z] = island.water[i]
      const f = (t * 0.59 + i * 0.537) % 1,
        p = P(x, y, z + f * 0.94 - 0.46)
      g.fillStyle = 'rgba(194,255,255,' + 0.65 * sin(f * PI) + ')'
      g.fillRect(p.x, p.y, s * 0.35, 2)
    }
    if (progress < 0) {
      for (let j = 0; j < 9; j++) {
        const f = (t * 0.87 + j * 0.234) % 1,
          p = P(sin(j * 3) * f, 2.27 + f * 1.4 - f * f * 2.8, cos(j * 3) * f)
        g.fillStyle = '#b3fff8'
        g.fillRect(p.x, p.y, 0.1 * s, 0.1 * s)
      }
    }
  }

  // Give the work crews different destinations around the construction site.
  // Offset adjacent walking lanes smoothly without jumping between cells.
  function makeRoom(dt) {
    for (let i = 0; i < visible.length; i++) {
      const p = visible[i]
      if (p.lead >= 0) continue
      let dx = 0,
        dy = 0
      for (const q of visible) {
        if (q === p) continue
        const x = p.px - q.px,
          y = p.py - p.size * 0.37 - (q.py - q.size * 0.37)
        const r = (q.size + p.size) * (q.lead >= 0 ? 0.44 : 0.33)
        if (abs(x) > r || abs(y) > r) continue
        const distance = Math.sqrt(x * x + y * y) || 0.1
        if (distance > r) continue
        const strength = (r - distance) * (q.lead >= 0 ? 1 : 0.55)
        dx += (x / distance) * strength
        dy += (y / distance) * strength
      }
      const blend = 1 - Math.exp(-12 * dt)
      const limit = p.size * 0.62
      p.shiftX += (clamp(dx, -limit, limit) - p.shiftX) * blend
      p.shiftY += (clamp(dy, -limit, limit) - p.shiftY) * blend
    }
    for (const p of visible) {
      p.px += p.shiftX
      p.py += p.shiftY
    }
  }
  function signals(t, active, progress, helper) {
    if (active < 0) return
    const s = v.scale
    const target = P(0, 1 + min(1, progress * 1.35) * 6, 0)
    const origin =
      visible.includes(crew[helper]) && floor(t * 1.42) % 2 ? crew[helper] : crew[leads[active]]
    if (!visible.includes(origin)) return
    for (let j = 0; j < 9; j++) {
      const f = (1 + t * 1.42 - j * 0.029) % 1
      const x = origin.px + (target.x - origin.px) * f
      const y =
        origin.py -
        origin.size * 0.55 +
        (target.y - origin.py + origin.size * 0.55) * f -
        sin(f * PI) * s * 2.8
      g.fillStyle = color[active]
      g.globalAlpha = 1 - j * 0.105
      const r = j === 0 ? s * 0.21 : s * 0.11
      g.fillRect(x - r / 2, y - r / 2, r, r)
      if (j === 0) glow(x, y, s * 0.38, color[active])
    }
    g.globalAlpha = 1
    for (let k = 0; k < 8; k++) {
      const f = (t * 1.5 + k / 8) % 1,
        x = target.x + sin(5 * k) * s * f * 1.6,
        y = target.y - (f - f * f) * s * 6
      g.fillStyle = k % 2 ? '#fff9a8' : color[active]
      g.fillRect(x, y, 3, 3)
    }
  }
  function paintCrowd(t, dt, m) {
    const s = v.scale,
      building = m.kind !== null,
      stage = building ? min(3, floor(m.progress * 3)) : -1
    const active = stage >= 0 && stage < 3 ? m.lead : -1
    const top = document.fullscreenElement && !building ? 0.1 : 0.32
    const mobile = v.w < 681
    visible = []
    for (const p of crew) {
      update(p, t, dt, stage, active, p.i === m.helper)
      const anchor = P(p.x, p.y, p.z)
      const primary = p.lead >= 0,
        selected = p === chosen || p.i === m.helper
      let size = primary
        ? clamp(s * 2.8, 44, 132)
        : selected
          ? clamp(s * 2.05, 40, 120)
          : clamp(s * p.unit, 19, 84)
      if (!primary && anchor.depth > 8) size *= 1.08
      const lift = primary ? sin(t * 3 + p.phase) * 1.7 : sin(t * 2 + p.phase) * 0.7
      const bob = p.walking ? abs(sin(p.stride)) * size * 0.086 : lift
      const under =
        anchor.x < -size ||
        anchor.x > v.w + size ||
        anchor.y < -size ||
        anchor.y > v.h + size ||
        (!selected && !primary && island.blocked(p.x, p.y + p.unit * 0.55, p.z, v.eye)) ||
        (!selected && !primary && anchor.y < v.h * top)
      if (primary) {
        const el = buttons[p.lead]
        const half = mobile ? 32 : 54
        el.hidden =
          under ||
          anchor.y - size < v.h * (top - 0.02) ||
          anchor.y > v.h * 0.94 ||
          anchor.x < half ||
          anchor.x > v.w - half
        if (!under)
          el.style.transform =
            'translate3d(' + anchor.x + 'px,' + anchor.y + 'px,0) translate(-50%,-100%)'
      }
      if (under) continue
      const party = m.party ? abs(sin(t * 9 + p.phase)) * s * 0.68 : 0
      Object.assign(p, { px: anchor.x, py: anchor.y, depth: anchor.depth, size, bob: bob + party })
      visible.push(p)
    }
    makeRoom(dt)
    visible.sort((a, b) => (a.lead >= 0) - (b.lead >= 0) || a.depth - b.depth)
    for (const p of visible) {
      const { px: x, py: y, size, bob } = p,
        main = p.lead >= 0,
        focus = p === hover || p === chosen || p.i === m.helper
      g.beginPath()
      g.ellipse(x, y - size * 0.023, size * 0.32, size * 0.098, 0, 0, PI * 2)
      g.fillStyle = '#16213668'
      g.fill()
      if ((main && active === p.lead) || focus)
        glow(x, y - size * 0.43, size * 0.82, main ? color[p.lead] : '#f4ff78')
      g.save()
      g.translate(x, y + size * 0.037 - bob)
      g.rotate(p.walking ? sin(p.stride) * 0.06 : main ? sin(t * 3 + p.phase) * 0.045 : 0)
      if (p.flip) g.scale(-1, 1)
      g.drawImage(art[p.i], -size / 2, -size, size, size)
      if (p.carrying && !main) {
        g.fillStyle = '#773b1d'
        g.fillRect(size * 0.11, -size * 0.38, size * 0.3, size * 0.29)
        g.fillStyle = '#e1953c'
        g.fillRect(size * 0.13, -size * 0.36, size * 0.26, size * 0.24)
        g.fillStyle = '#ffdd78'
        g.fillRect(size * 0.13, -size * 0.36, size * 0.26, size * 0.07)
      }
      g.restore()
      if (!main && p.delivered && size >= 17) {
        const r = size * 0.11
        g.fillStyle = '#0c2636'
        g.fillRect(x - 3 * r, y - size - 5 * r, 6 * r, 5 * r)
        g.fillStyle = '#c2ff6c'
        for (let i = -2; i <= 1; i++) g.fillRect(x + i * r, y - size - (1.7 + abs(i + 1)) * r, r, r)
      } else if (
        !main &&
        (p.wait > 0.05 || focus) &&
        y > v.h * 0.4 &&
        y < v.h * 0.9 &&
        p.i % 3 === 0 &&
        size >= 22
      ) {
        const r = size * 0.22
        g.fillStyle = '#152738'
        g.fillRect(x - r, y - size - 2 * r, 2 * r, 2 * r)
        g.fillStyle = '#d4ff69'
        for (let k = -1; k <= 1; k++)
          g.fillRect(x + k * 0.55 * r - 1, y - size - r + sin(8 * t + k) * 2, 2, 2)
      }
      if (p === chosen || (p.i === m.helper && !main)) {
        g.fillStyle = '#d3ff64'
        const pointer = y - size - 16 + sin(t * 5) * 3
        for (let i = -3; i <= 3; i++) g.fillRect(x + i * 3, pointer - abs(i) * 3, 3, 5)
      }
      if (main) {
        const el = buttons[p.lead]
        el.style.setProperty('--feet', round(size * 0.86) + 'px')
      }
    }
    signals(t, active, m.progress, m.helper)
    if (hover) {
      if (!visible.includes(hover) || !inside(hover, pointerX, pointerY)) {
        hover = null
        tip.hidden = true
        screen.style.cursor = 'grab'
      } else positionTip()
    }
    if (m.party) {
      for (let i = 0; i < 120; i++) {
        const f = m.party,
          q = P(sin(i * 5) * f * (2 + (i % 5)), 4 + ((i % 11) + 4) * f - 7.4 * f * f, cos(i * 5) * f * 4)
        if (q.y > P(0, 0, 4).y) continue
        g.fillStyle = color[i % 3]
        g.fillRect(q.x, q.y, 5, 8)
      }
    }
  }
  function draw(t, m) {
    const dt = clamp(t - oldT, 0, 0.07)
    oldT = t
    const step = floor(m.progress * 12)
    const id = m.kind === null ? 'plaza' : m.kind + '-' + step
    if (id !== lastSite) {
      renderer.set(island.site(m.kind, step))
      lastSite = id
      dirty = true
    }
    if (dirty) {
      renderer.render(v)
      dirty = false
    }
    g.clearRect(0, 0, v.w, v.h)
    details(t, m.kind === null ? -1 : m.progress)
    paintCrowd(t, dt, m)
    if (current === 2) snow(t)
  }

  // World controls are independent of simulation time, including while paused.
  let refresh, inspect, drag, orbitFrame
  const tip = document.querySelector('#tip')
  function orbit(yaw, vertical) {
    chosen = null
    cam.yaw += yaw
    cam.pitch = clamp(cam.pitch + vertical, 0.3, 0.95)
    orient()
    if (!orbitFrame)
      orbitFrame = requestAnimationFrame(() => {
        orbitFrame = 0
        refresh()
      })
  }
  function zoom(multiplier) {
    cam.zoom = clamp(cam.zoom * multiplier, 0.72, 2.25)
    orient()
    refresh()
  }
  function reset() {
    Object.assign(cam, defaults)
    chosen = null
    hover = null
    tip.hidden = true
    orient()
    refresh()
  }
  function find(id) {
    const p = crew[id]
    Object.assign(cam, defaults, { zoom: 1.45, focus: [p.x, p.y, p.z] })
    chosen = p
    orient()
    refresh()
  }
  let pointerX, pointerY
  const inside = (p, x, y) =>
    abs(p.px - x) < max(13, p.size * 0.46) && y < p.py + 3 && y > p.py - p.size - 2
  function hit(e) {
    const rect = screen.getBoundingClientRect()
    pointerX = e.clientX - rect.left
    pointerY = e.clientY - rect.top
    return visible.findLast((p) => inside(p, pointerX, pointerY))
  }
  function positionTip() {
    const above = hover.py - hover.size - 10
    tip.style.left = clamp(hover.px, 96, v.w - 96) + 'px'
    tip.style.top = (above < v.h * 0.43 ? hover.py + 43 : above) + 'px'
  }
  function controls(redraw, select) {
    refresh = redraw
    inspect = select
    document.querySelector('#in').onclick = () => zoom(1.2)
    document.querySelector('#out').onclick = () => zoom(1 / 1.2)
    document.querySelector('#reset').onclick = reset
    screen.onpointerdown = (e) => {
      if (e.button !== 0) return
      screen.setPointerCapture(e.pointerId)
      tip.hidden = true
      hover = null
      chosen = null
      drag = {
        x: e.clientX,
        y: e.clientY,
        id: e.pointerId,
        yaw: cam.yaw,
        pitch: cam.pitch,
        turned: false,
      }
    }
    screen.onpointermove = (e) => {
      if (drag && e.pointerId === drag.id) {
        const dx = e.clientX - drag.x,
          dy = e.clientY - drag.y
        if (hypot(dx, dy) > 5) drag.turned = true
        if (drag.turned) {
          cam.yaw = drag.yaw
          cam.pitch = drag.pitch
          orbit((-dx * 4.2) / v.w, (dy * 1.25) / v.h)
        }
      } else if (!drag) {
        hover = hit(e)
        screen.style.cursor = hover ? 'pointer' : 'grab'
        tip.hidden = !hover
        if (hover) {
          tip.textContent = hover.data.name + ' · ' + hover.data.title
          positionTip()
        }
      }
    }
    screen.onpointerup = (e) => {
      if (!drag || e.pointerId !== drag.id) return
      if (!drag.turned) {
        const p = hit(e)
        if (p) inspect(p.i)
      }
      drag = null
      tip.hidden = true
      hover = null
    }
    screen.onpointerleave = () => {
      hover = null
      tip.hidden = true
    }
    screen.onpointercancel = () => {
      drag = null
    }
    document.addEventListener('keydown', (e) => {
      if (
        document.querySelector('dialog[open]') ||
        scene.getBoundingClientRect().bottom < 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') orbit(e.key === 'ArrowLeft' ? -0.16 : 0.16, 0)
      else if (e.key === '+' || e.key === '=') zoom(1.15)
      else if (e.key === '-') zoom(1 / 1.15)
      else if (e.key === '0') reset()
      else return
      e.preventDefault()
    })
  }
  return { resize, draw, icon, leads, controls, reset, find, names: Worlds.themes.map((t) => t.name) }
})()
