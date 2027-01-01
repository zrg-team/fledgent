/**
 * How much sky each place can see, and how much light it gets from lamps. Calculated once for a whole planet as a small
 * volume of cells, so that corners, narrow lanes and the space below a roof get softly dark, and lamps light up what is
 * around them. This file works beside the page, in a worker, so that the picture never waits for it. Where a browser
 * cannot do that, the page does the same in small steps.
 */
{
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

  /** How much of each cell is filled. `boxes` has the lower and the upper corner of each one. */
  function fill({ n, min, cell, boxes }, full) {
    const [nx, ny] = n
    for (let b = 0; b < boxes.length; b += 6) {
      const a = [0, 1, 2].map((i) => Math.max(0, Math.floor((boxes[b + i] - min[i]) / cell))),
        e = [0, 1, 2].map((i) => Math.min(n[i] - 1, Math.floor((boxes[b + 3 + i] - min[i]) / cell - 1e-6)))
      for (let z = a[2]; z <= e[2]; z++) {
        const pz = Math.min(boxes[b + 5], min[2] + (z + 1) * cell) - Math.max(boxes[b + 2], min[2] + z * cell)
        for (let y = a[1]; y <= e[1]; y++) {
          const py = Math.min(boxes[b + 4], min[1] + (y + 1) * cell) - Math.max(boxes[b + 1], min[1] + y * cell)
          for (let x = a[0]; x <= e[0]; x++) {
            const px = Math.min(boxes[b + 3], min[0] + (x + 1) * cell) - Math.max(boxes[b], min[0] + x * cell)
            full[x + nx * (y + ny * z)] += (px * py * pz) / (cell * cell * cell)
          }
        }
      }
    }
    for (let i = 0; i < full.length; i++) if (full[i] > 1) full[i] = 1
  }

  /** Light that comes from one direction, layer after layer. */
  function sweep({ n }, full, open, [dx, dy, dz, weight]) {
    const ax = Math.abs(dx),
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
      stride = [1, n[0], n[0] * n[1]]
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
          b1 = b0 + 1,
          in0 = b0 >= 0 && b0 < nv,
          in1 = b1 >= 0 && b1 < nv
        for (let a = 0; a < nu; a++) {
          const a0 = a + fu,
            a1 = a0 + 1,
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
  function shine({ n, min, cell }, full, glow, { x, y, z, color, reach = 7, power = 1 }) {
    const [nx, ny] = n,
      c = [x, y, z].map((v, i) => (v - min[i]) / cell - 0.5),
      r = reach / cell
    const a = c.map((v) => Math.max(0, Math.ceil(v - r))),
      e = c.map((v, i) => Math.min(n[i] - 1, Math.floor(v + r)))
    for (let k = a[2]; k <= e[2]; k++)
      for (let j = a[1]; j <= e[1]; j++)
        for (let i = a[0]; i <= e[0]; i++) {
          const dx = i - c[0],
            dy = j - c[1],
            dz = k - c[2],
            far = Math.sqrt(dx * dx + dy * dy + dz * dz)
          if (far > r) continue
          const steps = Math.ceil(far)
          let through = 1
          for (let s = 2; s < steps && through > 0.03; s++) {
            const t = s / steps
            through *= 1 - full[Math.round(c[0] + dx * t) + nx * (Math.round(c[1] + dy * t) + ny * Math.round(c[2] + dz * t))]
          }
          const fade = 1 - far / r,
            d = far * cell,
            l = (through * power * fade * fade * 2.4) / (0.8 + d * d * 0.42)
          const o = (i + nx * (j + ny * k)) * 3
          glow[o] += color[0] * l
          glow[o + 1] += color[1] * l
          glow[o + 2] += color[2] * l
        }
  }

  /** In small steps: call `next()` until it is done. What comes out are the colors of all cells. */
  function* lighten(job) {
    const all = job.n[0] * job.n[1] * job.n[2],
      full = new Float32Array(all),
      open = new Float32Array(all),
      glow = new Float32Array(all * 3),
      bytes = new Uint8Array(all * 4)
    fill(job, full)
    yield
    for (const way of ways) {
      sweep(job, full, open, way)
      yield
    }
    let i = 0
    for (const lamp of job.lamps) {
      shine(job, full, glow, lamp)
      if (++i % 6 === 0) yield
    }
    yield
    for (let k = 0; k < all; k++) {
      for (let j = 0; j < 3; j++) bytes[k * 4 + j] = Math.min(255, Math.sqrt(glow[k * 3 + j] / 5) * 255)
      bytes[k * 4 + 3] = Math.min(255, open[k] * 255)
    }
    return bytes
  }

  if (typeof document === 'undefined')
    onmessage = ({ data }) => {
      const steps = lighten(data)
      let s
      do s = steps.next()
      while (!s.done)
      postMessage({ id: data.id, bytes: s.value }, [s.value.buffer])
    }
  else Fl.lighten = lighten
}
