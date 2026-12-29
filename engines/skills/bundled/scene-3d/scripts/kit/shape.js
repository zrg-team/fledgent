/*
 * Shapes with soft edges and textures in metres. Nothing real has a perfectly sharp edge: the thin
 * line of light on a rounded one is what makes a picture look expensive.
 */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import {
  mergeGeometries,
  mergeVertices,
  toCreasedNormals,
} from 'three/addons/utils/BufferGeometryUtils.js'
import { paint } from './paint.js'

/** Lays the texture over the shape from six sides, so that one repeat is `size` metres everywhere. */
export function metres(geometry, size = 1) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry,
    p = g.attributes.position,
    uv = new Float32Array(p.count * 2),
    [a, b, c, n, e] = Array.from({ length: 5 }, () => new THREE.Vector3())
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1)
    c.fromBufferAttribute(p, i + 2)
    n.crossVectors(b.sub(a), e.copy(c).sub(a))
    const [x, y, z] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)]
    const [u, v] = y >= x && y >= z ? ['x', 'z'] : x > z ? ['z', 'y'] : ['x', 'y']
    for (let k = i; k < i + 3; k++) {
      e.fromBufferAttribute(p, k)
      uv[k * 2] = e[u] / size
      uv[k * 2 + 1] = e[v] / size
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}
/** Pipes and round bodies are wrapped along their own length, in metres. */
function wrapped(geometry, size) {
  const uv = geometry.attributes.uv,
    [u, v] = geometry.userData.way
  const round = Math.max(1, Math.round(v / size))
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (u / size), uv.getY(i) * round)
  geometry.userData.way = undefined
  return geometry
}
const white = paint.clay()
/**
 * Puts a shape into the world. `at` and `turn` are [x, y, z], turns in degrees. A material from
 * paint.js gets its texture in metres; `raw` keeps the one of the shape, `grain: 'up'` turns wood
 * and brushed metal by a quarter.
 */
export function mesh(
  geometry,
  material = white,
  { at, turn, scale, name, raw, grain, shadow = true } = {},
) {
  const size = material.userData?.size
  let g = geometry
  if (!raw && size && (material.map || material.normalMap)) {
    g = geometry.userData.way ? wrapped(geometry, size) : metres(geometry, size)
    if (grain) {
      const uv = g.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i))
    }
  }
  const m = new THREE.Mesh(g, material)
  if (at) m.position.set(...at)
  if (turn) m.rotation.set(...turn.map((x) => (x * Math.PI) / 180))
  if (scale) typeof scale === 'number' ? m.scale.setScalar(scale) : m.scale.set(...scale)
  if (name) m.name = name
  m.castShadow = shadow && !material.transparent
  m.receiveShadow = true
  return m
}
/** A group from parts, with the same options as `mesh`. */
export function group(parts, { at, turn, scale, name } = {}) {
  const g = new THREE.Group()
  g.add(...parts.flat(9).filter(Boolean))
  if (at) g.position.set(...at)
  if (turn) g.rotation.set(...turn.map((x) => (x * Math.PI) / 180))
  if (scale) g.scale.setScalar(scale)
  if (name) g.name = name
  return g
}

/** A turned body whose texture runs along its outline. */
function lathe(line, round) {
  // The outside has to be outside, no matter in which direction the outline was drawn.
  const area = line.reduce(
    (n, p, i) => n + p.x * line[(i + 1) % line.length].y - line[(i + 1) % line.length].x * p.y,
    0,
  )
  if (area < 0) line = line.toReversed()
  const g = new THREE.LatheGeometry(line, round),
    uv = g.attributes.uv
  let long = 0,
    wide = 0
  line.forEach((p, i) => ((long += i ? p.distanceTo(line[i - 1]) : 0), (wide = Math.max(wide, p.x))))
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i))
  g.userData.way = [long, Math.PI * 2 * wide]
  return g
}

export const shape = {
  /** A box that stands on its own y = 0. `soft` is the radius of its edges. */
  box: (
    w,
    h,
    d,
    soft = Math.min(w, h, d) * 0.08,
    smooth = Math.max(w, h, d) * soft > 0.02 ? 3 : soft > 0.012 ? 2 : 1,
  ) => {
    const g = soft
      ? new RoundedBoxGeometry(w, h, d, smooth, Math.min(soft, Math.min(w, h, d) * 0.499))
      : new THREE.BoxGeometry(w, h, d)
    return g.translate(0, h / 2, 0)
  },
  /** A round body from an outline of [radius, height] points. Points with a third value stay sharp. */
  turned: (points, { round = 96, smooth = true } = {}) => {
    const parts = [[]]
    for (const p of points) {
      parts.at(-1).push(new THREE.Vector2(p[0], p[1]))
      if (p[2]) parts.push([new THREE.Vector2(p[0], p[1])])
    }
    const line = parts
      .filter((x) => x.length > 1)
      .flatMap((x) => (smooth && x.length > 2 ? new THREE.SplineCurve(x).getPoints(x.length * 8) : x))
    return lathe(line, round)
  },
  cylinder: (r, h, { top = r, soft = Math.min(r, h) * 0.08, round = 64 } = {}) => {
    const line = [new THREE.Vector2(0.0001, 0)]
    const corner = (cx, cy, from) => {
      const n = soft < 0.01 ? 2 : 5
      for (let i = 0; i <= n; i++) {
        const a = from + ((Math.PI / 2) * i) / n
        line.push(new THREE.Vector2(cx + Math.cos(a) * soft, cy + Math.sin(a) * soft))
      }
    }
    corner(r - soft, soft, -Math.PI / 2)
    corner(top - soft, h - soft, 0)
    line.push(new THREE.Vector2(0.0001, h))
    return lathe(line, round)
  },
  ball: (r, round = 48) => new THREE.SphereGeometry(r, round, Math.ceil(round * 0.7)),
  ring: (r, thick, { round = 96, flat = 1 } = {}) =>
    new THREE.TorusGeometry(r, thick, 20, round).scale(1, 1, flat),
  capsule: (r, length) => new THREE.CapsuleGeometry(r, length, 12, 40),
  /** A pipe or cable along points. */
  tube: (points, r = 0.02, { parts = points.length * 14, closed = false, round = 16 } = {}) => {
    const line = new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(...p)),
      closed,
    )
    const g = new THREE.TubeGeometry(line, parts, r, round, closed)
    g.userData.way = [line.getLength(), Math.PI * 2 * r]
    return g
  },
  /** A flat outline of [x, y] points or a THREE.Shape, made thick. It lies in x and y. */
  plate: (outline, thick, { soft = thick * 0.2, holes = [], curve = 24 } = {}) => {
    const s =
      outline instanceof THREE.Shape
        ? outline
        : new THREE.Shape(outline.map((p) => new THREE.Vector2(...p)))
    for (const h of holes)
      s.holes.push(h instanceof THREE.Path ? h : new THREE.Path(h.map((p) => new THREE.Vector2(...p))))
    return new THREE.ExtrudeGeometry(s, {
      depth: Math.max(0.0001, thick - soft * 2),
      bevelEnabled: soft > 0,
      bevelSize: soft,
      bevelThickness: soft,
      bevelOffset: -soft,
      bevelSegments: 4,
      curveSegments: curve,
    }).translate(0, 0, soft - thick / 2)
  },
  /** An outline with round corners, for `plate`. */
  rounded: (w, h, r) => {
    const s = new THREE.Shape(),
      [x, y] = [w / 2, h / 2]
    r = Math.min(r, x, y)
    s.moveTo(-x + r, -y)
      .lineTo(x - r, -y)
      .absarc(x - r, -y + r, r, -Math.PI / 2, 0)
    s.lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2)
    s.lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI)
    s.lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5)
    return s
  },
  /** An outline that goes smoothly through its points. */
  smooth: (points) =>
    new THREE.Shape(
      new THREE.SplineCurve([...points, points[0]].map((p) => new THREE.Vector2(...p))).getPoints(
        points.length * 10,
      ),
    ),
}
/** Calls `make(angle, i)` for places around a circle: hour marks, screws, chairs. */
export const around = (count, make) =>
  Array.from({ length: count }, (_, i) => make((i / count) * Math.PI * 2, i))

/** Joins what does not move by itself: one draw call for each material and not for each part. */
export function join(object) {
  object.updateWorldMatrix(true, true)
  const back = object.matrixWorld.clone().invert(),
    kinds = new Map(),
    rest = new THREE.Group()
  object.traverse((o) => {
    if (!o.isMesh) return
    if (o.isInstancedMesh || Array.isArray(o.material)) return rest.attach(o.clone())
    const key = o.material.uuid + o.castShadow
    if (!kinds.has(key)) kinds.set(key, { material: o.material, cast: o.castShadow, list: [] })
    let g = o.geometry.clone()
    for (const name of Object.keys(g.attributes))
      if (!/^(position|normal|uv|color)$/.test(name)) g.deleteAttribute(name)
    if (g.index) g = g.toNonIndexed()
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(back, o.matrixWorld))
    kinds.get(key).list.push(g)
  })
  const out = new THREE.Group()
  out.name = object.name
  for (const { material, cast, list } of kinds.values()) {
    if (list.some((g) => g.attributes.color))
      for (const g of list)
        g.attributes.color ??
          g.setAttribute(
            'color',
            new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3),
          )
    const m = new THREE.Mesh(mergeVertices(mergeGeometries(list)), material)
    m.name = material.name
    m.castShadow = cast
    m.receiveShadow = true
    out.add(m)
  }
  if (rest.children.length) out.add(...rest.children)
  out.position.copy(object.position)
  out.rotation.copy(object.rotation)
  out.scale.copy(object.scale)
  return out
}
export { mergeGeometries, toCreasedNormals }

// ---------------------------------------------------------------- floors

/** An endless studio floor: only the shadow is drawn, so that it melts into the background. */
export function floor({ power = 0.32, size = 60, y = 0 } = {}) {
  const f = new THREE.Mesh(
    new THREE.CircleGeometry(size, 64),
    new THREE.ShadowMaterial({ opacity: power, color: '#060403' }),
  )
  f.rotation.x = -Math.PI / 2
  f.position.y = y
  f.receiveShadow = true
  f.userData.helper = true
  return f
}
/** A solid ground, for example `ground(paint.grass(), 30)`. */
export function ground(material, size = 20, y = 0) {
  const f = mesh(new THREE.CircleGeometry(size, 96).rotateX(-Math.PI / 2), material, { at: [0, y, 0] })
  f.castShadow = false
  f.userData.helper = true
  return f
}
/**
 * The dark, soft spot right under a thing. It ties it to the floor when most light comes from all
 * around. `live` measures again for every picture, for things that move.
 */
export function contact(
  stage,
  { size, height, power = 0.62, blur = 1, y = 0.002, live = false, object = stage.subject } = {},
) {
  const { renderer, scene } = stage
  const box = new THREE.Box3().setFromObject(object),
    wide = size ?? Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 1.9,
    high = height ?? Math.max(0.05, (box.max.y - box.min.y) * 0.45)
  const target = () =>
    new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: true })
  const [a, b] = [target(), target()]
  const eye = new THREE.OrthographicCamera(-wide / 2, wide / 2, wide / 2, -wide / 2, 0, high)
  const depth = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader:
      'varying float far; void main() { vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); far = p.z * 0.5 + 0.5; gl_Position = p; }',
    fragmentShader:
      'varying float far; void main() { gl_FragColor = vec4(vec3(pow(1.0 - far, 1.6)), 1.0); }',
  })
  const soft = new THREE.ShaderMaterial({
    uniforms: { image: { value: null }, dir: { value: new THREE.Vector2() } },
    vertexShader:
      'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D image; uniform vec2 dir;
void main() { float s = 0.0, w = 0.0; for (int i = -8; i <= 8; i++) { float k = exp(-float(i * i) / 30.0); s += texture2D(image, vUv + dir * float(i)).r * k; w += k; } gl_FragColor = vec4(vec3(s / w), 1.0); }`,
    depthTest: false,
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), soft)
  quad.frustumCulled = false
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(wide, wide).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { image: { value: a.texture }, power: { value: power } },
      vertexShader:
        'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'varying vec2 vUv; uniform sampler2D image; uniform float power; void main() { float s = texture2D(image, vec2(vUv.x, 1.0 - vUv.y)).r; gl_FragColor = vec4(vec3(0.006, 0.005, 0.004), min(1.0, s * 1.25) * power); }',
      transparent: true,
      depthWrite: false,
    }),
  )
  plane.userData.helper = true
  plane.renderOrder = 1
  const middle = box.getCenter(new THREE.Vector3())
  plane.position.set(middle.x, y, middle.z)
  eye.position.set(middle.x, y, middle.z)
  eye.rotation.x = Math.PI / 2
  plane.measure = () => {
    const { background, overrideMaterial, environment, fog } = scene
    const hidden = []
    scene.traverse(
      (o) => o.userData.helper && o.visible && !o.isLight && ((o.visible = false), hidden.push(o)),
    )
    Object.assign(scene, { background: null, overrideMaterial: depth, fog: null })
    const shadows = renderer.shadowMap.autoUpdate
    renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(a)
    renderer.setClearColor(0, 1)
    renderer.clear()
    renderer.render(scene, eye)
    Object.assign(scene, { background, overrideMaterial, environment, fog })
    for (const power of [1.6 * blur, 0.8 * blur]) {
      for (const [from, to, dir] of [
        [a, b, [power / 256, 0]],
        [b, a, [0, power / 256]],
      ]) {
        soft.uniforms.image.value = from.texture
        soft.uniforms.dir.value.set(...dir)
        renderer.setRenderTarget(to)
        renderer.render(quad, eye)
      }
    }
    renderer.setRenderTarget(null)
    renderer.setClearColor(0, 0)
    renderer.shadowMap.autoUpdate = shadows
    hidden.forEach((o) => (o.visible = true))
  }
  plane.live = live
  scene.add(plane)
  stage.contacts = [...(stage.contacts ?? []), plane]
  return plane
}
