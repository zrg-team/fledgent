/**
 * A continuous surface for a planet, moon or sun. Each ring wraps back to its first vertex.
 * Neighboring triangles share normals, including at the poles and around the edges of craters.
 */
Fl.globe = (kit, { radius, pattern = 'stone', colors = [], shape, profile, middle = [0, 0, 0], group = 0, bright = false, steps = 112 }) => {
  const { gl } = kit,
    { TAU, light } = Fl.math,
    rings = profile?.length ?? steps / 2 - 1,
    vertices = new Float32Array((rings * steps + 2) * 6),
    triangles = new Uint16Array(rings * steps * 6),
    // The same order as the surface patterns in globeFragment.
    style = ['stone', 'canyon', 'dunes', 'storm', 'clouds', 'circuit', 'ocean', 'deck'].indexOf(pattern),
    palette = colors.map((hex) => light(hex))
  if (style < 0) throw new Error('Unknown globe pattern ' + pattern)
  let count = 0
  function vertex(i, x, y, z) {
    const point = shape ? shape(x, y, z) : [x, y, z]
    vertices.set(point, i * 6)
  }
  // A platform uses the same connected rings, with a beveled profile about the vertical axis.
  const pole = rings * steps + 1
  if (profile) {
    vertex(0, 0, profile[0][1], 0)
    vertex(pole, 0, profile.at(-1)[1], 0)
  } else {
    vertex(0, 0, 0, -radius)
    vertex(pole, 0, 0, radius)
  }
  function triangle(a, b, c) {
    triangles[count++] = a
    triangles[count++] = b
    triangles[count++] = c
  }
  for (let j = 0; j < rings; j++) {
    const latitude = TAU * ((j + 1) / steps - 0.25),
      width = Math.cos(latitude) * radius,
      z = Math.sin(latitude) * radius,
      start = 1 + j * steps
    for (let i = 0; i < steps; i++) {
      const angle = (i * TAU) / steps,
        a = start + i,
        b = start + ((i + 1) % steps)
      if (profile) {
        const [r, y] = profile[j]
        vertex(a, r * Math.cos(angle), y, -r * Math.sin(angle))
      } else vertex(a, width * Math.cos(angle), width * Math.sin(angle), z)
      if (!j) triangle(0, b, a)
      if (j === rings - 1) triangle(a, b, pole)
      else {
        triangle(a, b, a + steps)
        triangle(b, b + steps, a + steps)
      }
    }
  }
  // Add area-weighted face normals before normalizing, so a narrow triangle has less influence.
  for (let i = 0; i < count; i += 3) {
    const a = triangles[i] * 6, b = triangles[i + 1] * 6, c = triangles[i + 2] * 6
    for (let k = 0; k < 3; k++) {
      const u = (k + 1) % 3, v = (k + 2) % 3,
        n = (vertices[b + u] - vertices[a + u]) * (vertices[c + v] - vertices[a + v])
          - (vertices[b + v] - vertices[a + v]) * (vertices[c + u] - vertices[a + u])
      vertices[a + 3 + k] += n
      vertices[b + 3 + k] += n
      vertices[c + 3 + k] += n
    }
  }
  for (let i = 0; i < vertices.length; i += 6) {
    const n = Math.hypot(vertices[i + 3], vertices[i + 4], vertices[i + 5]) || 1
    for (let k = 3; k < 6; k++) vertices[i + k] /= n
  }

  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  const points = kit.buffer(gl.ARRAY_BUFFER, vertices),
    indices = kit.buffer(gl.ELEMENT_ARRAY_BUFFER, triangles)
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12)
  }
  gl.bindVertexArray(null)
  return {
    globe: true, shown: true, bright,
    material: bright ? { uPattern: -1 } : profile ? { uPattern: style, uLow: palette[0], uAccent: palette[1] } : {
      uPattern: style, uLow: palette[0], uMid: palette[1], uHigh: palette[2],
      uAccent: palette[3] ?? palette[2], uCrown: palette[4] ?? palette[2],
    },
    parts: [{ vao, count, group, middle, radius }],
    free() {
      gl.deleteVertexArray(vao)
      gl.deleteBuffer(points)
      gl.deleteBuffer(indices)
    },
  }
}
