/*
 * Light that was tested in pictures. A rig is plain data: take one, change what your subject needs.
 *   tone      neutral keeps product colours true, agx is soft and filmic, aces is strong
 *   back      two colours from the middle to the edge, or null for a see-through page
 *   sky       [top, horizon, ground] for outside; replaces `back`
 *   sun       the light that throws shadows; `from` is its direction, `soft` the size of
 *             the lamp: 0.03 is the sun, 0.5 a big lamp near by
 *   fill      [colour from above, colour from below, power]
 *   env       what shiny things reflect: softbox and strips (studio lamps), room (light from
 *             everywhere, as inside a bright house) or sky
 */
import * as THREE from 'three'

export const rigs = {
  // Bright studio for products: big lamps, soft shadow, true colours.
  studio: {
    tone: 'neutral',
    exposure: 1,
    back: ['#f3f1ec', '#cfcac1'],
    env: 'softbox',
    envPower: 0.75,
    envRoom: 0.55,
    sun: { color: '#fff6ea', power: 2.1, from: [-3, 5.5, 3.2], soft: 0.55 },
    fill: ['#ffffff', '#d8d2c8', 0.35],
    ao: 0.85,
    vignette: 0.12,
    contrast: 0.25,
  },
  // Dark studio: thin lights along the edges. For metal, glass, watches and sound.
  dark: {
    tone: 'neutral',
    exposure: 1.05,
    back: ['#2b2e34', '#08090b'],
    env: 'strips',
    envPower: 0.9,
    envRoom: 0.05,
    sun: { color: '#fff0dc', power: 1.6, from: [-3, 5, 2], soft: 0.5 },
    rim: { color: '#9fc4ff', power: 2.2, from: [4, 2.5, -4] },
    fill: ['#3a4250', '#0a0a0c', 0.5],
    ao: 0.8,
    bloom: 0.35,
    bloomFrom: 1.1,
    vignette: 0.35,
    contrast: 0.25,
  },
  // Everything looks like a model made of clay or paper.
  clay: {
    tone: 'agx',
    exposure: 1.3,
    back: ['#f0dfd2', '#dcb9a4'],
    env: 'softbox',
    envPower: 0.55,
    envRoom: 1,
    sun: { color: '#fff1e0', power: 3, from: [-4, 6, 3], soft: 0.6 },
    fill: ['#ffffff', '#e8bfa6', 0.8],
    ao: 1,
    vignette: 0.1,
    contrast: 0.35,
    color: 1.2,
  },
  day: {
    tone: 'agx',
    exposure: 1.12,
    sky: ['#4f8fd0', '#cfe3f0', '#b9c4bd'],
    clouds: 0.5,
    env: 'sky',
    envPower: 0.7,
    sun: { color: '#fff3dc', power: 4.2, from: [-4, 6, 3], soft: 0.06 },
    fill: ['#cfe4ff', '#a99f86', 0.5],
    ao: 0.9,
    vignette: 0.12,
    contrast: 0.45,
    color: 1.25,
  },
  golden: {
    tone: 'agx',
    exposure: 1.1,
    sky: ['#4a78a8', '#ffc48a', '#a88a72'],
    clouds: 0.6,
    env: 'sky',
    envPower: 0.75,
    sun: { color: '#ffb267', power: 6, from: [-6, 2.6, 2.5], soft: 0.08 },
    fill: ['#9db8dc', '#c48f66', 0.55],
    ao: 0.9,
    bloom: 0.3,
    bloomFrom: 1.6,
    vignette: 0.22,
    contrast: 0.45,
    color: 1.3,
  },
  // Moonlight. The scene needs its own warm lamps: see glow() in paint.js.
  night: {
    tone: 'agx',
    exposure: 1.25,
    sky: ['#070d22', '#2a3a63', '#11162a'],
    stars: 1,
    env: 'sky',
    envPower: 1,
    sun: { color: '#8fb0ff', power: 1.5, from: [5, 6, -3], soft: 0.12 },
    fill: ['#44598f', '#1b1a2c', 0.9],
    ao: 0.7,
    bloom: 1,
    bloomFrom: 0.9,
    vignette: 0.3,
    contrast: 0.35,
    color: 1.3,
  },
}

const skyShader = {
  vertexShader: `varying vec3 vDir;
void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
  fragmentShader: `varying vec3 vDir;
uniform vec3 top, horizon, ground, sun, sunColor;
uniform float stars, clouds, disc, time;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  vec3 d = normalize(vDir);
  float up = d.y, near = max(dot(d, sun), 0.0);
  vec3 c = up > 0.0 ? mix(horizon, top, pow(min(1.0, up * 1.35), 0.62)) : mix(horizon, ground, pow(min(1.0, -up * 6.0), 0.6));
  c += sunColor * (0.10 * pow(near, 5.0) + 0.22 * pow(near, 60.0)) * (1.0 - stars * 0.8);
  if (clouds > 0.0 && up > 0.0) {
    vec3 p = vec3(d.x, 0.0, d.z) / (up + 0.22) * 1.5 + vec3(time * 0.004, 0.0, 0.0);
    float n = noise(p) * 0.5 + noise(p * 2.1) * 0.25 + noise(p * 4.3) * 0.14 + noise(p * 8.7) * 0.08;
    float much = smoothstep(0.5, 0.78, n) * clouds * smoothstep(0.02, 0.3, up);
    c = mix(c, mix(horizon * 0.95 + 0.12, sunColor * 0.3 + horizon * 0.55, near * near), much);
  }
  if (stars > 0.0 && up > -0.05) {
    vec3 p = d * 170.0, cell = floor(p);
    float h = hash(cell), dist = length(fract(p) - 0.5);
    c += vec3(0.8, 0.88, 1.0) * step(0.9965, h) * smoothstep(0.42, 0.0, dist) * (h - 0.9955) * 520.0 * stars * smoothstep(0.0, 0.25, up);
  }
  c += sunColor * disc * smoothstep(0.99955, 0.9998, dot(d, sun)) * mix(9.0, 2.2, step(0.5, stars));
  gl_FragColor = vec4(c, 1.0);
}`,
}
export function skyDome(look) {
  const [top, horizon, ground] = look.sky.map((c) => new THREE.Color(c))
  const sun = new THREE.Vector3(...look.sun.from).normalize(),
    sunColor = new THREE.Color(look.sun.color)
  const values = { top, horizon, ground, sun, sunColor, stars: 0, clouds: 0, disc: 1, time: 0 }
  Object.assign(values, { stars: look.stars ?? 0, clouds: look.clouds ?? 0 })
  const material = new THREE.ShaderMaterial({
    ...skyShader,
    uniforms: Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value }])),
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  })
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), material)
  dome.frustumCulled = false
  dome.renderOrder = -10
  dome.userData.helper = true
  return dome
}

/** A small room with lamps. Shiny things look good because of what they reflect. */
function lamps(kind, room) {
  const scene = new THREE.Scene(),
    low = kind === 'room' ? 0.86 : 0.42
  const wall = new THREE.Mesh(
    new THREE.SphereGeometry(10, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { room: { value: room } },
      vertexShader:
        'varying vec3 p; void main() { p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 p; uniform float room; void main() { gl_FragColor = vec4(vec3(1.0, 0.985, 0.96) * room * (${low.toFixed(2)} + ${(1 - low).toFixed(2)} * smoothstep(-0.7, 0.9, p.y)), 1.0); }`,
    }),
  )
  scene.add(wall)
  const lamp = (x, y, z, w, h, power, color = '#ffffff') => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    material.color.set(color).multiplyScalar(power)
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material)
    mesh.position.set(x, y, z)
    mesh.lookAt(0, 0, 0)
    scene.add(mesh)
  }
  if (kind === 'strips') {
    lamp(-7, 1.5, 2, 1.1, 8, 11)
    lamp(7, 1.5, -1, 0.7, 9, 14, '#dcebff')
    lamp(0.5, 7.5, -1, 6, 1.6, 7)
    lamp(-3, 2, -8, 0.5, 7, 9)
    lamp(2.5, 3, 8.5, 4, 0.7, 2.2)
  } else if (kind === 'room') {
    lamp(-8, 2, 1, 3, 3, 2.6)
    lamp(3, 2, 8, 3, 3, 2.2)
  } else {
    lamp(-1, 8, 1, 7, 5, 4.2, '#fffaf2')
    lamp(-8, 3, 2.5, 3, 6, 5, '#fff6ea')
    lamp(8, 2.5, 0, 1.6, 7, 4.2, '#eef4ff')
    lamp(0, 2.5, 8.5, 5, 1.4, 1.3)
    lamp(3, 1.5, -8.5, 1.2, 6, 3)
  }
  return scene
}

/** A gradient that stands still behind the subject. */
function backdrop([middle, edge]) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d'),
    fill = ctx.createRadialGradient(256, 235, 20, 256, 256, 380)
  fill.addColorStop(0, middle)
  fill.addColorStop(1, edge ?? middle)
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, 512, 512)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** Puts a rig into a scene. `use(look)` changes it later, for example from day to night. */
export class Light {
  constructor(renderer, scene) {
    this.renderer = renderer
    this.scene = scene
    this.pmrem = new THREE.PMREMGenerator(renderer)
    this.sun = new THREE.DirectionalLight()
    this.rim = new THREE.DirectionalLight()
    this.fill = new THREE.HemisphereLight()
    for (const x of [this.sun, this.rim, this.fill]) x.userData.helper = true
    this.sun.castShadow = true
    scene.add(this.sun, this.sun.target, this.rim, this.fill)
  }
  use(look) {
    const { scene, sun, rim, fill } = this
    this.look = look
    this.sky?.removeFromParent()
    this.sky = undefined
    // With `back` the sky still lights the scene, but a calm gradient stands behind it.
    if (look.sky && !look.back) scene.add((this.sky = skyDome(look)))
    scene.background = look.back ? backdrop(look.back) : null
    const room =
      look.env === 'sky' && look.sky ? new THREE.Scene() : lamps(look.env, look.envRoom ?? 0.5)
    if (look.env === 'sky' && look.sky) {
      const dome = skyDome({ ...look, stars: 0 })
      dome.material.uniforms.disc.value = 0
      dome.scale.setScalar(5)
      room.add(dome)
    }
    this.env?.dispose()
    this.env = this.pmrem.fromScene(room, look.env === 'strips' ? 0.01 : 0.03, 0.1, 50)
    scene.environment = this.env.texture
    scene.environmentIntensity = look.envPower ?? 1
    sun.color.set(look.sun.color)
    sun.intensity = look.sun.power
    rim.visible = !!look.rim
    if (look.rim) {
      rim.color.set(look.rim.color)
      rim.intensity = look.rim.power
      rim.position.set(...look.rim.from)
    }
    const [above, below, power] = look.fill
    fill.color.set(above)
    fill.groundColor.set(below)
    fill.intensity = power
    scene.fog = look.fog ? new THREE.Fog(...look.fog) : null
    this.cover(this.middle ?? new THREE.Vector3(), this.radius ?? 3)
  }
  /** Shadows are sharp inside this ball and missing outside of it. Keep it small. */
  cover(middle, radius) {
    const { sun, look } = this,
      size = this.shadowSize ?? 2048
    this.middle = middle.clone()
    this.radius = radius
    const dir = new THREE.Vector3(...look.sun.from).normalize()
    // Steps of whole shadow pixels, so that edges do not shimmer while the light follows someone.
    const step = (radius * 2) / size,
      turn = new THREE.Matrix4().lookAt(dir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)),
      flat = middle.clone().applyMatrix4(turn.clone().invert())
    flat.set(Math.round(flat.x / step) * step, Math.round(flat.y / step) * step, flat.z)
    sun.target.position.copy(flat.applyMatrix4(turn))
    sun.position.copy(sun.target.position).addScaledVector(dir, radius * 2.2)
    const { camera, mapSize } = sun.shadow
    Object.assign(camera, { left: -radius, right: radius, top: radius, bottom: -radius })
    Object.assign(camera, { near: radius * 0.05, far: radius * 4.4 })
    camera.updateProjectionMatrix()
    mapSize.set(size, size)
    sun.shadow.radius = Math.min(0.99, look.sun.soft ?? 0.06)
    sun.shadow.normalBias = step * 1.6
    sun.shadow.bias = -0.00035
    sun.target.updateMatrixWorld()
  }
}
