/*
 * What a small game needs: states, keys and touch, sound without files, simple collisions and
 * sparks. The rules stay in main.js.
 */
import * as THREE from 'three'
import { test } from './stage.js'

// ---------------------------------------------------------------- states

/**
 * A round: ready, playing, won or lost. Enter, Space or a tap starts it. The page shows the state
 * with `data-game` on <html> and fills every [data-score], [data-best], [data-lives] and [data-time].
 *
 * @param rules.start   puts everything back to the beginning
 * @param rules.update  (dt, time in this round) moves the world while somebody plays
 * @param rules.idle    (dt) moves the world on the first and the last screen
 * @param rules.bot     (dt) plays by itself by setting `keys`; the script uses it for its tests
 * @param rules.lose    (dt) plays badly on purpose, when doing nothing does not lose
 */
export function game(stage, keys, { name = 'game', start, update, idle = () => {}, bot, lose }) {
  const root = document.documentElement
  const read = () => {
    try {
      return Number(localStorage.getItem('best:' + name)) || 0
    } catch {
      return 0
    }
  }
  let state = 'ready',
    score = 0,
    since = 0,
    over = 0
  const show = (what, value) =>
    document
      .querySelectorAll(`[data-${what}]`)
      .forEach((e) => e.textContent !== String(value) && (e.textContent = value))
  const g = {
    best: read(),
    get state() {
      return state
    },
    get score() {
      return score
    },
    set score(value) {
      score = value
      show('score', value)
    },
    show,
    begin() {
      if (state === 'playing') return
      sound.wake()
      since = 0
      g.score = 0
      keys.clear()
      start()
      set('playing')
    },
    end(won) {
      if (state !== 'playing') return
      over = stage.time
      if (score > g.best) {
        g.best = score
        try {
          if (!test) localStorage.setItem('best:' + name, score)
        } catch {
          // Private windows keep nothing.
        }
      }
      show('best', g.best)
      set(won ? 'won' : 'lost')
    },
    step(dt) {
      if (state !== 'playing') return idle(dt)
      if (paused && !test) return
      since += dt
      if (g.driver === 'bot') bot?.(dt)
      if (g.driver === 'lose') (lose ?? (() => {}))(dt)
      update(dt, since)
    },
  }
  const set = (next) => {
    state = root.dataset.game = next
  }
  set('ready')
  show('best', g.best)
  let paused = false
  const pause = (on) => {
    paused = on && state === 'playing'
    root.toggleAttribute('data-paused', paused)
  }
  document.addEventListener('visibilitychange', () => document.hidden && pause(true))
  addEventListener('blur', () => pause(true))
  // Nobody wants to start again by accident with the key that was held down when the round ended.
  const go = () =>
    paused
      ? pause(false)
      : state !== 'playing' && (state === 'ready' || stage.time - over > 0.8) && g.begin()
  addEventListener('keydown', (e) => {
    if (e.repeat) return
    if (e.key === 'Enter' || e.key === ' ') go()
    if (e.key === 'p' || e.key === 'Escape') pause(!paused)
  })
  document.querySelectorAll('[data-start]').forEach((e) => e.addEventListener('click', go))
  addEventListener('pointerdown', (e) => paused && e.target === stage.canvas && pause(false))
  window.scene3d = Object.assign(window.scene3d ?? {}, { game: g })
  return g
}

// ---------------------------------------------------------------- keys and touch

/**
 * Reads keyboard, touch and gamepad in the same way: `x` and `y` from -1 to 1 (y is forward), and
 * `hit(name)` once for each press. On a touch screen the left half is a stick, and elements with
 * [data-key="jump"] are buttons. `whole` makes the whole picture a stick.
 */
export function controls(stage, { whole = false, map = {} } = {}) {
  const down = new Set(),
    fresh = new Set(),
    names = {
      ' ': 'jump',
      w: 'up',
      arrowup: 'up',
      s: 'down',
      arrowdown: 'down',
      a: 'left',
      arrowleft: 'left',
      d: 'right',
      arrowright: 'right',
      shift: 'run',
      ...map,
    }
  const press = (name) => (down.has(name) || fresh.add(name), down.add(name))
  addEventListener('keydown', (e) => {
    const name = names[e.key.toLowerCase()]
    if (!name || e.ctrlKey || e.metaKey) return
    if (/^(arrow| )/.test(e.key.toLowerCase())) e.preventDefault()
    if (!e.repeat) press(name)
  })
  addEventListener('keyup', (e) => down.delete(names[e.key.toLowerCase()]))
  addEventListener('blur', () => down.clear())
  const stick = { x: 0, y: 0 }
  let finger
  const { canvas } = stage
  canvas.style.touchAction = 'none'
  const ring = document.querySelector('[data-stick]')
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || finger || (!whole && e.clientX > innerWidth * 0.6)) return
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY }
    canvas.setPointerCapture(e.pointerId)
    if (ring) Object.assign(ring.style, { left: e.clientX + 'px', top: e.clientY + 'px', opacity: 1 })
  })
  canvas.addEventListener('pointermove', (e) => {
    if (finger?.id !== e.pointerId) return
    const [dx, dy] = [e.clientX - finger.x, e.clientY - finger.y],
      far = Math.max(1, Math.hypot(dx, dy) / 46)
    stick.x = dx / 46 / far
    stick.y = -dy / 46 / far
    ring?.firstElementChild?.style.setProperty(
      'transform',
      `translate(${stick.x * 34}px, ${-stick.y * 34}px)`,
    )
  })
  const let_go = (e) => {
    if (finger?.id !== e.pointerId) return
    finger = undefined
    stick.x = stick.y = 0
    if (ring) ring.style.opacity = 0
    ring?.firstElementChild?.style.removeProperty('transform')
  }
  canvas.addEventListener('pointerup', let_go)
  canvas.addEventListener('pointercancel', let_go)
  document.querySelectorAll('[data-key]').forEach((e) => {
    e.addEventListener('pointerdown', (p) => (p.preventDefault(), press(e.dataset.key)))
    for (const kind of ['pointerup', 'pointercancel', 'pointerleave'])
      e.addEventListener(kind, () => down.delete(e.dataset.key))
  })
  const pad = () => navigator.getGamepads?.().find((p) => p?.connected)
  const own = { x: 0, y: 0 }
  return {
    get x() {
      const p = pad()?.axes[0] ?? 0
      return clamp(
        (down.has('right') ? 1 : 0) -
          (down.has('left') ? 1 : 0) +
          stick.x +
          own.x +
          (Math.abs(p) > 0.15 ? p : 0),
        -1,
        1,
      )
    },
    get y() {
      const p = -(pad()?.axes[1] ?? 0)
      return clamp(
        (down.has('up') ? 1 : 0) -
          (down.has('down') ? 1 : 0) +
          stick.y +
          own.y +
          (Math.abs(p) > 0.15 ? p : 0),
        -1,
        1,
      )
    },
    held: (name) => down.has(name) || (name === 'jump' && !!pad()?.buttons[0].pressed),
    /** True once for every press. Ask for it in update(). */
    hit: (name) => fresh.delete(name),
    /** For the bot: steers as if somebody held the stick, or presses a key. */
    steer: (x, y) => Object.assign(own, { x, y }),
    press: (name) => fresh.add(name),
    clear() {
      fresh.clear()
      Object.assign(own, { x: 0, y: 0 })
    },
  }
}
export const clamp = (x, low, high) => Math.min(high, Math.max(low, x))
/** Moves a value towards a goal, equally fast on every device. `speed` 5 is soft, 15 quick. */
export const follow = (value, goal, speed, dt) => value + (goal - value) * (1 - Math.exp(-speed * dt))
/** The same for angles: takes the short way around. */
export const turnTo = (value, goal, speed, dt) =>
  value + Math.atan2(Math.sin(goal - value), Math.cos(goal - value)) * (1 - Math.exp(-speed * dt))

// ---------------------------------------------------------------- collisions

/**
 * Moves a round body out of things that stand still. `walls` are { x, z, w, d } boxes around their
 * middle, with an optional `turn`, or { x, z, r } circles. Gives the things that it touched.
 */
export function slide(body, radius, walls) {
  const hit = []
  for (const o of walls) {
    if (o.top !== undefined && body.y >= o.top) continue
    if (o.r) {
      const [dx, dz] = [body.x - o.x, body.z - o.z],
        far = Math.hypot(dx, dz),
        need = o.r + radius
      if (far >= need) continue
      hit.push(o)
      if (o.soft) continue
      const k = far ? need / far : 1
      body.x = o.x + (far ? dx * k : need)
      body.z = o.z + dz * k
      continue
    }
    const [dx, dz] = [body.x - o.x, body.z - o.z],
      reach = (o.w + o.d) / 2 + radius
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue
    const [sin, cos] = [Math.sin(o.turn ?? 0), Math.cos(o.turn ?? 0)]
    let u = dx * cos - dz * sin,
      v = dx * sin + dz * cos
    const [w, d] = [o.w / 2, o.d / 2],
      [nu, nv] = [clamp(u, -w, w), clamp(v, -d, d)],
      far = Math.hypot(u - nu, v - nv)
    if (far >= radius) continue
    hit.push(o)
    if (o.soft) continue
    if (far) {
      u = nu + ((u - nu) / far) * radius
      v = nv + ((v - nv) / far) * radius
    } else if (w - Math.abs(u) < d - Math.abs(v)) u = (u < 0 ? -1 : 1) * (w + radius)
    else v = (v < 0 ? -1 : 1) * (d + radius)
    body.x = o.x + u * cos + v * sin
    body.z = o.z - u * sin + v * cos
  }
  return hit
}
export const near = (a, b, far) =>
  (a.x - b.x) ** 2 + ((a.y ?? 0) - (b.y ?? 0)) ** 2 + (a.z - b.z) ** 2 < far * far

// ---------------------------------------------------------------- sparks and shaking

/** Small things that fly: sparks, dust, drops, confetti. One draw call for all of them. */
export function sparks(
  stage,
  { most = 240, size = 0.08, geometry = new THREE.IcosahedronGeometry(1, 0), glow = 1.5 } = {},
) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.6 })
  // The colour of each one also shines, so that bloom can find it.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `totalEmissiveRadiance += vColor.rgb * ${glow.toFixed(2)};`,
    )
  }
  const m = new THREE.InstancedMesh(geometry, material, most),
    list = [],
    o = new THREE.Object3D(),
    c = new THREE.Color()
  m.frustumCulled = false
  m.userData.helper = true
  m.count = 0
  m.setColorAt(0, c)
  stage.scene.add(m)
  return {
    /** `up` is the speed upwards, `wide` to the sides, `fall` the gravity. */
    burst(
      at,
      { count = 14, color = '#ffd27a', speed = 3, up = 3, fall = 9, life = 0.7, grow = 1 } = {},
    ) {
      for (let i = 0; i < count && list.length < most; i++) {
        const a = Math.random() * 6.283,
          k = speed * (0.4 + Math.random() * 0.6),
          tone = Array.isArray(color) ? color[(Math.random() * color.length) | 0] : color
        list.push({
          x: at.x,
          y: at.y ?? 0,
          z: at.z,
          vx: Math.cos(a) * k,
          vy: up * (0.5 + Math.random() * 0.7),
          vz: Math.sin(a) * k,
          fall,
          life: life * (0.6 + Math.random() * 0.6),
          age: 0,
          tone,
          grow,
          spin: Math.random() * 6,
        })
      }
    },
    update(dt) {
      let n = 0
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]
        p.age += dt
        if (p.age > p.life) {
          list.splice(i, 1)
          continue
        }
        p.vy -= p.fall * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.z += p.vz * dt
        const k = p.age / p.life
        o.position.set(p.x, p.y, p.z)
        o.rotation.set(p.spin + p.age * 6, p.spin * 2 + p.age * 5, 0)
        o.scale.setScalar(size * (1 + (p.grow - 1) * k) * (1 - k * k))
        o.updateMatrix()
        m.setMatrixAt(n, o.matrix)
        m.setColorAt(n++, c.set(p.tone))
      }
      m.count = n
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true
    },
  }
}
/** A short shake after a hit. Add `shake.x` and `shake.y` to the camera. Off with less motion. */
export function shaker(stage) {
  let power = 0
  return {
    x: 0,
    y: 0,
    hit: (much = 0.3) => (power = stage.calm ? 0 : Math.max(power, much)),
    update(dt) {
      power = Math.max(0, power - dt * 0.9)
      this.x = Math.sin(stage.time * 71) * power * power * 1.6
      this.y = Math.cos(stage.time * 83) * power * power * 1.6
    },
  }
}

// ---------------------------------------------------------------- sound

let audio, out, room
/** Sounds made from tones and noise. They are silent until somebody touches the page. */
export const sound = {
  muted: false,
  wake() {
    if (test) return
    audio ??= new AudioContext()
    audio.resume()
    if (out) return
    out = new GainNode(audio, { gain: 0.5 })
    const limit = new DynamicsCompressorNode(audio, { threshold: -14, ratio: 6 })
    out.connect(limit).connect(audio.destination)
    // A short echo puts all sounds into the same place.
    room = new ConvolverNode(audio)
    const tail = audio.createBuffer(2, audio.sampleRate * 1.1, audio.sampleRate)
    for (let side = 0; side < 2; side++) {
      const d = tail.getChannelData(side)
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2
    }
    room.buffer = tail
    room.connect(new GainNode(audio, { gain: 0.22 })).connect(out)
  },
  mute(on = !this.muted) {
    this.muted = on
    if (out) out.gain.setTargetAtTime(on ? 0 : 0.5, audio.currentTime, 0.02)
    return on
  },
  /** One tone. `to` lets it slide, `type` is sine, triangle, square or sawtooth. */
  tone(from, { to = from, length = 0.2, type = 'sine', volume = 0.3, after = 0, echo = true } = {}) {
    if (!out || this.muted) return
    const t = audio.currentTime + after,
      osc = new OscillatorNode(audio, { type, frequency: from }),
      gain = new GainNode(audio, { gain: 0 })
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length)
    gain.gain.linearRampToValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0008, t + length)
    osc.connect(gain).connect(out)
    if (echo) gain.connect(room)
    osc.start(t)
    osc.stop(t + length + 0.05)
  },
  /** Filtered noise: steps, wind, splash, crash. */
  hiss({ from = 1200, to = from, length = 0.2, volume = 0.25, q = 1, after = 0 } = {}) {
    if (!out || this.muted) return
    const t = audio.currentTime + after,
      buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * length), audio.sampleRate),
      d = buffer.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const source = new AudioBufferSourceNode(audio, { buffer }),
      filter = new BiquadFilterNode(audio, { type: 'bandpass', frequency: from, Q: q }),
      gain = new GainNode(audio, { gain: volume })
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + length)
    gain.gain.setValueAtTime(volume, t)
    gain.gain.exponentialRampToValueAtTime(0.0008, t + length)
    source.connect(filter).connect(gain).connect(out)
    gain.connect(room)
    source.start(t)
  },
  take(step = 0) {
    // Each one in a row is a little higher, up to an octave and a half.
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19],
      f = 523 * 2 ** (scale[Math.min(step, 8)] / 12)
    this.tone(f, { length: 0.22, type: 'triangle', volume: 0.26 })
    this.tone(f * 1.5, { length: 0.35, volume: 0.16, after: 0.06 })
  },
  jump() {
    this.tone(210, { to: 520, length: 0.18, type: 'triangle', volume: 0.22 })
  },
  land() {
    this.hiss({ from: 300, to: 90, length: 0.12, volume: 0.3 })
  },
  step() {
    this.hiss({ from: 700, to: 260, length: 0.05, volume: 0.07 })
  },
  hit() {
    this.tone(150, { to: 45, length: 0.35, type: 'square', volume: 0.22 })
    this.hiss({ from: 900, to: 120, length: 0.3, volume: 0.4 })
  },
  whoosh() {
    this.hiss({ from: 400, to: 1900, length: 0.28, volume: 0.16, q: 0.8 })
  },
  splash() {
    this.hiss({ from: 1500, to: 380, length: 0.45, volume: 0.22, q: 0.6 })
  },
  win() {
    ;[523, 659, 784, 1047].forEach((f, i) =>
      this.tone(f, { length: 0.5, type: 'triangle', volume: 0.24, after: i * 0.11 }),
    )
  },
  lose() {
    ;[392, 330, 262].forEach((f, i) =>
      this.tone(f, { to: f * 0.94, length: 0.45, type: 'triangle', volume: 0.24, after: i * 0.17 }),
    )
  },
  /** Quiet music from a few notes, for example [220, 262, 330, 392]. Gives a function that stops it. */
  music(notes, { speed = 0.42, volume = 0.07, type = 'sine' } = {}) {
    let next = 0,
      i = 0
    const timer = setInterval(() => {
      if (!out || document.hidden) return
      if (next < audio.currentTime) next = audio.currentTime + 0.05
      while (next < audio.currentTime + 0.4) {
        const f = notes[(i * 5 + ((i / 8) | 0) * 3) % notes.length],
          after = next - audio.currentTime
        if (i % 4 !== 3) this.tone(f, { length: speed * 2.6, type, volume, after })
        if (i % 8 === 0)
          this.tone(notes[(i / 8) % notes.length | 0] / 2, {
            length: speed * 7,
            volume: volume * 1.3,
            after,
          })
        next += speed
        i++
      }
    }, 120)
    return () => clearInterval(timer)
  },
}
