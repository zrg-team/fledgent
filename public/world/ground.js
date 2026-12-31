/**
 * How high one stands at each place, read from the boxes that are there: on a road, on a roof, or up to the belly in
 * a lake. So an army can go wherever somebody points. There are two maps: how it is before the wave has come by, and
 * after it.
 */
Fl.ground = (land, before, after) => {
  const STEP = 0.5,
    HALF = land.size / 2,
    N = land.size / STEP,
    NONE = -99,
    TOP = 7.2 // nobody climbs higher
  const { looks } = Fl.boxes,
    { site } = land
  function map(list) {
    const top = new Float32Array(N * N).fill(NONE)
    for (const b of list) {
      // Nobody stands on leaves, posts or ropes.
      if (b.air || b.place || b.look === looks.leaves || b.look === looks.fall || Math.min(b.w, b.d) < 0.3) continue
      const y = b.look === looks.water ? b.y + b.h / 2 - 0.36 : b.y + b.h / 2
      if (y > TOP || y < -1.6) continue
      const a = Math.round((b.x - b.w / 2 + HALF) / STEP),
        e = Math.round((b.x + b.w / 2 + HALF) / STEP),
        c = Math.round((b.z - b.d / 2 + HALF) / STEP),
        g = Math.round((b.z + b.d / 2 + HALF) / STEP)
      for (let k = Math.max(0, c); k < g && k < N; k++) for (let i = Math.max(0, a); i < e && i < N; i++) if (top[i + N * k] < y) top[i + N * k] = y
    }
    return top
  }
  const first = map(before),
    last = map(after)
  /** Below 1 inside the plot, where the project is. It has round corners, so that nobody gets caught there. */
  const plot = (x, z, more = 0) => {
    const u = (x - site.x) / (6.5 + more),
      v = (z - site.z) / (6 + more)
    return u * u * u * u + v * v * v * v
  }

  // Nobody stands inside of the places that come with a project.
  const shut = new Uint8Array(N * N)
  for (const p of Fl.places.at)
    for (let x = p.x - p.w; x < p.x + p.w; x += STEP / 2) for (let z = p.z - p.d; z < p.z + p.d; z += STEP / 2) shut[Math.floor((x + HALF) / STEP) + N * Math.floor((z + HALF) / STEP)] = 1

  // For every place the closest one where somebody can stand.
  const best = new Int32Array(N * N).fill(-1)
  {
    let edge = []
    for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) {
      const o = i + N * k
      if (last[o] === NONE || shut[o] || plot((i + 0.5) * STEP - HALF, (k + 0.5) * STEP - HALF, 0.8) < 1) continue
      best[o] = o
      edge.push(o)
    }
    while (edge.length) {
      const next = []
      for (const o of edge) {
        const i = o % N,
          k = (o - i) / N
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = i + a,
            z = k + b
          if (x < 0 || z < 0 || x >= N || z >= N || best[x + N * z] >= 0) continue
          best[x + N * z] = best[o]
          next.push(x + N * z)
        }
      }
      edge = next
    }
  }

  const cell = (v) => Math.min(N - 1, Math.max(0, Math.floor((v + HALF) / STEP)))
  const ground = {
    NONE,
    plot,
    /** How far the wave has come. */
    far: 1e6,
    at(x, z) {
      const i = Math.floor((x + HALF) / STEP),
        k = Math.floor((z + HALF) / STEP)
      if (i < 0 || k < 0 || i >= N || k >= N) return NONE
      const a = x - site.x,
        b = z - site.z
      return (a * a + b * b < ground.far * ground.far ? last : first)[i + N * k]
    },
    stands: (x, z) => ground.at(x, z) > NONE && plot(x, z, 0.5) > 1 && !(ground.far > 50 && shut[cell(x) + N * cell(z)]),
    /** The same place, or the closest one on the island. */
    closest(x, z) {
      const o = cell(x) + N * cell(z)
      if (best[o] === o) return [x, z]
      const i = best[o] % N
      return [(i + 0.5) * STEP - HALF, ((best[o] - i) / N + 0.5) * STEP - HALF]
    },
  }
  return ground
}
