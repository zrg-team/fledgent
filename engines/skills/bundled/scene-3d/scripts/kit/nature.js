/*
 * Trees, rocks, grass, land and clouds. Many copies of one thing are one draw call, so a forest
 * costs as much as a tree. Everything stands on y = 0 of its place.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { noise, random } from './paint.js'

const time = { value: 0 }
/** Call this for every picture, so that leaves and grass move. */
export const wind = (t) => (time.value = t)
function swaying(material, power, height) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = time
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform float windTime;\nvoid main() {')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 root = instanceMatrix[3].xyz;
      #else
        vec3 root = vec3(0.0);
      #endif
      float bend = pow(max(0.0, position.y) / ${height.toFixed(2)}, 1.6) * ${power.toFixed(3)};
      transformed.x += (sin(windTime * 1.3 + root.x * 0.6 + root.z * 0.4) + 0.4 * sin(windTime * 3.1 + root.z + position.y)) * bend;
      transformed.z += cos(windTime * 1.1 + root.z * 0.5) * bend * 0.6;`,
      )
  }
  material.customProgramCacheKey = () => 'wind' + power + height
  return material
}
/** Gives a shape one colour, a little darker below, as if light fell from above. */
function tinted(g, color, below = 0.62) {
  g = g.index ? g.toNonIndexed() : g
  g.deleteAttribute('uv')
  g.computeBoundingBox()
  const { min, max } = g.boundingBox,
    p = g.attributes.position,
    c = new THREE.Color(color),
    out = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const k = below + (1 - below) * ((p.getY(i) - min.y) / (max.y - min.y || 1))
    out.set([c.r * k, c.g * k, c.b * k], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3))
  return g
}
/** Moves the points of a ball in and out, so that no two sides are the same. */
function lumpy(g, power, r) {
  const p = g.attributes.position,
    known = new Map()
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => x.toFixed(3)).join()
    if (!known.has(key)) known.set(key, 1 + (r() - 0.5) * power)
    const k = known.get(key)
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k)
  }
  g.computeVertexNormals()
  return g
}

/** Outlines of trees. `fine` 0 is for hundreds seen from far away, 1 and 2 for near ones. */
const trees = {
  round(r, fine, leaf, bark) {
    const parts = [tinted(new THREE.CylinderGeometry(0.07, 0.13, 1.5, 7).translate(0, 0.75, 0), bark)]
    const blobs = fine
      ? [
          [0, 2.35, 0, 0.95],
          [0.62, 1.95, 0.2, 0.66],
          [-0.55, 1.9, 0.34, 0.68],
          [0.05, 1.85, -0.62, 0.68],
          [-0.25, 2.85, -0.1, 0.6],
        ]
      : [[0, 2.1, 0, 1]]
    for (const [x, y, z, s] of blobs)
      parts.push(
        tinted(
          lumpy(new THREE.IcosahedronGeometry(s, Math.min(3, fine + 1)), fine ? 0.14 : 0.2, r).translate(
            x,
            y,
            z,
          ),
          leaf,
          0.5,
        ),
      )
    return parts
  },
  pine(r, fine, leaf, bark) {
    const parts = [tinted(new THREE.CylinderGeometry(0.06, 0.12, 0.9, 6).translate(0, 0.45, 0), bark)],
      rows = fine ? 5 : 3
    for (let i = 0; i < rows; i++) {
      const k = 1 - i / (rows + 0.6),
        cone = new THREE.ConeGeometry(0.92 * k + 0.08, 2.6 / rows + 0.35, fine ? 11 : 7)
      parts.push(
        tinted(
          lumpy(cone, 0.12, r)
            .rotateY(i)
            .translate(0, 0.95 + (i * 2.5) / rows, 0),
          leaf,
          0.5,
        ),
      )
    }
    return parts
  },
  poplar(r, fine, leaf, bark) {
    return [
      tinted(new THREE.CylinderGeometry(0.06, 0.1, 0.8, 6).translate(0, 0.4, 0), bark),
      tinted(
        lumpy(new THREE.IcosahedronGeometry(0.55, fine + 1), 0.16, r)
          .scale(1, 2.7, 1)
          .translate(0, 2.1, 0),
        leaf,
        0.5,
      ),
    ]
  },
  palm(r, fine, leaf, bark) {
    const line = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(),
        new THREE.Vector3(0.1, 1.6, 0),
        new THREE.Vector3(0.5, 3, 0),
      ),
      parts = [tinted(new THREE.TubeGeometry(line, 8, 0.08, 7), bark)]
    for (let i = 0; i < 9; i++) {
      const g = new THREE.PlaneGeometry(1.5, 0.34, 6, 2),
        p = g.attributes.position
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k) + 0.75,
          side = p.getY(k)
        p.setXYZ(
          k,
          x,
          0.25 * Math.sin(x * 2) - x * x * 0.32 - Math.abs(side) * 0.5,
          side * (1.15 - x * 0.55),
        )
      }
      g.computeVertexNormals()
      parts.push(tinted(g.rotateY((i / 9) * 6.283 + r() * 0.4).translate(0.5, 3, 0), leaf, 0.6))
    }
    return parts
  },
  bush(r, fine, leaf) {
    return [
      [0, 0.34, 0, 0.42],
      [0.34, 0.26, 0.1, 0.3],
      [-0.3, 0.25, 0.16, 0.3],
    ].map(([x, y, z, s]) =>
      tinted(lumpy(new THREE.IcosahedronGeometry(s, fine + 1), 0.16, r).translate(x, y, z), leaf, 0.5),
    )
  },
}
const place = new THREE.Object3D()
/**
 * Copies of one shape. `spots` are { x, y, z, scale, turn, color }, everything but x and z may be
 * left out. For a crowd that never moves.
 */
export function copies(geometry, material, spots, { shadow = true } = {}) {
  const m = new THREE.InstancedMesh(geometry, material, Math.max(1, spots.length)),
    white = new THREE.Color('#fff'),
    c = new THREE.Color()
  m.count = spots.length
  spots.forEach((s, i) => {
    place.position.set(s.x, s.y ?? 0, s.z)
    place.rotation.set(0, s.turn ?? 0, 0)
    Array.isArray(s.scale) ? place.scale.set(...s.scale) : place.scale.setScalar(s.scale ?? 1)
    place.updateMatrix()
    m.setMatrixAt(i, place.matrix)
    m.setColorAt(i, s.color ? c.set(s.color) : white)
  })
  m.castShadow = shadow
  m.receiveShadow = true
  return m
}
/**
 * Trees of one kind: round, pine, poplar, palm or bush. They are about 3 m high at scale 1.
 * Without colours in `spots` each one gets its own shade of `color`.
 */
export function forest(
  spots,
  { kind = 'round', color = '#5f8f3e', bark = '#6b4a34', fine = 1, seed = 1, sway = 0.09 } = {},
) {
  const r = random(seed),
    g = mergeGeometries(trees[kind](r, fine, '#ffffff', bark).map((x) => (x.deleteAttribute('uv'), x)))
  // Leaves are white in the shape and take the colour of their copy, bark keeps its own.
  const own = g.attributes.color,
    leaf = new Float32Array(own.count)
  for (let i = 0; i < own.count; i++) leaf[i] = Math.abs(own.getX(i) - own.getZ(i)) < 0.02 ? 1 : 0
  g.setAttribute('leaf', new THREE.BufferAttribute(leaf, 1))
  const material = swaying(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      side: kind === 'palm' ? THREE.DoubleSide : THREE.FrontSide,
    }),
    sway,
    3,
  )
  const old = material.onBeforeCompile
  material.onBeforeCompile = (shader) => {
    old(shader)
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute float leaf;\nvoid main() {')
      .replace(
        '#include <color_vertex>',
        '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb = color * mix(vec3(1.0), instanceColor.rgb, leaf);\n#endif',
      )
  }
  const c = new THREE.Color(),
    tones = spots.map((s) => ({
      turn: r() * 6.283,
      ...s,
      color:
        s.color ??
        '#' +
          c
            .set(color)
            .offsetHSL((r() - 0.5) * 0.05, (r() - 0.5) * 0.12, (r() - 0.5) * 0.09)
            .getHexString(),
    }))
  const m = copies(g, material, tones)
  m.name = kind
  return m
}
/** Stones. `color` may change from stone to stone. */
export function rocks(spots, { color = '#8d8a84', seed = 1 } = {}) {
  const r = random(seed),
    g = lumpy(new THREE.IcosahedronGeometry(0.5, 1), 0.5, r).scale(1, 0.72, 0.86).translate(0, 0.2, 0)
  g.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true })
  const m = copies(
    g,
    material,
    spots.map((s) => ({ turn: r() * 6.283, ...s })),
  )
  m.name = 'rocks'
  return m
}
/** Blades of grass that move in the wind. `spots` stand for tufts, 1000 of them are cheap. */
export function tufts(spots, { color = '#7da24d', height = 0.28, seed = 1 } = {}) {
  const r = random(seed),
    parts = Array.from({ length: 7 }, () => {
      const h = height * (0.6 + r() * 0.6),
        lean = (r() - 0.5) * 0.5 * h,
        g = new THREE.BufferGeometry()
      g.setAttribute(
        'position',
        new THREE.Float32BufferAttribute([-0.018, 0, 0, 0.018, 0, 0, lean, h, lean * 0.4], 3),
      )
      g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0.3, 0, 1, 0.3, 0, 1, 0.3], 3))
      g.setAttribute(
        'color',
        new THREE.Float32BufferAttribute([0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 1, 1, 1], 3),
      )
      return g.rotateY(r() * 6.283).translate((r() - 0.5) * 0.18, 0, (r() - 0.5) * 0.18)
    })
  const material = swaying(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
    0.05,
    height,
  )
  const c = new THREE.Color()
  const m = copies(
    mergeGeometries(parts),
    material,
    spots.map((s) => ({
      turn: r() * 6.283,
      color:
        '#' +
        c
          .set(color)
          .offsetHSL((r() - 0.5) * 0.04, 0, (r() - 0.5) * 0.1)
          .getHexString(),
      ...s,
    })),
    { shadow: false },
  )
  m.name = 'tufts'
  return m
}
/** Spots at random in a circle, with room between them. `free(x, z)` says where nothing may stand. */
export function scatter(
  count,
  radius,
  { from = 0, gap = 0.6, free = () => true, seed = 1, scale = [0.8, 1.3] } = {},
) {
  const r = random(seed),
    out = []
  for (let tries = 0; out.length < count && tries < count * 30; tries++) {
    const a = r() * 6.283,
      far = Math.sqrt(from ** 2 + r() * (radius ** 2 - from ** 2)),
      [x, z] = [Math.cos(a) * far, Math.sin(a) * far]
    if (!free(x, z) || out.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < gap * gap)) continue
    out.push({ x, z, scale: scale[0] + r() * (scale[1] - scale[0]) })
  }
  return out
}
/** Smooth hills: gives a function (x, z) => height from 0 to 1. `wide` is the size of a hill. */
export function hills(wide = 12, seed = 1) {
  const a = noise(8, 8, seed),
    b = noise(24, 24, seed + 5)
  const at = (map, x, z) => {
    const u = (((x % 512) + 512) % 512 | 0) + (((z % 512) + 512) % 512 | 0) * 512
    return map[u]
  }
  const k = 64 / wide
  return (x, z) => at(a, x * k, z * k) * 0.78 + at(b, x * k, z * k) * 0.22
}
/** Land from a height function, with a colour for every point: `color(x, z, y, steep)`. */
export function land(height, { size = 40, parts = 120, color = () => '#7da05a', round = true } = {}) {
  const g = new THREE.PlaneGeometry(size, size, parts, parts).rotateX(-Math.PI / 2),
    p = g.attributes.position,
    colors = new Float32Array(p.count * 3),
    c = new THREE.Color()
  if (round)
    for (let i = 0; i < p.count; i++) {
      // The square becomes a disc, so that no corner sticks out.
      const [x, z] = [p.getX(i) / (size / 2), p.getZ(i) / (size / 2)]
      p.setX(i, (x * Math.sqrt(1 - (z * z) / 2) * size) / 2)
      p.setZ(i, (z * Math.sqrt(1 - (x * x) / 2) * size) / 2)
    }
  for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)))
  g.computeVertexNormals()
  for (let i = 0; i < p.count; i++) {
    c.set(color(p.getX(i), p.getZ(i), p.getY(i), 1 - g.attributes.normal.getY(i)))
    colors.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }))
  m.receiveShadow = true
  m.castShadow = true
  m.name = 'land'
  return m
}
/** Soft clouds made of balls. They look best in toy worlds. */
export function clouds(spots, { color = '#ffffff', seed = 3 } = {}) {
  const r = random(seed),
    parts = [
      [0, 0, 0, 1],
      [0.95, -0.15, 0.1, 0.72],
      [-0.95, -0.18, 0, 0.68],
      [0.4, 0.42, -0.1, 0.66],
      [-0.42, 0.3, 0.15, 0.6],
    ].map(([x, y, z, s]) => new THREE.IcosahedronGeometry(s, 3).translate(x, y, z))
  const m = copies(
    mergeGeometries(parts).scale(1, 0.62, 0.8),
    new THREE.MeshStandardMaterial({ color, roughness: 1, emissive: color, emissiveIntensity: 0.12 }),
    spots.map((s) => ({ turn: r() * 6.283, ...s })),
  )
  m.name = 'clouds'
  return m
}
