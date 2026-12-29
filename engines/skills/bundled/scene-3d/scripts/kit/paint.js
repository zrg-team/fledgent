/*
 * Materials that are calculated, so there is no picture to load and nothing to license.
 * All textures repeat without a seam. Shapes from shape.js have their texture in metres: `size` says
 * how many metres one repeat covers.
 */
import * as THREE from 'three'

const N = 512
/** Random numbers that are the same every time. */
export function random(seed = 1) {
  let a = seed * 0x9e3779b9
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
// Noise and bumps are the slow part of a start, so equal ones are calculated only once.
const kept = new Map()
const keep = (key, make) => kept.get(key) ?? (kept.set(key, make()), kept.get(key))
/** Smooth noise from 0 to 1 with `cx` by `cy` hills. */
export const noise = (cx, cy = cx, seed = 1) => keep(`n${cx},${cy},${seed}`, () => hillsOf(cx, cy, seed))
function hillsOf(cx, cy, seed) {
  const r = random(seed),
    grid = Float32Array.from({ length: cx * cy }, r),
    out = new Float32Array(N * N)
  const soft = (t) => t * t * (3 - 2 * t)
  for (let y = 0; y < N; y++) {
    const v = (y / N) * cy,
      y0 = Math.floor(v),
      fy = soft(v - y0),
      a = y0 * cx,
      b = ((y0 + 1) % cy) * cx
    for (let x = 0; x < N; x++) {
      const u = (x / N) * cx,
        x0 = Math.floor(u),
        fx = soft(u - x0),
        x1 = (x0 + 1) % cx
      const top = grid[a + x0] + (grid[a + x1] - grid[a + x0]) * fx,
        low = grid[b + x0] + (grid[b + x1] - grid[b + x0]) * fx
      out[y * N + x] = top + (low - top) * fy
    }
  }
  return out
}
/** Noise in several sizes, like clouds or stone. */
export const layers = (cx, cy = cx, count = 4, seed = 1) =>
  keep(`l${cx},${cy},${count},${seed}`, () => layersOf(cx, cy, count, seed))
function layersOf(cx, cy, count, seed) {
  const out = new Float32Array(N * N)
  let power = 0.5,
    all = 0
  for (let i = 0; i < count; i++) {
    const one = noise(Math.min(N, cx << i), Math.min(N, cy << i), seed + i * 17)
    for (let k = 0; k < out.length; k++) out[k] += one[k] * power
    all += power
    power /= 2
  }
  for (let k = 0; k < out.length; k++) out[k] /= all
  return out
}

/** Makes a texture. `each(i, x, y)` gives [r, g, b] from 0 to 255. */
function image(each, colors = true) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = N
  const ctx = canvas.getContext('2d'),
    data = ctx.createImageData(N, N),
    d = data.data
  for (let i = 0, k = 0; i < N * N; i++, k += 4) {
    const c = each(i, i % N, (i / N) | 0)
    d[k] = c[0]
    d[k + 1] = c[1]
    d[k + 2] = c[2]
    d[k + 3] = 255
  }
  ctx.putImageData(data, 0, 0)
  return texture(canvas, colors)
}
function texture(canvas, colors = true) {
  const t = new THREE.CanvasTexture(canvas)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  if (colors) t.colorSpace = THREE.SRGBColorSpace
  return t
}
/** Bumps from heights: the light finds them, the shape stays simple. */
export function bumps(height, power = 1) {
  const out = [0, 0, 0],
    k = power * 8,
    m = N - 1
  return image((i, x, y) => {
    const row = y * N,
      dx = (height[row + ((x - 1) & m)] - height[row + ((x + 1) & m)]) * k,
      dy = (height[((y + 1) & m) * N + x] - height[((y - 1) & m) * N + x]) * k,
      l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1)
    out[0] = dx * l + 127.5
    out[1] = 127.5 - dy * l
    out[2] = l + 127.5
    return out
  }, false)
}
/** Roughness from 0 to 1 for every point. */
const rough = (each) => image((i, x, y) => [0, Math.max(0, Math.min(1, each(i, x, y))) * 255, 0], false)
const srgb = (color) => {
  const c = new THREE.Color(color).convertLinearToSRGB()
  return [c.r * 255, c.g * 255, c.b * 255]
}
/** A grey texture for all colours of a material: it is stronger or weaker than 1 around `middle`. */
const grey = (key, each) =>
  keep(key, () => {
    const c = [0, 0, 0]
    return image((i, x, y) => ((c[0] = c[1] = c[2] = each(i, x, y) * 255), c))
  })
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

// The same paint is made once, however often it is asked for.
const made = new Map()
const once =
  (name, make) =>
  (options = {}) => {
    const key = name + JSON.stringify(options)
    if (!made.has(key)) {
      const m = make(options)
      m.name = name
      m.userData.size ??= options.size ?? 1
      made.set(key, m)
    }
    return made.get(key)
  }
const solid = (o) => new THREE.MeshPhysicalMaterial(o)

export const paint = {
  /** One colour. `gloss` 0 is chalk, 1 is a mirror. */
  plain: once('plain', ({ color = '#ffffff', gloss = 0.4, metal = 0, coat = 0 }) =>
    solid({ color, roughness: 1 - gloss, metalness: metal, clearcoat: coat, clearcoatRoughness: 0.08 }),
  ),
  /** Matt with a soft edge of light, like clay or a good toy. */
  clay: once('clay', ({ color = '#e9dfd3' }) =>
    solid({ color, roughness: 0.88, sheen: 0.5, sheenRoughness: 0.6, sheenColor: color }),
  ),
  /** Car paint: deep colour under a clear coat. */
  lacquer: once('lacquer', ({ color = '#b3202a', flake = 0.35 }) =>
    solid({ color, roughness: 0.42, metalness: flake, clearcoat: 1, clearcoatRoughness: 0.03 }),
  ),
  /** Glazed ceramic, with fine dots if you like. */
  ceramic: once('ceramic', ({ color = '#f2ede4', dots = 0, size = 0.3 }) => {
    const r = random(4),
      c = srgb(color)
    const speck = new Float32Array(N * N)
    for (let i = 0; i < dots * 900; i++) {
      const [x, y, s] = [r() * N, r() * N, 0.6 + r() * r() * 2.6]
      for (let a = -3; a <= 3; a++)
        for (let b = -3; b <= 3; b++)
          if (a * a + b * b < s * s) speck[(((y + b + N) | 0) % N) * N + (((x + a + N) | 0) % N)] = 1
    }
    return solid({
      color: dots ? '#ffffff' : color,
      map: dots ? image((i) => mix(c, [70, 58, 48], speck[i] * 0.75)) : null,
      roughness: 0.32,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      userData: { size },
    })
  }),
  /** Metal. `brushed` gives it a direction, as on a watch or a kitchen front. */
  metal: once('metal', ({ color = '#c9ccd1', gloss = 0.7, brushed = false, size = 0.2 }) => {
    if (!brushed) return solid({ color, metalness: 1, roughness: 1 - gloss })
    const fine = noise(4, 512, 3),
      wide = noise(3, 90, 8)
    return solid({
      color,
      metalness: 1,
      roughness: 1,
      roughnessMap: rough((i) => 1 - gloss + (fine[i] - 0.5) * 0.22 + (wide[i] - 0.5) * 0.12),
      normalMap: bumps(fine, 0.05),
      anisotropy: 0.6,
      userData: { size },
    })
  }),
  /** Clear glass that costs little. `thick` true bends the light, which needs a second drawing. */
  glass: once('glass', ({ color = '#ffffff', thick = false, clear = 0.86 }) =>
    solid(
      thick
        ? { color, roughness: 0.03, transmission: 1, thickness: 0.4, ior: 1.5 }
        : {
            color,
            roughness: 0.02,
            metalness: 0,
            transparent: true,
            opacity: 1 - clear,
            specularIntensity: 1,
            envMapIntensity: 1.6,
            depthWrite: false,
          },
    ),
  ),
  /** Shines by itself. With bloom in the rig it gets a halo from power 2 on. */
  glow: once(
    'glow',
    ({ color = '#ffc98a', power = 3 }) =>
      new THREE.MeshStandardMaterial({ color: '#000000', emissive: color, emissiveIntensity: power }),
  ),
  /** Boards. `boards` across one repeat, 1 for a solid piece such as a table leg. */
  wood: once(
    'wood',
    ({ color = '#b9855a', dark = 0.42, boards = 8, gloss = 0.35, size = 1.6, seed = 1 }) => {
      const r = random(seed),
        long = layers(3, 64, 3, seed + 3),
        fine = noise(8, 512, seed + 5),
        wave = layers(2, 5, 3, seed + 9)
      const c = srgb(color),
        d = c.map((x) => x * (1 - dark))
      const row = Array.from({ length: boards }, () => ({
        shift: Math.floor(r() * N),
        tone: r(),
        cut: Math.floor(r() * N),
        down: Math.floor(r() * N),
      }))
      const high = new Float32Array(N * N),
        deep = N / boards
      const map = image((i, x, y) => {
        const b = row[Math.floor(y / deep)],
          at = (((y + b.down) % N) * N + ((x + b.shift) % N)) | 0
        const ring = Math.sin(wave[at] * 34 + (y / N) * boards * 2) * 0.5 + 0.5
        let t = 0.22 + ring * 0.22 + (long[at] - 0.5) * 0.75 + (fine[at] - 0.5) * 0.3
        const line = y % deep,
          end = Math.abs(((x + N - b.cut) % N) - 0)
        const gap = boards > 1 && (line < 1.2 || end < 1.2)
        high[i] = gap ? 0 : 0.8 + (fine[at] - 0.5) * 0.12
        if (boards > 1) t += (b.tone - 0.5) * 0.42
        const out = mix(c, d, Math.max(0, Math.min(1.15, t)))
        return gap ? out.map((v) => v * 0.35) : out
      })
      return new THREE.MeshStandardMaterial({
        map,
        normalMap: bumps(high, boards > 1 ? 0.35 : 0.6),
        roughnessMap: rough((i) => 1 - gloss + (fine[i] - 0.5) * 0.2),
        userData: { size },
      })
    },
  ),
  /** Woven cloth with a soft edge of light. */
  fabric: once('fabric', ({ color = '#7c8a86', threads = 64, size = 0.25, seed = 1 }) => {
    const tone = layers(6, 6, 3, seed)
    const high = keep('weave' + threads, () => {
      const high = new Float32Array(N * N),
        k = (Math.PI * threads) / N
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const over = (Math.floor((x * threads) / N) + Math.floor((y * threads) / N)) % 2
          const a = Math.abs(Math.sin(x * k)),
            b = Math.abs(Math.sin(y * k))
          high[y * N + x] = over ? a * (0.55 + 0.45 * b) : b * (0.55 + 0.45 * a)
        }
      return high
    })
    return solid({
      color,
      map: grey(`cloth${threads},${seed}`, (i) => 0.76 + high[i] * 0.24 + (tone[i] - 0.5) * 0.05),
      normalMap: keep('weaves' + threads, () => bumps(high, 0.22)),
      roughness: 0.95,
      sheen: 0.6,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color(color).lerp(new THREE.Color('#fff'), 0.3),
      userData: { size },
    })
  }),
  leather: once('leather', ({ color = '#5a3826', size = 0.2, gloss = 0.42 }) => {
    const r = random(9),
      cells = 26,
      dots = Array.from({ length: cells * cells }, () => [r(), r()]),
      high = new Float32Array(N * N)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = (x / N) * cells,
          v = (y / N) * cells
        let a = 9,
          b = 9
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const [cx, cy] = [Math.floor(u) + dx, Math.floor(v) + dy]
            const p = dots[((cy + cells) % cells) * cells + ((cx + cells) % cells)]
            const far = Math.hypot(cx + p[0] - u, cy + p[1] - v)
            if (far < a) ((b = a), (a = far))
            else if (far < b) b = far
          }
        high[y * N + x] = Math.min(1, (b - a) * 2.4)
      }
    const c = srgb(color)
    return solid({
      map: image((i) => c.map((v) => v * (0.8 + high[i] * 0.22))),
      normalMap: bumps(high, 0.16),
      roughness: 1 - gloss,
      clearcoat: 0.12,
      clearcoatRoughness: 0.5,
      userData: { size },
    })
  }),
  /** Plaster and painted walls. */
  plaster: once('plaster', ({ color = '#f3efe8', size = 1.4, power = 0.05 }) => {
    const high = layers(24, 24, 4, 5),
      wide = layers(3, 3, 3, 2)
    return new THREE.MeshStandardMaterial({
      color,
      map: grey('plaster', (i) => 0.975 + (wide[i] - 0.5) * 0.03 + (high[i] - 0.5) * 0.02),
      normalMap: keep('plasters' + power, () => bumps(high, power)),
      roughness: 0.93,
      userData: { size },
    })
  }),
  concrete: once('concrete', ({ color = '#a9a7a2', size = 2.4 }) => {
    const wide = layers(3, 3, 5, 11),
      fine = layers(80, 80, 2, 12),
      r = random(3),
      hole = new Float32Array(N * N)
    for (let i = 0; i < 160; i++) hole[Math.floor(r() * N * N)] = 1
    const c = srgb(color)
    return new THREE.MeshStandardMaterial({
      map: image((i) =>
        c.map((v) => v * (0.84 + (wide[i] - 0.5) * 0.36 + (fine[i] - 0.5) * 0.12 - hole[i] * 0.4)),
      ),
      normalMap: bumps(fine, 0.16),
      roughness: 0.86,
      userData: { size },
    })
  }),
  marble: once('marble', ({ color = '#f2f0ed', vein = '#8c8a8f', size = 1.6, gloss = 0.8 }) => {
    const bend = layers(3, 3, 5, 21),
      turn = layers(4, 4, 4, 33),
      c = srgb(color),
      v = srgb(vein)
    return solid({
      map: image((i, x, y) => {
        const line = Math.abs(Math.sin(((x + y * 2) / N) * Math.PI * 2 + bend[i] * 15)),
          thin = Math.abs(Math.sin(((x * 2 - y) / N) * Math.PI * 2 + turn[i] * 22))
        return mix(
          c,
          v,
          Math.max(0, 1 - line * 7) * 0.5 + Math.max(0, 1 - thin * 16) * 0.3 + bend[i] * 0.09,
        )
      }),
      roughness: 1 - gloss,
      clearcoat: 0.4,
      clearcoatRoughness: 0.1,
      userData: { size },
    })
  }),
  /** Tiles, or bricks with `shift` 0.5. `across` and `down` count them in one repeat. */
  tiles: once(
    'tiles',
    ({
      color = '#e8e4dc',
      joint = '#b7b1a6',
      across = 4,
      down = 4,
      shift = 0,
      gloss = 0.65,
      uneven = 0.08,
      size = 1.2,
    }) => {
      const r = random(7),
        tone = Array.from({ length: across * down }, () => r() - 0.5),
        wide = layers(8, 8, 3, 3),
        c = srgb(color),
        j = srgb(joint),
        high = new Float32Array(N * N)
      const map = image((i, x, y) => {
        const v = (y / N) * down,
          line = Math.floor(v),
          u = ((x / N) * across + (line % 2) * shift) % across
        const dx = (Math.min(u % 1, 1 - (u % 1)) * N) / across,
          dy = (Math.min(v % 1, 1 - (v % 1)) * N) / down,
          near = Math.min(dx, dy)
        high[i] = Math.min(1, near / 3.2)
        const own = c.map(
          (k) => k * (1 + tone[line * across + Math.floor(u)] * uneven * 2 + (wide[i] - 0.5) * uneven),
        )
        return near < 1.7 ? j : own
      })
      return new THREE.MeshStandardMaterial({
        map,
        normalMap: bumps(high, 0.35),
        roughnessMap: rough((i) => (high[i] < 0.6 ? 0.95 : 1 - gloss + (wide[i] - 0.5) * 0.1)),
        userData: { size },
      })
    },
  ),
  asphalt: once('asphalt', ({ color = '#3d4045', size = 3 }) => {
    const fine = noise(256, 256, 2),
      wide = layers(4, 4, 4, 6),
      c = srgb(color)
    return new THREE.MeshStandardMaterial({
      map: image((i) => c.map((v) => v * (0.86 + (fine[i] - 0.5) * 0.5 + (wide[i] - 0.5) * 0.26))),
      normalMap: bumps(fine, 0.3),
      roughness: 0.94,
      userData: { size },
    })
  }),
  grass: once('grass', ({ color = '#6f9a45', dark = '#41672f', size = 4 }) => {
    const fine = noise(200, 256, 2),
      mid = layers(20, 20, 3, 5),
      wide = layers(3, 3, 3, 6),
      a = srgb(color),
      b = srgb(dark)
    return new THREE.MeshStandardMaterial({
      map: image((i) =>
        mix(
          a,
          b,
          Math.max(
            0,
            Math.min(1, 0.38 + (fine[i] - 0.5) * 0.7 + (mid[i] - 0.5) * 0.7 + (wide[i] - 0.5) * 0.6),
          ),
        ),
      ),
      normalMap: bumps(fine, 0.5),
      roughness: 0.97,
      userData: { size },
    })
  }),
  /**
   * Your own drawing on a surface: a dial, a label, a screen, a poster. `draw(ctx, w, h)` gets a
   * canvas. `glow` lets it shine like a display.
   */
  drawing: (
    draw,
    { width = 1024, height = 1024, glow = 0, gloss = 0.4, clear = false, metal = 0 } = {},
  ) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    draw(canvas.getContext('2d'), width, height)
    const map = texture(canvas)
    map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping
    const m = new THREE.MeshStandardMaterial({
      map,
      roughness: 1 - gloss,
      metalness: metal,
      transparent: clear,
    })
    if (glow)
      Object.assign(m, { emissive: new THREE.Color('#fff'), emissiveMap: map, emissiveIntensity: glow })
    m.userData.whole = true
    return m
  },
}

/** Water with small waves. Add it to the scene and call `water.move(time)` for every picture. */
export function water({ color = '#2f7d8c', deep = '#0f3b4d', wave = 0.35, size = 6, clear = 0 } = {}) {
  const high = layers(6, 6, 5, 31)
  const m = solid({
    color,
    roughness: 0.09,
    metalness: 0.15,
    normalMap: bumps(high, 1.6 * wave),
    transparent: clear > 0,
    opacity: 1 - clear,
  })
  m.name = 'water'
  m.userData.size = size
  const time = { value: 0 }
  // Two layers of the same waves cross each other, so that no pattern can be seen.
  m.onBeforeCompile = (shader) => {
    shader.uniforms.waterTime = time
    shader.uniforms.waterDeep = { value: new THREE.Color(deep) }
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float waterTime; uniform vec3 waterDeep;\nvoid main() {')
      .replace(
        '#include <normal_fragment_maps>',
        `vec2 wa = vNormalMapUv + vec2(waterTime * 0.012, waterTime * 0.007);
        vec2 wb = vNormalMapUv * 1.63 + vec2(-waterTime * 0.009, waterTime * 0.011) + 0.37;
        vec3 mapN = texture2D(normalMap, wa).xyz + texture2D(normalMap, wb).xyz - 1.0;
        mapN.xy *= normalScale;
        normal = normalize(tbn * mapN);`,
      )
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nfloat waterSide = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 1.6);\ndiffuseColor.rgb = mix(waterDeep, diffuseColor.rgb, 0.25 + 0.75 * waterSide);',
      )
  }
  m.userData.move = (t) => (time.value = t)
  return m
}
