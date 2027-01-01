/** Draws the star system: shadows first, then the planets, then what a lens and the eye add to it. */
Fl.renderer = (canvas) => {
  const kit = Fl.gl(canvas)
  if (!kit) return null
  const { gl } = kit,
    S = Fl.shaders,
    M = Fl.math,
    { clamp } = M
  // From a strong graphics card to an old phone. `pixels` is how many the world may have, `fine` how many of them
  // may become one pixel of the screen in each direction. The page measures at the start which one fits.
  const levels = [
    { samples: 4, shadow: 4096, ao: true, lens: true, rays: true, pixels: 8.4e6, fine: 2 },
    { samples: 4, shadow: 3072, ao: true, lens: true, rays: true, pixels: 4.4e6, fine: 1.5 },
    { samples: 4, shadow: 2048, ao: true, lens: true, rays: false, pixels: 2.3e6, fine: 1 },
    { samples: 4, shadow: 2048, ao: false, lens: false, rays: false, pixels: 1.5e6, fine: 1 },
    { samples: 0, shadow: 1024, ao: false, lens: false, rays: false, pixels: 0.8e6, fine: 1 },
  ]
  const programs = {
    box: kit.program(S.boxVertex, S.boxFragment),
    boxShade: kit.program(S.boxVertex, S.none, '#define DEPTH\n'),
    sprite: kit.program(S.spriteVertex, S.spriteFragment),
    spriteShade: kit.program(S.spriteVertex, S.spriteShade, '#define DEPTH\n'),
    plate: kit.program(S.plateVertex, S.plateFragment),
    space: kit.program(S.cover, S.spaceFragment),
    sky: kit.program(S.cover, S.skyFragment),
    halo: kit.program(S.haloVertex, S.haloFragment),
    ao: kit.program(S.cover, S.aoFragment, '#define TAPS 12\n'),
    aoBlur: kit.program(S.cover, S.aoBlur),
    even: kit.program(S.cover, S.evenFragment),
    down: kit.program(S.cover, S.downFragment),
    up: kit.program(S.cover, S.upFragment),
    lens: kit.program(S.cover, S.lensFragment, '#define STEP 1.1\n'),
    rays: kit.program(S.cover, S.raysFragment),
    last: kit.program(S.cover, S.lastFragment),
  }
  const GROUPS = 96
  const frame = kit.block(0, 120),
    groups = kit.block(1, GROUPS * 12)
  const G = groups.data
  for (let g = 0; g < GROUPS; g++) {
    G[g * 12 + 3] = 1
    G[g * 12 + 7] = 1
    G[g * 12 + 11] = 1
  }
  let level = 0,
    width = 0,
    height = 0,
    fine = 1,
    roof = 0, // how many pixels a picture may have, once a level was measured
    pane = [2, 2], // the part of the canvas that is in the window
    shadow = null,
    made = null

  function free() {
    if (!made) return
    // What a level does not use is `false`.
    for (const t of [made.world, made.rough, made.flat, made.ao, made.ao2, made.soft, made.half, made.rays, ...made.bloom])
      if (t) t.free()
    made = null
  }
  function prepare() {
    const q = levels[level]
    free()
    if (shadow?.size !== q.shadow) {
      if (shadow) {
        gl.deleteFramebuffer(shadow.fb)
        gl.deleteTexture(shadow.z)
      }
      shadow = kit.shadowTarget(q.shadow)
    }
    const w = width,
      h = height,
      hw = Math.ceil(w / 2),
      hh = Math.ceil(h / 2),
      W = Math.round(w * fine),
      H = Math.round(h * fine)
    made = {
      // Where the world is twice as fine anyway, two samples are enough.
      world: kit.smoothTarget(W, H, fine > 1.6 ? 2 : q.samples),
      rough: kit.target(W, H, kit.formats.world, true),
      flat: kit.target(w, h),
      ao: q.ao && kit.target(hw, hh, kit.formats.small),
      ao2: q.ao && kit.target(hw, hh, kit.formats.small),
      half: q.lens && kit.target(hw, hh),
      soft: q.lens && kit.target(hw, hh),
      rays: q.rays && kit.target(Math.ceil(w / 4), Math.ceil(h / 4)),
      bloom: [],
    }
    for (let i = 0, bw = hw, bh = hh; i < 5 && bw > 8 && bh > 8; i++) {
      made.bloom.push(kit.target(bw, bh))
      bw = Math.ceil(bw / 2)
      bh = Math.ceil(bh / 2)
    }
  }
  /** The size of the window that the picture fills, without what `resize` did to the canvas. */
  function room() {
    canvas.style.width = canvas.style.height = ''
    const { width, height } = canvas.getBoundingClientRect()
    return { width, height }
  }
  /**
   * Follows the size of the window, with no more pixels than the graphics card can fill. Before the first picture
   * nothing is made: whoever asks the graphics card for something then waits until all programs are compiled.
   */
  function resize(first) {
    const box = room()
    if (!made && !first) return box
    const dpr = Math.min(window.devicePixelRatio || 1, 2),
      q = levels[level],
      most = roof || q.pixels
    const fit = (w, h, pixels) => {
      const full = [Math.max(2, w * dpr), Math.max(2, h * dpr)],
        less = Math.min(1, Math.sqrt(pixels / (full[0] * full[1])))
      return full.map((n) => Math.round(n * less))
    }
    // A canvas is empty for a moment when it gets another size, and WebKit may not show it again. So it gets one that
    // is enough for every window on this screen, and the window shows a part of it.
    if (first) {
      const { width: a, height: b } = screen,
        turns = matchMedia('(hover: none)').matches ? [[b, a]] : []
      const all = [[box.width, box.height], [a, b], [a, b * 0.75], [a / 2, b], ...turns].map(([w, h]) => fit(w, h, most)),
        [cw, ch] = [0, 1].map((k) => Math.max(...all.map((n) => n[k])))
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw
        canvas.height = ch
      }
    }
    const free = fit(box.width, box.height, most),
      k = Math.min(1, canvas.width / free[0], canvas.height / free[1])
    pane = free.map((n) => Math.floor(n * k))
    canvas.style.width = (box.width * canvas.width) / pane[0] + 'px'
    canvas.style.height = (box.height * canvas.height) / pane[1] + 'px'
    const less = Math.min(1, Math.sqrt(q.pixels / (pane[0] * pane[1]))),
      [w, h] = pane.map((n) => Math.round(n * less)),
      more = clamp(Math.floor(Math.sqrt(q.pixels / (w * h)) * 8) / 8, 1, q.fine)
    if (w === width && h === height && more === fine && made) return box
    fine = more
    width = w
    height = h
    prepare()
    return box
  }
  function setLevel(n) {
    if (n === level || !levels[n]) return
    level = n
    width = 0
    resize()
  }
  /** The level that was measured. From now on the canvas keeps its size, whatever the level does. */
  function begin(n) {
    level = n
    roof = levels[n].pixels
    width = 0
    resize(true)
  }

  /** Moves a group of boxes: `turn` is a rotation, `glow` how bright its windows are. */
  function group(g, { move = [0, 0, 0], size = 1, turn = [0, 0, 0, 1], pivot = [0, 0, 0], glow = 1 }) {
    G.set([...move, size, ...turn, ...pivot, glow], g * 12)
  }
  const centerOf = (p) => {
    if (!p.group) return p.middle
    const o = p.group * 12,
      q = G.subarray(o + 4, o + 8),
      pivot = [G[o + 8], G[o + 9], G[o + 10]],
      size = G[o + 3]
    return M.add(
      M.add(pivot, [G[o], G[o + 1], G[o + 2]]),
      M.rotate(q, M.times(M.sub(p.middle, pivot), size)),
    )
  }

  // ---- Space ---------------------------------------------------------------------------------------------------------
  /** The clouds between the stars all around, painted once. */
  let space = null
  function paintSpace() {
    const wide = level > 2 ? 1024 : 2048
    space = kit.target(wide, wide / 2, kit.formats.world)
    gl.bindTexture(gl.TEXTURE_2D, space.tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.bindFramebuffer(gl.FRAMEBUFFER, space.fb)
    gl.viewport(0, 0, space.w, space.h)
    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    programs.space.use()
    kit.cover()
  }
  /** What stands nowhere on a planet: everything is open there, and it has no lamps. */
  const open = (() => {
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_3D, tex)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]))
    return tex
  })()
  const nowhere = { at: [0, 0, 0], lamps: 0, wave: [0, 0, 0, 1e6], tone: [0, 0, 0, 0], air: [0, 0, 0, 1], light: open, mess: open }

  const HALOS = 64,
    halo = { data: new Float32Array(HALOS * 8), vao: gl.createVertexArray() }
  halo.buffer = kit.buffer(gl.ARRAY_BUFFER, halo.data.byteLength, gl.DYNAMIC_DRAW)
  gl.bindVertexArray(halo.vao)
  for (const i of [0, 1]) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16)
    gl.vertexAttribDivisor(i, 1)
  }
  gl.bindVertexArray(null)

  function draw(scene) {
    if (!made) resize(true)
    const q = levels[level],
      { camera, light } = scene
    const aspect = width / height
    const { eye, at, fov, shift = [0, 0], near = 1, far = 900 } = camera
    const lens = M.perspective(fov, aspect, near, far, shift),
      view = M.multiply(lens, M.lookAt(eye, at, camera.up)),
      back = M.invert(view)
    // The picture of the shadows covers what the camera looks at, in whole pixels so that nothing flickers.
    const reach = light.reach,
      texel = (2 * reach) / q.shadow,
      deepest = reach + 60
    const sunView = M.lookAt(light.sun, [0, 0, 0], Math.abs(light.sun[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0])
    const c = light.center,
      along = (i) => sunView[i] * c[0] + sunView[4 + i] * c[1] + sunView[8 + i] * c[2]
    sunView[12] = -Math.round(along(0) / texel) * texel
    sunView[13] = -Math.round(along(1) / texel) * texel
    sunView[14] = -deepest - along(2)
    const shade = M.multiply(M.orthographic(reach, 0, 2 * deepest), sunView)
    const uv = M.multiply(new Float32Array([0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0.5, 1]), shade)

    const F = frame.data
    F.set(view, 0)
    F.set(back, 16)
    F.set(uv, 32)
    F.set([...eye, scene.seconds % 3600], 48)
    F.set([...light.sun, light.stars], 52)
    F.set([...light.color, light.warm], 56)
    F.set([...light.star.at, light.star.reach], 60)
    F.set([...light.star.color, 0], 64)
    F.set([...light.haze, light.thick], 68)
    F.set([...light.above, light.clear], 72)
    F.set([...light.below, texel], 76)
    F.set([...scene.room.min, scene.room.cell], 80)
    F.set([...scene.room.size, 0], 84)
    for (let i = 0; i < 4; i++) {
      const p = scene.points?.[i]
      F.set(p ? [...p.at, p.reach] : [0, 0, 0, 0], 88 + i * 4)
      F.set(p ? [...p.color, 0] : [0, 0, 0, 0], 104 + i * 4)
    }
    frame.send()
    groups.send()
    if (!space) paintSpace()

    const planes = []
    for (let i = 0; i < 3; i++)
      for (const s of [1, -1]) {
        const p = [0, 1, 2, 3].map((k) => view[k * 4 + 3] + s * view[k * 4 + i]),
          l = Math.hypot(p[0], p[1], p[2])
        planes.push(p.map((x) => x / l))
      }
    const seen = (m, r) => planes.every((p) => p[0] * m[0] + p[1] * m[1] + p[2] * m[2] + p[3] > -r)
    const lit = (m, r) => {
      const x = shade[0] * m[0] + shade[4] * m[1] + shade[8] * m[2] + shade[12],
        y = shade[1] * m[0] + shade[5] * m[1] + shade[9] * m[2] + shade[13],
        z = shade[2] * m[0] + shade[6] * m[1] + shade[10] * m[2] + shade[14],
        k = r / reach
      return Math.abs(x) < 1 + k && Math.abs(y) < 1 + k && Math.abs(z) < 1 + r / deepest
    }
    let drawn = 0
    // What is near comes first, so that the graphics card does not paint what is hidden behind it.
    const order = [],
      worlds = [...scene.worlds, { ...nowhere, batches: scene.free }]
    for (const o of worlds) {
      let first = 1e9
      const from = order.length
      for (const b of o.batches) {
        if (!b.shown) continue
        for (const p of b.parts) {
          if (!p.count || (p.group && G[p.group * 12 + 3] <= 0)) continue
          const m = M.add(centerOf(p), o.at),
            r = p.radius * (p.group ? Math.max(1, G[p.group * 12 + 3]) : 1)
          const far = Math.hypot(m[0] - eye[0], m[1] - eye[1], m[2] - eye[2]) - r
          first = Math.min(first, far)
          order.push({ o, b, p, m, r, far, first: 0 })
        }
      }
      for (let i = from; i < order.length; i++) order[i].first = first
    }
    // One planet after the other: for each of them the graphics card needs other light.
    order.sort((a, b) => a.first - b.first || a.far - b.far)
    /** Tells a program about the planet on which the next things stand. */
    const stand = (program, o, shading) => {
      program.set({ uHere: [...o.at, o.lamps], uWave: o.wave })
      if (shading) return
      program.set({ uTone: o.tone, uAir: o.air }).bind('uLight', 1, o.light, gl.TEXTURE_3D).bind('uMess', 3, o.mess, gl.TEXTURE_3D)
    }
    const boxes = (program, check, shading) => {
      let batch = null,
        here = null
      for (const { o, b, p, m, r } of order) {
        if (!check(m, r) || (shading && b.bright)) continue
        if (o !== here) stand(program, o, shading)
        if (b !== batch) program.set({ uClock: [b.clock, b.arc, b.turns, b.leaves ? 1 : b.waits ? 2 : 0], uRoom: b.room ?? 0 })
        here = o
        batch = b
        gl.bindVertexArray(p.vao)
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 18, p.count)
        drawn += p.count
      }
    }

    gl.disable(gl.BLEND)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fb)
    gl.viewport(0, 0, shadow.size, shadow.size)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.POLYGON_OFFSET_FILL)
    gl.polygonOffset(1.6, 2.5)
    boxes(programs.boxShade.use(), lit, true)
    for (const o of scene.worlds) if (o.crew?.count && lit(o.at, 30)) o.crew.draw({ shade: true, program: programs.spriteShade, sun: light.sun, stand: (p) => stand(p, o, true) })
    gl.disable(gl.POLYGON_OFFSET_FILL)

    gl.bindFramebuffer(gl.FRAMEBUFFER, made.world.fb)
    gl.viewport(0, 0, made.world.w, made.world.h)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    boxes(programs.box.use().bind('uShadow', 0, shadow.z).set({ uHot: scene.hot, uGlow: scene.glow }), seen)
    for (const o of scene.worlds) if (o.crew?.count && seen(o.at, 30)) o.crew.draw({ program: programs.sprite, camera, soft: q.samples > 0, stand: (p) => stand(p.bind('uShadow', 0, shadow.z), o) })
    // Space comes last: only where nothing else is.
    gl.depthMask(false)
    programs.sky.use().bind('uSpace', 0, space.tex).set({ uGalaxy: scene.galaxy.at, uDisc: scene.galaxy.up })
    kit.cover()
    gl.depthMask(true)
    if (scene.plates?.count) {
      gl.enable(gl.BLEND)
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE)
      gl.depthMask(false)
      scene.plates.draw(programs.plate.use(), kit)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    }

    const { w: W, h: H } = made.world
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, made.world.fb)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, made.rough.fb)
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.DEPTH_BUFFER_BIT, gl.NEAREST)
    gl.disable(gl.DEPTH_TEST)
    const pass = (t, program, values) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t?.fb ?? null)
      if (t) gl.viewport(0, 0, t.w, t.h)
      else gl.viewport(0, canvas.height - pane[1], ...pane)
      return program.use().set(values)
    }
    const eyeLens = { uLens: [1 / lens[0], 1 / lens[5], near, far], uShift: shift },
      deep = made.rough.z
    pass(made.flat, programs.even, { uStep: [fine > 1 ? (fine * 0.35) / W : 0, fine > 1 ? (fine * 0.35) / H : 0] }).bind('uImage', 0, made.rough.tex)
    kit.cover()
    // Soft light around the planets, the project and the ship lies over the finished picture.
    const halos = (scene.halos ?? []).slice(0, HALOS)
    if (halos.length) {
      halos.forEach((o, i) => halo.data.set([...o.at, o.size, ...o.color, o.kind ?? 0], i * 8))
      gl.bindBuffer(gl.ARRAY_BUFFER, halo.buffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, halo.data, 0, halos.length * 8)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      pass(made.flat, programs.halo, { ...eyeLens, uSize: [made.flat.w, made.flat.h] }).bind('uDepth', 0, deep)
      gl.bindVertexArray(halo.vao)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, halos.length)
      gl.bindVertexArray(null)
      gl.disable(gl.BLEND)
    }
    if (made.ao) {
      pass(made.ao, programs.ao, { ...eyeLens, uReach: scene.reach ?? 0.9 }).bind('uDepth', 0, deep)
      kit.cover()
      pass(made.ao2, programs.aoBlur, eyeLens).bind('uDepth', 0, deep).bind('uImage', 1, made.ao.tex)
      kit.cover()
    }
    made.bloom.forEach((t, i) => {
      pass(t, programs.down, { uFirst: i ? 0 : 1.15 }).bind('uImage', 0, i ? made.bloom[i - 1].tex : made.flat.tex)
      kit.cover()
    })
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    for (let i = made.bloom.length - 2; i >= 0; i--) {
      pass(made.bloom[i], programs.up, { uMuch: 0.9 }).bind('uImage', 0, made.bloom[i + 1].tex)
      kit.cover()
    }
    gl.disable(gl.BLEND)
    const f = scene.focus,
      scale = height / 900,
      focus = [f.far, f.much * scale, (f.most ?? 7) * scale, (f.all ?? 0) * scale]
    if (made.soft) {
      pass(made.half, programs.down, { uFirst: 0 }).bind('uImage', 0, made.flat.tex)
      kit.cover()
      pass(made.soft, programs.lens, { ...eyeLens, uFocus: focus })
        .bind('uDepth', 0, deep)
        .bind('uImage', 1, made.half.tex)
      kit.cover()
    }
    let rays = 0
    if (made.rays && light.rays > 0.01) {
      const s = M.project(view, light.star.at)
      if (s[2] > 0 && Math.abs(s[0]) < 1.6 && Math.abs(s[1]) < 1.6) {
        rays = 1
        pass(made.rays, programs.rays, { uSource: [s[0] / 2 + 0.5, s[1] / 2 + 0.5, light.rays, aspect] }).bind('uImage', 0, made.flat.tex)
        kit.cover()
      }
    }
    const g = scene.grade
    const last = pass(null, programs.last, {
      ...eyeLens,
      uFocus: focus,
      uGrade: [g.exposure, g.color, g.glow, g.corners],
      uFade: scene.fade ?? [0, 0, 0, 0],
      uVeil: scene.veil.slice(0, 4),
      uVeil2: scene.veil.slice(4),
      uUse: [made.ao ? 0.85 : 0, made.soft ? 1 : 0, rays, 0],
    })
    last.bind('uDepth', 0, deep).bind('uImage', 1, made.flat.tex).bind('uBloom', 2, made.bloom[0].tex)
    last
      .bind('uAo', 3, made.ao2?.tex ?? made.bloom[0].tex)
      .bind('uSoft', 4, made.soft?.tex ?? made.bloom[0].tex)
      .bind('uRays', 5, made.rays?.tex ?? made.bloom[0].tex)
    kit.cover()
    return { view, back, drawn }
  }
  /** How long the graphics card needs for one picture, in milliseconds. The first one only wakes everything up. */
  function measure(scene, times = 3) {
    draw(scene)
    kit.finish()
    let from = performance.now()
    draw(scene)
    kit.finish()
    const one = performance.now() - from
    if (one > 120) return one
    from = performance.now()
    for (let i = 0; i < times; i++) draw(scene)
    kit.finish()
    return (performance.now() - from) / times
  }
  return {
    kit, draw, resize, begin, group, levels, measure, open,
    get level() {
      return level
    },
    set level(n) {
      setLevel(n)
    },
    get size() {
      return [width, height]
    },
    /** How many pixels of the world become one of the screen, in each direction. */
    get fine() {
      return fine
    },
  }
}
