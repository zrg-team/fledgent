/** The light around a planet, as a texture, and the line of jobs that calculate it. How that works is in `light.js`. */
Fl.volume = (kit, { min, size, cell }) => {
  const { gl } = kit
  const n = size.map((s) => Math.round(s / cell)),
    [nx, ny, nz] = n
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_3D, tex)
  for (const [k, v] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE],
  ])
    gl.texParameteri(gl.TEXTURE_3D, k, v)
  // Until its light is there, everything is open and no lamp is on.
  const bytes = new Uint8Array(nx * ny * nz * 4)
  for (let i = 3; i < bytes.length; i += 4) bytes[i] = 255
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, nx, ny, nz, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes)

  let latest = null
  const volume = {
    tex, min, size, cell,
    lit: false, // whether its first light is there
    /** Asks for the light of these boxes and lamps. A `first` one does not wait for the others. */
    light(lists, lamps, first) {
      const corners = []
      for (const list of lists)
        for (const b of list) if (!b.air && (!b.group || b.rigid)) corners.push(b.x - b.w / 2, b.y - b.h / 2, b.z - b.d / 2, b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2)
      const job = { n, min, cell, boxes: new Float32Array(corners), lamps: [...lamps].map(({ x, y, z, color, reach, power }) => ({ x, y, z, color, reach, power })) }
      latest = job
      Fl.volume.line.add({
        job, first,
        // Only the last one for this volume counts.
        counts: () => latest === job,
        then(bytes) {
          gl.bindTexture(gl.TEXTURE_3D, tex)
          gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, nx, ny, nz, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
          volume.lit = true
        },
      })
    },
  }
  return volume
}
/** All jobs, one after the other. */
Fl.volume.line = (() => {
  const waits = []
  let worker = null,
    now = null, // the one that is calculated right now
    steps = null,
    count = 0
  /** Something is wrong with the worker: from now on the page does it. */
  const alone = () => {
    worker?.terminate()
    worker = null
    if (now) waits.unshift(now)
    now = null
  }
  function next() {
    while (!now && waits.length) if (waits[0].counts()) now = waits.shift()
    else waits.shift()
    if (!now) return
    now.id = ++count
    if (worker) worker.postMessage({ ...now.job, id: now.id })
    else steps = Fl.lighten(now.job)
  }
  function done(bytes) {
    const { counts, then } = now
    now = steps = null
    if (counts()) then(bytes)
    if (worker) next()
  }
  return {
    /** From now on everything is calculated beside the page, as far as the browser can do that. */
    open() {
      try {
        worker = new Worker('engine/light.js')
        worker.onmessage = ({ data }) => now?.id === data.id && done(data.bytes)
        worker.onerror = alone
      } catch {
        worker = null
      }
    },
    add(job) {
      waits[job.first ? 'unshift' : 'push'](job)
      if (worker) next()
    },
    /** Without a worker: some steps, for so many milliseconds. */
    work(ms) {
      if (worker || (!now && !waits.length)) return
      const end = performance.now() + ms
      do {
        if (!steps) next()
        const s = steps?.next()
        if (s?.done) done(s.value)
      } while ((now || waits.length) && performance.now() < end)
    },
  }
})()
