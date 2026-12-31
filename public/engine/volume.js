/**
 * How much sky each place can see, and how much light it gets from lamps. Calculated once for the whole village
 * as a small volume of cells, so that corners, narrow lanes and the space below a roof get softly dark, and lamps
 * light up what is around them.
 */
Fl.volume = (kit, { min, size, cell }) => {
  const { gl } = kit
  const n = size.map((s) => Math.round(s / cell)),
    [nx, ny, nz] = n,
    all = nx * ny * nz
  const full = new Float32Array(all),
    open = new Float32Array(all),
    lamps = new Float32Array(all * 3),
    bytes = new Uint8Array(all * 4)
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
  for (let i = 3; i < bytes.length; i += 4) bytes[i] = 255
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, nx, ny, nz, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
  const at = (x, y, z) => x + nx * (y + ny * z)

  /** How much of each cell is filled. */
  function fill(lists) {
    full.fill(0)
    for (const list of lists)
      for (const b of list) {
        if (b.air || (b.group && !b.rigid)) continue
        const lo = [b.x - b.w / 2, b.y - b.h / 2, b.z - b.d / 2],
          hi = [b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2]
        const a = lo.map((v, i) => Math.max(0, Math.floor((v - min[i]) / cell))),
          e = hi.map((v, i) => Math.min(n[i] - 1, Math.floor((v - min[i]) / cell - 1e-6)))
        for (let z = a[2]; z <= e[2]; z++) {
          const pz = Math.min(hi[2], min[2] + (z + 1) * cell) - Math.max(lo[2], min[2] + z * cell)
          for (let y = a[1]; y <= e[1]; y++) {
            const py = Math.min(hi[1], min[1] + (y + 1) * cell) - Math.max(lo[1], min[1] + y * cell)
            for (let x = a[0]; x <= e[0]; x++) {
              const px = Math.min(hi[0], min[0] + (x + 1) * cell) - Math.max(lo[0], min[0] + x * cell)
              full[at(x, y, z)] += (px * py * pz) / (cell * cell * cell)
            }
          }
        }
      }
    for (let i = 0; i < all; i++) if (full[i] > 1) full[i] = 1
  }

  // Directions to the sky: steep ones count more, because more light comes from there.
  const ways = []
  for (const [rise, count, weight, offset] of [
    [90, 1, 1.2, 0],
    [62, 6, 1, 0],
    [36, 8, 0.75, 22],
    [15, 8, 0.4, 0],
  ])
    for (let i = 0; i < count; i++) {
      const a = ((i * 360) / count + offset) * (Math.PI / 180),
        e = rise * (Math.PI / 180)
      ways.push([Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a), weight])
    }
  const sum = ways.reduce((s, w) => s + w[3], 0)

  /** Light that comes from one direction, layer after layer. */
  function sweep(way) {
    const [dx, dy, dz, weight] = way,
      ax = Math.abs(dx),
      az = Math.abs(dz)
    const main = dy >= ax && dy >= az ? 1 : ax > az ? 0 : 2
    const [u, v] = main === 1 ? [0, 2] : main === 0 ? [1, 2] : [0, 1]
    const d = [dx, dy, dz],
      big = Math.abs(d[main]),
      su = d[u] / big,
      sv = d[v] / big
    const nu = n[u],
      nv = n[v],
      nm = n[main],
      stride = [1, nx, nx * ny]
    let last = new Float32Array(nu * nv).fill(1),
      next = new Float32Array(nu * nv)
    const fu = Math.floor(su),
      fv = Math.floor(sv),
      tu = su - fu,
      tv = sv - fv
    const w00 = (1 - tu) * (1 - tv),
      w10 = tu * (1 - tv),
      w01 = (1 - tu) * tv,
      w11 = tu * tv,
      part = weight / sum
    for (let k = 0; k < nm; k++) {
      const m = d[main] > 0 ? nm - 1 - k : k,
        base = m * stride[main]
      for (let b = 0; b < nv; b++) {
        const b0 = b + fv,
          b1 = b0 + 1
        for (let a = 0; a < nu; a++) {
          const a0 = a + fu,
            a1 = a0 + 1
          const in0 = b0 >= 0 && b0 < nv,
            in1 = b1 >= 0 && b1 < nv,
            le = a0 >= 0 && a0 < nu,
            ri = a1 >= 0 && a1 < nu
          const l =
            (in0 && le ? last[a0 + nu * b0] : 1) * w00 +
            (in0 && ri ? last[a1 + nu * b0] : 1) * w10 +
            (in1 && le ? last[a0 + nu * b1] : 1) * w01 +
            (in1 && ri ? last[a1 + nu * b1] : 1) * w11
          const i = base + a * stride[u] + b * stride[v]
          open[i] += l * part
          next[a + nu * b] = l * (1 - full[i])
        }
      }
      const t = last
      last = next
      next = t
    }
  }

  /** A lamp lights every cell that it can see. */
  function shine({ x, y, z, color, reach = 7, power = 1 }) {
    const c = [x, y, z].map((v, i) => (v - min[i]) / cell - 0.5),
      r = reach / cell
    const a = c.map((v) => Math.max(0, Math.ceil(v - r))),
      e = c.map((v, i) => Math.min(n[i] - 1, Math.floor(v + r)))
    for (let k = a[2]; k <= e[2]; k++)
      for (let j = a[1]; j <= e[1]; j++)
        for (let i = a[0]; i <= e[0]; i++) {
          const dx = i - c[0],
            dy = j - c[1],
            dz = k - c[2],
            far = Math.hypot(dx, dy, dz)
          if (far > r) continue
          const steps = Math.ceil(far)
          let through = 1
          for (let s = 2; s < steps && through > 0.03; s++) {
            const t = s / steps
            through *=
              1 - full[at(Math.round(c[0] + dx * t), Math.round(c[1] + dy * t), Math.round(c[2] + dz * t))]
          }
          const fade = 1 - far / r,
            d = far * cell,
            l = (through * power * fade * fade * 2.4) / (0.8 + d * d * 0.42)
          const o = at(i, j, k) * 3
          lamps[o] += color[0] * l
          lamps[o + 1] += color[1] * l
          lamps[o + 2] += color[2] * l
        }
  }

  function send() {
    for (let i = 0; i < all; i++) {
      const o = i * 4,
        l = i * 3
      bytes[o] = Math.min(255, Math.sqrt(lamps[l] / 5) * 255)
      bytes[o + 1] = Math.min(255, Math.sqrt(lamps[l + 1] / 5) * 255)
      bytes[o + 2] = Math.min(255, Math.sqrt(lamps[l + 2] / 5) * 255)
      bytes[o + 3] = Math.min(255, open[i] * 255)
    }
    gl.bindTexture(gl.TEXTURE_3D, tex)
    gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, nx, ny, nz, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
  }

  /** In small steps, so that the page stays smooth: call `next()` until it is done. */
  function* work(lists, lights) {
    fill(lists)
    yield
    open.fill(0)
    for (const way of ways) {
      sweep(way)
      yield
    }
    lamps.fill(0)
    let i = 0
    for (const l of lights) {
      shine(l)
      if (++i % 6 === 0) yield
    }
    yield
    send()
  }
  return { tex, min, size, cell, work }
}
