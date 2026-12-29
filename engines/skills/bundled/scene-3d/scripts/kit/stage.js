/*
 * The stage: canvas, camera, light, one loop, and everything around it that a visitor expects.
 * It fits the picture into any window, gets lighter on slow devices, rests while nobody looks,
 * and lets the script of the skill drive the time for its tests.
 */
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Effects } from './effects.js'
import { Light, rigs } from './light.js'

export { THREE, rigs }
export const test = location.hash === '#test'
export const ease = {
  linear: (t) => t,
  out: (t) => 1 - (1 - t) ** 3,
  inOut: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  spring: (t) => 1 - Math.exp(-6.5 * t) * Math.cos(11 * t) * (1 - t),
}
const vec = (v) => (v?.isVector3 ? v.clone() : new THREE.Vector3(...(v ?? [0, 0, 0])))
const state = (name) => (document.documentElement.dataset.stage = name)

/**
 * @param options.light   name of a rig, see light.js
 * @param options.look    changes to that rig, for example { back: ['#fde', '#c9a'], exposure: 1.1 }
 * @param options.parent  element or selector that holds the picture; the whole window without it
 * @param options.fov     35 for products, 45 for rooms and places, 60 for walking and games
 * @param options.orbit   false when the scene moves the camera itself
 * @param options.zoom    false for a picture inside a page, so that the page still scrolls
 */
export function stage({
  light = 'studio',
  look,
  parent,
  fov = 35,
  orbit = true,
  zoom = true,
  near,
  far,
} = {}) {
  const holder = typeof parent === 'string' ? document.querySelector(parent) : (parent ?? document.body)
  const canvas = document.createElement('canvas')
  canvas.className = 'stage'
  canvas.tabIndex = -1
  let renderer
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      powerPreference: 'high-performance',
    })
  } catch (error) {
    state('failed')
    throw error
  }
  holder.prepend(canvas)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.info.autoReset = false
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(fov, 1, near ?? 0.1, far ?? 200)
  scene.add(camera)
  const lamp = new Light(renderer, scene)
  lamp.shadowSize = phone ? 1024 : 2048
  const s = {
    THREE,
    scene,
    camera,
    canvas,
    renderer,
    phone,
    light: lamp,
    /** What people come to see. It is measured, exported and kept inside the picture. */
    subject: new THREE.Group(),
    /** True when the visitor asked the system for less motion. */
    calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
    time: 0,
    /** Names of cameras for `look`: { from, at, fov, before() }. */
    views: {},
    level: 0,
  }
  s.subject.name = 'subject'
  scene.add(s.subject)
  const rig = { ...(rigs[light] ?? rigs.studio), ...look }
  lamp.use(rig)
  const effects = new Effects(renderer, rig, 4)
  s.effects = effects
  /** Changes the light later. Things that glow or not are up to the scene. */
  s.relight = (name, more) => {
    const next = { ...(rigs[name] ?? rigs.studio), ...more }
    if (next.tone !== effects.look.tone) {
      const old = effects.last
      effects.last = old.clone()
      const from = { neutral: 'Neutral', agx: 'AgX', aces: 'ACESFilmic' }
      effects.last.fragmentShader = old.fragmentShader.replace(
        /c = \w+ToneMapping/,
        `c = ${from[next.tone]}ToneMapping`,
      )
      old.dispose()
    }
    next.aoRadius ??= effects.look.aoRadius
    effects.look = next
    lamp.use(next)
  }

  // ------------------------------------------------------------ camera

  const controls = orbit ? new OrbitControls(camera, canvas) : null
  if (controls) {
    Object.assign(controls, {
      enableDamping: true,
      dampingFactor: 0.07,
      enablePan: false,
      enableZoom: zoom,
    })
    Object.assign(controls, { maxPolarAngle: Math.PI * 0.495, rotateSpeed: 0.8, zoomSpeed: 0.7 })
    if (!zoom) canvas.style.touchAction = 'pan-y'
    let since
    controls.addEventListener('start', () => {
      s.touched = true
      clearTimeout(since)
      controls.autoRotate = false
      flight = null
    })
    controls.addEventListener('end', () => {
      since = setTimeout(() => (controls.autoRotate = !!s.turn && !s.calm), 5000)
    })
  }
  s.controls = controls
  /** Turns the camera around the subject until somebody takes over. Degrees per second. */
  s.spin = (speed = 6) => {
    s.turn = speed
    if (!controls) return
    controls.autoRotate = !s.calm
    controls.autoRotateSpeed = speed / 6
  }
  let flight, framed
  const target = new THREE.Vector3()
  function put(from, at, wide) {
    camera.position.copy(vec(from))
    target.copy(vec(at))
    if (wide) camera.fov = wide
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    if (!controls) return
    controls.target.copy(target)
    // Damping must not carry an old movement into the new place.
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = true
  }
  /** Puts the camera somewhere and stops fitting it to the window. */
  s.place = (from, at, wide) => {
    framed = null
    put(from, at, wide)
  }
  /**
   * Looks at an object from a direction, as near as the window allows: wide and tall windows both
   * show all of it. `side` moves it away from text: 'right' puts it to the right of a headline, and
   * on a phone above it.
   */
  s.frame = (object = s.subject, { from = [0.5, 0.35, 1], fill = 0.82, side, at, fly } = {}) => {
    framed = { object, from: vec(from).normalize(), fill, side, at: at && vec(at) }
    fit(fly)
  }
  function fit(fly) {
    const { object, from, fill, side, at } = framed
    const box = object.isBox3 ? object : bounds(object)
    if (box.isEmpty()) return
    const middle = at ?? box.getCenter(new THREE.Vector3())
    const wide = camera.aspect > 1
    const up = Math.tan((camera.fov * Math.PI) / 360) * fill * (side && !wide ? 0.62 : 1),
      across = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * fill * (side && wide ? 0.56 : 1)
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), from).normalize(),
      above = new THREE.Vector3().crossVectors(from, right)
    let far = 0
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(
        ...['x', 'y', 'z'].map((k, n) => ((i >> n) & 1 ? box.max[k] : box.min[k])),
      )
      p.sub(middle)
      const need = Math.max(Math.abs(p.dot(right)) / across, Math.abs(p.dot(above)) / up)
      far = Math.max(far, need + p.dot(from))
    }
    const size = box.getSize(new THREE.Vector3()).length()
    camera.near = near ?? Math.max(0.01, (far - size) * 0.2, size / 500)
    camera.far = far * 1 + size * 30
    if (side) {
      const [w, h] = [1000 * camera.aspect, 1000]
      const move = side === 'left' ? 1 : -1
      camera.setViewOffset(w, h, wide ? move * w * 0.2 : 0, wide ? 0 : h * 0.17, w, h)
    } else camera.clearViewOffset()
    const goal = middle.clone().addScaledVector(from, far)
    if (controls) Object.assign(controls, { minDistance: far * 0.35, maxDistance: far * 2.2 })
    if (fly && !s.calm && !test) s.fly(goal, middle, fly)
    else put(goal, middle)
  }
  /** Flies somewhere in `seconds`. Resolves when it is there. */
  s.fly = (from, at, seconds = 1.6, wide) => {
    // Before the first picture there is nothing to fly from.
    if (s.calm || test || !s.time) return (put(from, at, wide), Promise.resolve())
    const a = camera.position.clone(),
      b = vec(from),
      c = controls ? controls.target.clone() : target.clone(),
      d = vec(at),
      e = camera.fov
    const mine = (flight = {})
    return s.move(seconds, (t) => {
      if (flight !== mine) return
      put(a.clone().lerp(b, t), c.clone().lerp(d, t), wide && e + (wide - e) * t)
    })
  }

  // ------------------------------------------------------------ time

  const moves = new Set()
  /** Calls `each` with 0 to 1 for some seconds. Resolves at the end. */
  s.move = (seconds, each, how = ease.inOut) =>
    new Promise((ok) => moves.add({ from: s.time, seconds, each, how, ok }))
  let update = () => {}
  function step(dt) {
    s.time += dt
    for (const m of moves) {
      const t = Math.min(1, (s.time - m.from) / m.seconds)
      m.each(m.how(t))
      if (t === 1) (moves.delete(m), m.ok())
    }
    update(dt, s.time)
    if (controls?.enabled) controls.update(dt)
    if (lamp.sky) lamp.sky.material.uniforms.time.value = s.time
  }
  function draw() {
    s.onDraw?.()
    renderer.info.reset()
    for (const c of s.contacts ?? []) if (c.live || !c.done) (c.measure(), (c.done = true))
    effects.render(scene, camera, s.time)
  }

  // ------------------------------------------------------------ window, speed, rest

  // More than two pixels for one costs four times as much and nobody sees it.
  let most = phone ? 1.75 : 2
  function resize() {
    const w = holder === document.body ? innerWidth : holder.clientWidth,
      h = holder === document.body ? innerHeight : holder.clientHeight
    if (!w || !h) return
    const ratio = Math.min(devicePixelRatio, most)
    renderer.setPixelRatio(ratio)
    renderer.setSize(w, h, false)
    effects.resize(Math.round(w * ratio), Math.round(h * ratio), ratio)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    if (framed && !s.touched) fit()
    s.resized?.(w, h)
    if (running) draw()
  }
  /** Each level costs less than the one before. The picture loses sharpness first, then effects. */
  const levels = [
    () => {},
    () => (most = 1.25),
    () => ((most = 1), (effects.on.ao = false)),
    () => {
      most = 0.75
      effects.on.bloom = false
      lamp.shadowSize = 1024
      lamp.sun.shadow.map?.dispose()
      lamp.sun.shadow.map = null
      lamp.cover(lamp.middle, lamp.radius)
    },
  ]
  let slow = 0
  function watch(ms) {
    if (s.time < 1.5) return
    slow = Math.max(0, slow + (ms > 27 ? Math.min(12, ms / 27) : -0.7))
    if (slow < 45 || s.level === levels.length - 1) return
    slow = 0
    levels[++s.level]()
    resize()
  }
  let last,
    running = false,
    seen = true
  function loop(now) {
    if (!running) return
    requestAnimationFrame(loop)
    const ms = now - (last ?? now)
    last = now
    if (!seen) return
    step(Math.min(0.05, ms / 1000))
    draw()
    if (ms < 1500) watch(ms)
  }
  const wake = () => {
    last = undefined
    const on = !document.hidden
    if (on && !running) ((running = true), requestAnimationFrame(loop))
    if (!on) running = false
  }
  addEventListener('resize', resize)
  if (holder !== document.body) new ResizeObserver(resize).observe(holder)
  canvas.addEventListener('webglcontextlost', (e) => (e.preventDefault(), state('failed')))
  canvas.addEventListener('webglcontextrestored', () => (state('ready'), wake()))

  /**
   * Starts the scene. `each(dt, time)` moves things, both in seconds. Without `area` the shadows
   * cover everything that throws one.
   */
  s.run = (each = () => {}, { area } = {}) => {
    update = each
    const box = area ?? bounds(scene, (o) => o.castShadow)
    if (!box.isEmpty()) {
      const ball = box.getBoundingSphere(new THREE.Sphere())
      lamp.cover(ball.center, ball.radius * 1.05)
      effects.look.aoRadius ??= Math.min(ball.radius * 0.22, 1.2)
    }
    resize()
    const ready = renderer.compileAsync(scene, camera).then(() => {
      step(0)
      draw()
      state('ready')
      if (test) return
      document.addEventListener('visibilitychange', wake)
      new IntersectionObserver(([x]) => (seen = x.isIntersecting)).observe(canvas)
      wake()
    })
    ready.catch(() => state('failed'))
    window.scene3d = Object.assign(window.scene3d ?? {}, {
      stage: s,
      ready,
      draw,
      /** Lets time pass without drawing. */
      pass(seconds) {
        for (let left = seconds; left > 1e-6; left -= 1 / 60) step(Math.min(left, 1 / 60))
      },
      framed: () => framed,
      put,
    })
    return ready
  }
  state('loading')
  return s
}

/** The space that visible things take, without helpers such as floor and sky. */
export function bounds(object, only = () => true) {
  const box = new THREE.Box3(),
    one = new THREE.Box3()
  object.updateWorldMatrix(true, true)
  const walk = (o) => {
    if (!o.visible || o.userData.helper) return
    if (o.geometry && only(o)) {
      if (o.isInstancedMesh) (o.computeBoundingBox(), one.copy(o.boundingBox))
      else (o.geometry.computeBoundingBox(), one.copy(o.geometry.boundingBox))
      box.union(one.applyMatrix4(o.matrixWorld))
    }
    o.children.forEach(walk)
  }
  walk(object)
  return box
}
