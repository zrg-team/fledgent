/**
 * The signs of the harnesses. The first three work with Fledgent today and have the same marks as in the app.
 * The others are made up on purpose: they keep the places free for the ones that come next.
 */
Fl.signs = (() => {
  const { light } = Fl.math
  const rays = Array.from({ length: 12 }, (_, i) => {
    const p = (r) => [12 + r * Math.sin((i * Math.PI) / 6), 12 - r * Math.cos((i * Math.PI) / 6)].map((v) => v.toFixed(2)).join(' ')
    return `M${p(10.5)}L${p(2.5)}`
  }).join('')
  const real = [
    { id: 'claude', name: 'Claude Code', color: '#ff9a72', path: rays, file: 'CLAUDE.md' },
    { id: 'codex', name: 'Codex', color: '#c9f55c', path: 'M7 20c-4-2-7-8-4-12 2-4 7-6 11-5 6 1 10 9 6 14-2 3-7 6-13 3ZM7 9l3 3-3 3m6 0h4', file: 'AGENTS.md' },
    { id: 'opencode', name: 'OpenCode', color: '#c6a7ff', path: 'M4 3h16v18H4zM9 8h6v8H9z', file: 'AGENTS.md' },
  ]
  const free = [
    ['Yours?', '#c9f55c', '..####..|.##..##.|.##..##.|....##..|...##...|...##...|........|...##...', 'Psst. This place is yours.'],
    ['The next one', '#ffd45c', '...##...|..####..|..####.o|..######|#.#####.|#######.|.#####..|..o.o...', 'I hatch any minute now.'],
    ['Not released yet', '#7fdc8a', '...##...|...##.#.|.#.##.#.|.#.####.|.####...|...##...|...##...|..####..', 'I am not even released yet. Great rules, though!'],
    ['Still in beta', '#5bb7ff', '........|..###..#|.#.####.|########|.######.|..###..#|........|........', 'Hi! I may contain bugs. And water.'],
    ['Next Tuesday’s favorite', '#ff9fbf', '..####..|.######.|###..###|##....##|##....##|###..###|.######.|..####..', 'Tuesday is my day. Save me a seat.'],
    ['A weekend project', '#ffa45c', '.....#.#|.####.##|######.#|##.#.###|#.##.###|##..####|.#######|########', 'Somebody built me between two naps.'],
    ['The one with the nice font', '#b9a5ff', '..####..|.######.|.#.##.#.|.#.##.#.|.######.|.######.|.######.|.#.##.#.', 'I read all of it. In a very nice font.'],
    ['Made by a cousin', '#ff7a5c', '..####..|.##.###.|#####.##|########|...##...|...##...|..####..|........', 'My cousin says I am production ready.'],
    ['Runs on a toaster', '#8fe3ff', '..####..|.######.|########|#.#.##.#|....#...|....#...|..#.#...|...##...', 'I run on a toaster. Rules AND bread, please.'],
    ['2029 edition', '#ffe08a', '..###...|.###....|###.....|###.....|###....#|.######.|..####..|........', 'I am from 2029. The rules still hold.'],
    ['From a parallel universe', '#f0a0ff', '...##...|..####..|.######.|########|.######.|..####..|...##...|..#.....', 'In my universe it is called tnegdelF.'],
    ['Written in crayon', '#79e2c1', '.....###|...#####|..######|.######.|.#####..|.####...|.##.....|#.......', 'I would have drawn it. But yes, got it.'],
    ['Answers in haiku', '#ffc4d8', '.##.....|.##.....|.##.....|.##.....|.###....|.#####..|.######.|........', 'Rules fall like petals. / I read them once, all of them. / Now I know your work.'],
    ['Only online at night', '#ffd766', '....##..|...##...|..##....|.######.|....##..|...##...|..##....|.#......', 'I only work at night. Leave the lamp on.'],
  ].map(([name, color, map, say], i) => ({ id: 'free' + i, name, color, map: map.split('|'), say }))
  const all = [...real, ...free]
  // What somebody thinks: these are in the same picture as the signs, after them.
  const marks = [
    ['#ffb65c', '..####..|.##..##.|.....##.|....##..|...##...|...##...|........|...##...'],
    ['#ffe27a', '..####..|.######.|.######.|.######.|..####..|..o##o..|...oo...|...oo...'],
    ['#c9f55c', '........|......##|.....###|##..###.|######..|.####...|..##....|........'],
  ]
  const mark = { ask: all.length, idea: all.length + 1, yes: all.length + 2 }
  const COLS = 5,
    ROWS = 4,
    PX = 128

  /** One plate, as in the app: a dark square with the mark in the color of its harness. */
  function paint(g, s, x, y, size) {
    const k = size / 128
    g.save()
    g.translate(x, y)
    g.scale(k, k)
    g.beginPath()
    g.roundRect(8, 8, 112, 112, 26)
    g.fillStyle = '#171d27'
    g.fill()
    g.lineWidth = 6
    g.strokeStyle = s.color
    if (s.map) g.setLineDash([17, 11])
    g.stroke()
    g.setLineDash([])
    if (s.path) {
      g.translate(30, 30)
      g.scale(68 / 24, 68 / 24)
      g.lineWidth = 2.25
      g.lineCap = g.lineJoin = 'round'
      g.stroke(new Path2D(s.path))
    } else
      s.map.forEach((row, j) =>
        [...row].forEach((c, i) => {
          if (c === '.') return
          g.fillStyle = c === 'o' ? '#ff9c42' : s.color
          g.fillRect(28 + i * 9, 28 + j * 9, 9.3, 9.3)
        }),
      )
    g.restore()
  }
  /** A mark without a plate, with a dark line around it. */
  function sketch(g, [color, map], x, y) {
    const rows = map.split('|')
    for (const [dark, wide] of [[true, 6], [false, 0]])
      rows.forEach((row, j) =>
        [...row].forEach((c, i) => {
          if (c === '.') return
          g.fillStyle = dark ? '#151b2b' : c === 'o' ? '#9aa6bd' : color
          g.fillRect(x + 12 + i * 13 - wide, y + 12 + j * 13 - wide, 13.4 + wide * 2, 13.4 + wide * 2)
        }),
      )
  }
  /** The mark alone, in the color of the text around it. */
  function svg(s) {
    if (s.path) return `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${s.path}"/></svg>`
    const d = s.map.flatMap((row, y) => [...row].map((c, x) => (c === '.' ? '' : `M${x} ${y}h1.03v1.03h-1.03z`))).join('')
    return `<svg viewBox="0 0 8 8" width="24" height="24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d="${d}"/></svg>`
  }
  function canvasOf(s, size = 48) {
    const c = document.createElement('canvas')
    c.width = c.height = size
    paint(c.getContext('2d'), s, 0, 0, size)
    return c
  }

  /** All plates of the world in one picture, drawn with one call. */
  function plates(kit, most = 1600) {
    const { gl } = kit
    const c = document.createElement('canvas')
    c.width = COLS * PX
    c.height = ROWS * PX
    const g = c.getContext('2d')
    all.forEach((s, i) => paint(g, s, (i % COLS) * PX, Math.floor(i / COLS) * PX, PX))
    marks.forEach((s, k) => sketch(g, s, ((all.length + k) % COLS) * PX, Math.floor((all.length + k) / COLS) * PX))
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const data = new Float32Array(most * 8),
      buffer = kit.buffer(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW),
      vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16)
      gl.vertexAttribDivisor(i, 1)
    }
    gl.bindVertexArray(null)
    return {
      count: 0,
      start() {
        this.count = 0
      },
      add(sign, x, y, z, size, clear = 1, turn = 0) {
        if (this.count >= most || size <= 0) return
        data.set([x, y, z, size, sign, clear, turn, 0], this.count++ * 8)
      },
      draw(program) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, this.count * 8)
        program.bind('uSigns', 0, tex).set({ uGrid: [COLS, ROWS] })
        gl.bindVertexArray(vao)
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.count)
        gl.bindVertexArray(null)
      },
    }
  }
  return { real, free, all, mark, paint, svg, canvasOf, plates, light }
})()
