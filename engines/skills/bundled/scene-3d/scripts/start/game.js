/*
 * A complete small game: run, jump, collect, avoid, win, lose, start again. Replace the world, the
 * figure and the rules with your own. The order of the parts is a good one to keep.
 */
import { stage, THREE } from './kit/stage.js'
import { paint } from './kit/paint.js'
import { group, mesh, shape } from './kit/shape.js'
import { clouds, copies, forest, hills, land, rocks, scatter, tufts, wind } from './kit/nature.js'
import { controls, follow, game, near, shaker, slide, sound, sparks, turnTo } from './kit/play.js'

const s = stage({
  light: 'golden',
  orbit: false,
  fov: 42,
  look: { exposure: 1.2, sky: ['#5b8fc4', '#ffd3a1', '#f0b48e'], clouds: 0.3 },
})
const keys = controls(s)
const { scene, camera } = s

// ---------------------------------------------------------------- the world

const R = 14
const hill = hills(9, 4)
/** Height of the ground. It is flat enough to run and falls away at the edge. */
const high = (x, z) => {
  const far = Math.hypot(x, z)
  return hill(x, z) * 0.9 - Math.max(0, far - R + 1.4) ** 2 * 0.35
}
const top = land(high, {
  size: R * 2 + 2.4,
  parts: 110,
  color: (x, z, y, steep) =>
    steep > 0.2 ? '#a9784f' : hill(x * 3, z * 3) > 0.52 ? '#8fb34f' : '#7ca545',
})
const under = mesh(
  shape.turned(
    [
      [0.01, -9],
      [2.4, -7.4],
      [5, -5.6],
      [7.4, -3.4],
      [10.6, -1.9],
      [13.1, -0.75],
    ],
    { round: 40 },
  ),
  undefined,
)
under.material = new THREE.MeshStandardMaterial({ color: '#9a6b4c', roughness: 1, flatShading: true })
const p = under.geometry.attributes.position
for (let i = 0; i < p.count; i++) {
  const k = 1 + (hill(p.getX(i) * 2.2 + p.getY(i) * 3, p.getZ(i) * 2.2) - 0.5) * 0.45
  p.setX(i, p.getX(i) * k)
  p.setZ(i, p.getZ(i) * k)
}
scene.add(top, under)

const stand = (list) => list.map((o) => ({ ...o, y: high(o.x, o.z) - 0.03 }))
const free = (x, z) => Math.hypot(x, z) > 2.5
const trunks = stand(scatter(15, R - 1.6, { from: 6, gap: 2.4, seed: 3, scale: [0.75, 1.2] }))
const stones = stand(
  scatter(12, R - 1.5, {
    from: 4,
    gap: 2,
    seed: 8,
    scale: [0.7, 1.7],
    free: (x, z) => trunks.every((t) => Math.hypot(t.x - x, t.z - z) > 1.3),
  }),
)
scene.add(
  forest(trunks.slice(0, 9), { color: '#c9803a', fine: 2, seed: 2 }),
  forest(trunks.slice(9), { kind: 'pine', color: '#4f7d4a', fine: 1, seed: 5 }),
  rocks(stones, { color: '#b5a79a' }),
  tufts(stand(scatter(700, R - 0.6, { gap: 0.15, seed: 6 })), { color: '#9dbb58' }),
  clouds(
    [
      [-20, -3, -16, 3],
      [18, -6, -20, 3.6],
      [-15, -9, 6, 2.6],
      [19, -8, 4, 2.4],
      [2, -4, -30, 4],
      [-34, 1, -30, 4],
    ].map(([x, y, z, scale]) => ({ x, y, z, scale })),
  ),
)
const walls = [
  ...trunks.map((t) => ({ x: t.x, z: t.z, r: 0.28 * t.scale })),
  ...stones.map((t) => ({ x: t.x, z: t.z, r: 0.44 * t.scale })),
]

// ---------------------------------------------------------------- the figure

const cream = paint.clay({ color: '#fff3df' }),
  red = paint.lacquer({ color: '#e2533f', flake: 0 }),
  ink = paint.plain({ color: '#241a2b', gloss: 0.8 })
const legs = [-0.15, 0.15].map((x) => mesh(shape.capsule(0.09, 0.12), red, { at: [x, 0.14, 0] }))
const body = group([
  mesh(shape.capsule(0.34, 0.26), cream, { at: [0, 0.64, 0] }),
  mesh(shape.ring(0.33, 0.06), red, { at: [0, 0.56, 0], turn: [90, 0, 0] }),
  ...[-0.13, 0.13].map((x) =>
    mesh(shape.ball(0.05, 16), ink, { at: [x, 0.86, 0.29], scale: [1, 1.35, 0.6] }),
  ),
  ...[-0.2, 0.2].map((x) =>
    mesh(
      shape.turned(
        [
          [0.001, 0.34],
          [0.06, 0.26],
          [0.09, 0.1],
          [0.05, 0],
        ],
        { round: 20 },
      ),
      cream,
      { at: [x, 1.05, 0], turn: [0, 0, x * -70] },
    ),
  ),
])
const hero = group([body, ...legs])
scene.add(hero)
const me = { x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, turn: 0, safe: 0, lives: 3, step: 0 }

// ---------------------------------------------------------------- stars and jellies

const starShape = new THREE.Shape(
  Array.from({ length: 10 }, (_, i) =>
    new THREE.Vector2(Math.sin((i * Math.PI) / 5), Math.cos((i * Math.PI) / 5)).multiplyScalar(
      i % 2 ? 0.17 : 0.34,
    ),
  ),
)
const starLook = new THREE.MeshStandardMaterial({
  color: '#ffc531',
  emissive: '#ff9d1f',
  emissiveIntensity: 0.9,
  roughness: 0.3,
})
const stars = stand(
  scatter(12, R - 2.2, {
    from: 3,
    gap: 3.4,
    seed: 21,
    free: (x, z) => free(x, z) && walls.every((w) => Math.hypot(w.x - x, w.z - z) > w.r + 0.8),
  }),
)
const starMesh = copies(shape.plate(starShape, 0.16, { soft: 0.05 }), starLook, stars)
starMesh.frustumCulled = false
scene.add(starMesh)
const spot = new THREE.Object3D()

const jelly = new THREE.MeshPhysicalMaterial({
  color: '#a45bd0',
  roughness: 0.18,
  clearcoat: 1,
  emissive: '#5a1f8a',
  emissiveIntensity: 0.35,
})
const foes = Array.from({ length: 5 }, (_, i) => {
  const o = group([
    mesh(
      shape.turned(
        [
          [0.001, 0.62],
          [0.26, 0.56],
          [0.42, 0.34],
          [0.46, 0.1],
          [0.36, 0],
          [0.001, 0],
        ],
        { round: 32 },
      ),
      jelly,
    ),
    ...[-0.14, 0.14].map((x) => mesh(shape.ball(0.06, 14), ink, { at: [x, 0.36, 0.36] })),
  ])
  scene.add(o)
  return { o, home: (i / 5) * Math.PI * 2 + 0.5 }
})

// ---------------------------------------------------------------- rules

const fly = sparks(s),
  shake = shaker(s)
const eye = new THREE.Vector3(),
  look = new THREE.Vector3()
let combo = 0,
  since = 9

function hurt() {
  me.lives--
  me.safe = 1.6
  g.show('lives', '♥'.repeat(me.lives) + '♡'.repeat(3 - me.lives))
  shake.hit(0.45)
  sound.hit()
  fly.burst({ x: me.x, y: me.y + 0.6, z: me.z }, { color: ['#e2533f', '#fff3df'], count: 18 })
  if (me.lives) return
  sound.lose()
  g.end(false)
}
const g = game(s, keys, {
  name: '{name}',
  start() {
    Object.assign(me, { x: 0, z: 0, y: high(0, 0), vx: 0, vz: 0, vy: 0, turn: 0, safe: 1, lives: 3 })
    for (const t of stars) t.gone = 0
    for (const f of foes)
      Object.assign(f, {
        x: Math.cos(f.home) * 9,
        z: Math.sin(f.home) * 9,
        flat: 0,
        out: 0,
        phase: f.home * 3,
      })
    g.show('lives', '♥♥♥')
    combo = 0
  },
  update(dt, time) {
    // The figure: speed follows the stick, so that starting and stopping feel soft.
    const push = Math.hypot(keys.x, keys.y),
      k = push > 1 ? 1 / push : 1
    me.vx = follow(me.vx, keys.x * k * 5.6, 11, dt)
    me.vz = follow(me.vz, -keys.y * k * 5.6, 11, dt)
    me.x += me.vx * dt
    me.z += me.vz * dt
    slide(me, 0.32, walls)
    const far = Math.hypot(me.x, me.z)
    if (far > R - 0.7) ((me.x *= (R - 0.7) / far), (me.z *= (R - 0.7) / far))
    const floor = high(me.x, me.z),
      stands = me.y <= floor + 0.02
    if (stands && keys.hit('jump')) ((me.vy = 7.4), sound.jump())
    me.vy -= 19 * dt
    me.y = Math.max(floor, me.y + me.vy * dt)
    if (me.y === floor) {
      if (me.vy < -4)
        (sound.land(),
          fly.burst(me, { color: '#e8d3a8', count: 7, speed: 1.6, up: 1, fall: 3, life: 0.4 }))
      me.vy = 0
    }
    const speed = Math.hypot(me.vx, me.vz)
    if (speed > 0.4) me.turn = turnTo(me.turn, Math.atan2(me.vx, me.vz), 14, dt)
    me.step += speed * dt * 2.6
    me.safe -= dt
    since += dt

    for (const t of stars) {
      if (t.gone || !near({ x: me.x, y: me.y + 0.5, z: me.z }, { x: t.x, y: t.y + 0.7, z: t.z }, 0.95))
        continue
      t.gone = 0.001
      combo = since < 2.2 ? combo + 1 : 0
      since = 0
      g.score++
      sound.take(combo)
      fly.burst({ x: t.x, y: t.y + 0.7, z: t.z }, { count: 20 })
      if (g.score === stars.length) (sound.win(), g.end(true))
    }
    for (const f of foes) {
      if (f.out > 0) {
        f.out -= dt
        if (f.out <= 0) Object.assign(f, { x: Math.cos(f.home) * 11, z: Math.sin(f.home) * 11 })
        continue
      }
      const [dx, dz] = [me.x - f.x, me.z - f.z],
        away = Math.hypot(dx, dz) || 1,
        hop = Math.max(0, Math.sin(time * 5 + f.phase)),
        fast = (away < 6.5 ? 2.7 : 1.5) * hop * (1 + g.score * 0.04)
      f.turn = turnTo(f.turn ?? 0, Math.atan2(dx, dz), 4, dt)
      f.x += Math.sin(f.turn) * fast * dt
      f.z += Math.cos(f.turn) * fast * dt
      f.hop = hop
      slide(f, 0.42, walls)
      for (const other of foes)
        if (other !== f && other.out <= 0) slide(f, 0.42, [{ x: other.x, z: other.z, r: 0.42 }])
      if (!near(me, { x: f.x, y: high(f.x, f.z), z: f.z }, 0.85) || me.safe > 0) continue
      if (me.vy < -1 && me.y > high(f.x, f.z) + 0.22) {
        f.out = 5
        me.vy = 6.2
        sound.splash()
        fly.burst({ x: f.x, y: me.y, z: f.z }, { color: ['#a45bd0', '#d9a4ff'], count: 22, speed: 4 })
      } else hurt()
    }
  },
  // Plays well enough for the tests: to the next star, around the jellies, over them if it must.
  bot(dt) {
    const goal = stars
      .filter((t) => !t.gone)
      .sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0]
    if (!goal) return
    let [x, z] = [goal.x - me.x, goal.z - me.z]
    const l = Math.hypot(x, z) || 1
    ;[x, z] = [x / l, z / l]
    for (const f of [...foes.filter((o) => o.out <= 0), ...walls]) {
      const [dx, dz] = [me.x - f.x, me.z - f.z],
        away = Math.hypot(dx, dz) - (f.r ?? 0),
        reach = f.r ? 0.9 : 2.6
      if (away > reach) continue
      const power = ((reach - away) / reach) * (f.r ? 1.2 : 2.2)
      x += (dx / (away + 0.3) + dz * 0.4) * power
      z += (dz / (away + 0.3) - dx * 0.4) * power
      if (!f.r && away < 1.5) keys.press('jump')
    }
    const n = Math.hypot(x, z) || 1
    keys.steer(x / n, -z / n)
  },
})
g.show('score', 0)
Object.assign(me, { y: high(0, 0), turn: 0.4 })
for (const f of foes)
  Object.assign(f, {
    x: Math.cos(f.home) * 5,
    z: Math.sin(f.home) * 5,
    out: 0,
    hop: 0,
    turn: f.home + 2,
  })

// ---------------------------------------------------------------- the picture

s.run(
  (dt, time) => {
    wind(time)
    g.step(dt)
    fly.update(dt)
    shake.update(dt)
    const speed = Math.hypot(me.vx, me.vz)
    hero.position.set(me.x, me.y, me.z)
    hero.rotation.y = me.turn
    hero.visible = !(me.safe > 0 && g.state === 'playing' && Math.sin(time * 34) > 0.3)
    body.position.y = Math.abs(Math.sin(me.step)) * Math.min(speed, 5) * 0.02
    body.rotation.x = speed * 0.035
    body.scale.set(
      1 - me.vy * 0.012,
      1 + me.vy * 0.018 + Math.sin(time * 2.4) * 0.012,
      1 - me.vy * 0.012,
    )
    legs.forEach((l, i) => (l.position.z = Math.sin(me.step + i * Math.PI) * Math.min(speed, 5) * 0.05))
    stars.forEach((t, i) => {
      if (t.gone) t.gone += dt
      const k = t.gone ? Math.max(0, 1 - t.gone * 5) : 1
      spot.position.set(t.x, t.y + 0.75 + Math.sin(time * 2 + i) * 0.09 + (1 - k), t.z)
      spot.rotation.y = time * 1.6 + i
      spot.scale.setScalar(Math.max(0.0001, k * 1.15))
      spot.updateMatrix()
      starMesh.setMatrixAt(i, spot.matrix)
    })
    starMesh.instanceMatrix.needsUpdate = true
    for (const f of foes) {
      f.o.visible = f.out <= 0
      const h = f.hop ?? 0
      f.o.position.set(f.x, high(f.x, f.z) + h * 0.32, f.z)
      f.o.rotation.y = f.turn ?? 0
      f.o.scale.set(1.12 - h * 0.2, 0.84 + h * 0.3, 1.12 - h * 0.2)
    }
    // Before the first round the camera walks around the island, then it stays behind the figure.
    const tall = camera.aspect < 1 ? 1.45 : 1
    if (g.state === 'ready') {
      const a = 0.5 + (s.calm ? 0 : time * 0.07)
      eye.set(Math.sin(a) * 31 * tall, 13 * tall, Math.cos(a) * 31 * tall)
      look.set(0, camera.aspect < 1 ? -2 : 1.6, 0)
    } else {
      const goal = [me.x * 0.86, me.y * 0.3 + 6.9 * tall, me.z * 0.86 + 7.8 * tall]
      eye.set(
        follow(eye.x, goal[0], 5, dt),
        follow(eye.y, goal[1], 5, dt),
        follow(eye.z, goal[2], 5, dt),
      )
      look.set(
        follow(look.x, me.x * 0.9, 6, dt),
        follow(look.y, me.y + 0.4, 4, dt),
        follow(look.z, me.z * 0.9 - 0.8, 6, dt),
      )
    }
    camera.position.set(eye.x + shake.x, eye.y + shake.y, eye.z)
    camera.lookAt(look)
  },
  { area: new THREE.Box3(new THREE.Vector3(-R, -2, -R), new THREE.Vector3(R, 4, R)) },
)
