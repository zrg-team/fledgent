/*
 * A real place from OpenStreetMap as a round model: buildings with their roofs, water, parks,
 * streets, trees and traffic, by day, in the evening and at night. The data comes from place.json,
 * made by `scene.mjs map`. One unit is one metre, x goes east and z goes south.
 */
import * as THREE from 'three'
import { rigs } from './light.js'
import { paint, random, water } from './paint.js'
import { mergeGeometries, mesh, shape } from './shape.js'
import { copies, forest, wind } from './nature.js'

const pairs = (p) => {
  const out = []
  for (let i = 0; i < p.length; i += 2) out.push([p[i], p[i + 1]])
  if (out.length > 1 && Math.hypot(out[0][0] - out.at(-1)[0], out[0][1] - out.at(-1)[1]) < 0.05)
    out.pop()
  return out
}
const areaOf = (p) =>
  p.reduce((n, a, i) => n + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0) / 2
const middleOf = (p) => [0, 1].map((k) => p.reduce((n, q) => n + q[k], 0) / p.length)
const inside = (p, x, y) => {
  let yes = false
  for (let i = 0, k = p.length - 1; i < p.length; k = i++)
    if (
      p[i][1] > y !== p[k][1] > y &&
      x < ((p[k][0] - p[i][0]) * (y - p[i][1])) / (p[k][1] - p[i][1]) + p[i][0]
    )
      yes = !yes
  return yes
}
/** Keeps the part of a polygon where a * x + b * y >= c. */
const half = (p, a, b, c) =>
  p.flatMap((q, i) => {
    const n = p[(i + 1) % p.length],
      [m, k] = [a * q[0] + b * q[1] - c, a * n[0] + b * n[1] - c],
      out = m >= 0 ? [q] : []
    if (m >= 0 !== k >= 0)
      out.push([q[0] + ((n[0] - q[0]) * m) / (m - k), q[1] + ((n[1] - q[1]) * m) / (m - k)])
    return out
  })
const number = (text) => {
  if (text === undefined) return undefined
  const feet = String(text).match(/^(\d+)'\s*(\d+)?/)
  if (feet) return feet[1] * 0.3048 + (feet[2] ?? 0) * 0.0254
  const n = parseFloat(String(text).replace(',', '.'))
  return Number.isFinite(n) ? n * (/ft|feet/.test(text) ? 0.3048 : 1) : undefined
}
const widths = {
  motorway: 14,
  trunk: 13,
  primary: 12,
  secondary: 10.5,
  tertiary: 9,
  unclassified: 7,
  residential: 7,
  living_street: 6,
  pedestrian: 6,
  service: 4,
  track: 3,
  footway: 2.4,
  path: 1.8,
  cycleway: 2.2,
  steps: 2.4,
  corridor: 0,
}
const isRoad = (t) => widths[t.highway] >= 6 && t.highway !== 'pedestrian'
/** Walls of a building by what they are made of. */
const materials = {
  brick: '#a8664b',
  glass: '#7f9fb0',
  concrete: '#b8b4ac',
  stone: '#cfc4ae',
  limestone: '#e3d6ba',
  sandstone: '#d8bd92',
  marble: '#ece8e0',
  metal: '#a5acb2',
  steel: '#a5acb2',
  wood: '#a47e58',
  plaster: '#ebe0cc',
  bronze: '#8a6f4d',
  copper: '#6fa08d',
}
const roofs = {
  roof_tiles: '#b9603f',
  tile: '#b9603f',
  slate: '#59606b',
  copper: '#7db09b',
  metal: '#8d959b',
  zinc: '#9aa3ab',
  concrete: '#b5b0a6',
  glass: '#8fb0bd',
  tar_paper: '#6e6a66',
  gravel: '#aaa59b',
  grass: '#83a35c',
  stone: '#b7ad9b',
  gold: '#d9b24c',
}

export const looks = {
  day: {
    ...rigs.day,
    back: ['#f1f7fa', '#a9c9dd'],
    sky: ['#8dbde2', '#dcecf6', '#c3dcec'],
    clouds: 0.3,
    exposure: 1.2,
    contrast: 0.55,
    color: 1.3,
    fill: ['#f1f4fa', '#cdbda4', 0.5],
    sun: { color: '#fff0d6', power: 4.6, from: [-5, 5.2, 3.6], soft: 0.03 },
  },
  evening: {
    ...rigs.golden,
    back: ['#ffdfc0', '#bd8288'],
    color: 1.12,
    sky: ['#5a74ad', '#ffcfa6', '#e2a994'],
    exposure: 1.2,
    fill: ['#b9c0e0', '#c79a86', 0.6],
    sun: { color: '#ffae62', power: 6.2, from: [-6, 2.3, 2.2], soft: 0.03 },
  },
  night: {
    ...rigs.night,
    back: ['#25356b', '#070b1d'],
    exposure: 1.5,
    bloom: 1.15,
    bloomFrom: 0.75,
    vignette: 0.25,
    color: 1.15,
    envPower: 0.75,
    fill: ['#5a70ad', '#1b1a2c', 0.6],
    sun: { color: '#9db4ff', power: 0.7, from: [4, 6, -3], soft: 0.05 },
  },
}

/** Walls with windows, eight by eight, so that a pattern does not repeat at once. */
function facade(kind) {
  const S = 1024,
    c = S / 8,
    sheet = () =>
      Object.assign(document.createElement('canvas'), { width: S, height: S }).getContext('2d')
  const [color, rough, light] = [sheet(), sheet(), sheet()],
    r = random(kind.length)
  color.fillStyle = kind === 'glass' ? '#e9f1f4' : '#ffffff'
  rough.fillStyle = kind === 'glass' ? '#00305a' : '#00e600'
  light.fillStyle = '#000'
  for (const x of [color, rough, light]) x.fillRect(0, 0, S, S)
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const [w, h] = kind === 'home' ? [0.42, 0.56] : kind === 'office' ? [0.82, 0.54] : [0.94, 0.88],
        [left, top] = [(x + (1 - w) / 2) * c, (y + (1 - h) * (kind === 'home' ? 0.45 : 0.4)) * c],
        tone = r()
      if (kind === 'home') {
        color.fillStyle = '#f4efe6'
        color.fillRect(left - 7, top - 7, w * c + 14, h * c + 16)
        color.fillStyle = '#00000022'
        color.fillRect(left - 9, top + h * c + 7, w * c + 18, 4)
      }
      const glass = color.createLinearGradient(0, top, 0, top + h * c)
      const base =
        kind === 'glass'
          ? [126 + tone * 10, 152 + tone * 10, 166 + tone * 9]
          : [58 + tone * 34, 70 + tone * 34, 82 + tone * 32]
      glass.addColorStop(0, `rgb(${base.map((v) => v * 1.25)})`)
      glass.addColorStop(1, `rgb(${base.map((v) => v * 0.82)})`)
      color.fillStyle = glass
      color.fillRect(left, top, w * c, h * c)
      if (kind === 'home') {
        color.fillStyle = '#f4efe6'
        color.fillRect(left + (w * c) / 2 - 2, top, 4, h * c)
        color.fillRect(left, top + h * c * 0.36, w * c, 3)
      }
      rough.fillStyle = kind === 'glass' ? '#001f70' : '#002e30'
      rough.fillRect(left, top, w * c, h * c)
      const on = r() < (kind === 'home' ? 0.5 : kind === 'office' ? 0.5 : 0.4)
      if (!on) continue
      const warm = r(),
        // Few are bright. In the evening only those can be seen.
        power = 0.12 + r() ** 2 * 0.95
      light.fillStyle = `rgb(${[255, 176 + warm * 52, 92 + warm * 100].map((v) => v * power)})`
      light.fillRect(left, top, w * c, h * c)
      // Furniture and curtains in front of the light.
      const from = 0.5 + r() * 0.4
      light.fillStyle = '#0006'
      light.fillRect(left, top + h * c * from, w * c * (0.3 + r() * 0.7), h * c * (1 - from))
    }
  const texture = (ctx, colors) => {
    const t = new THREE.CanvasTexture(ctx.canvas)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 8
    if (colors) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: texture(color, true),
    roughnessMap: texture(rough),
    metalnessMap: texture(rough),
    metalness: 1,
    roughness: 1,
    emissive: '#ffffff',
    emissiveMap: texture(light, true),
    emissiveIntensity: 0,
  })
  m.name = 'walls-' + kind
  return m
}

/** Collects triangles with colour and texture place. */
class Solid {
  p = []
  n = []
  uv = []
  c = []
  tri(a, b, d, color, ua = [0, 0], ub = ua, ud = ua) {
    const [ux, uy, uz, vx, vy, vz] = [
      b[0] - a[0],
      b[1] - a[1],
      b[2] - a[2],
      d[0] - a[0],
      d[1] - a[1],
      d[2] - a[2],
    ]
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx],
      l = Math.hypot(...n) || 1
    this.p.push(...a, ...b, ...d)
    for (let i = 0; i < 3; i++)
      (this.n.push(n[0] / l, n[1] / l, n[2] / l), this.c.push(color.r, color.g, color.b))
    this.uv.push(...ua, ...ub, ...ud)
  }
  mesh(material, name) {
    const g = new THREE.BufferGeometry()
    for (const [k, list, size] of [
      ['position', this.p, 3],
      ['normal', this.n, 3],
      ['uv', this.uv, 2],
      ['color', this.c, 3],
    ])
      g.setAttribute(k, new THREE.Float32BufferAttribute(list, size))
    const m = new THREE.Mesh(g, material)
    m.name = name
    m.castShadow = m.receiveShadow = true
    return m
  }
}
const fill = (outline, holes = []) => {
  const [p, h] = [outline, ...[holes]].map((x, i) =>
    i ? x.map((q) => q.map((v) => new THREE.Vector2(...v))) : x.map((v) => new THREE.Vector2(...v)),
  )
  const all = [...outline, ...holes.flat()]
  return THREE.ShapeUtils.triangulateShape(p, h).map((t) => t.map((i) => all[i]))
}

/**
 * Builds the place and adds it to the stage.
 * @param options.palette   colours of walls without one of their own, for example ['#f2c14e', '#e8a33d']
 * @param options.roof      colour of roofs without one of their own
 * @param options.pitched   true: small houses without a known roof get a gable, as in old towns
 * @param options.landmarks how many names to show, or a list of names
 * @param options.cars      how many cars drive around, 0 for none
 * @param options.colors    { ground, street, path, park, water, base }
 */
export function place(stage, data, options = {}) {
  const { scene, camera } = stage
  const R = data.radius,
    r = random(7),
    color = {
      ground: '#d9d2c5',
      street: '#8b8a8a',
      path: '#ece6da',
      park: '#8fae68',
      water: '#3f8a99',
      base: '#3a3f45',
      ...options.colors,
    }
  const near = (p, by = 1) => Math.hypot(...p) < R * by
  const things = data.things.map((o) => ({ ...o, p: pairs(o.p), holes: o.holes?.map(pairs) }))

  // ------------------------------------------------------------ what is flat: one drawing

  const size = stage.phone ? 2048 : 4096,
    k = size / (R * 2),
    sheet = (s, more) =>
      Object.assign(document.createElement('canvas'), { width: s, height: s }).getContext('2d', more)
  const flat = sheet(size)
  flat.setTransform(k, 0, 0, k, size / 2, size / 2)
  flat.lineJoin = flat.lineCap = 'round'
  const trace = (ctx, list, close) => {
    for (const p of list) {
      p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      if (close) ctx.closePath()
    }
  }
  const area = (ctx, o, style) => {
    ctx.beginPath()
    trace(ctx, [o.p, ...(o.holes ?? [])], true)
    ctx.fillStyle = style
    ctx.fill('evenodd')
  }
  const line = (ctx, o, style, width) => {
    ctx.beginPath()
    trace(ctx, [o.p])
    ctx.strokeStyle = style
    ctx.lineWidth = width
    ctx.stroke()
  }
  flat.fillStyle = color.ground
  flat.fillRect(-R, -R, R * 2, R * 2)
  const isGreen = (t) =>
    /^(park|garden|pitch|playground)$/.test(t.leisure) ||
    /^(grass|forest|recreation_ground|cemetery|village_green|meadow|farmland|orchard)$/.test(
      t.landuse,
    ) ||
    /^(wood|scrub|grassland)$/.test(t.natural)
  const isWater = (t) =>
    (t.natural === 'water' || /^(riverbank|dock)$/.test(t.waterway) || t.leisure === 'marina') &&
    !(t.location === 'underground')
  const isArea = (o) => o.p.length > 2 && !o.dot
  const greens = things
    .filter((o) => isGreen(o.t) && isArea(o))
    .sort((a, b) => Math.abs(areaOf(b.p)) - Math.abs(areaOf(a.p)))
  const tone = (hex, by) => '#' + new THREE.Color(hex).offsetHSL(0, 0, by).getHexString()
  for (const o of things) if (o.t.place === 'square' && isArea(o)) area(flat, o, color.path)
  for (const o of greens)
    area(
      flat,
      o,
      o.t.leisure === 'pitch'
        ? '#7fa38a'
        : o.t.natural === 'wood' || o.t.landuse === 'forest'
          ? tone(color.park, -0.06)
          : color.park,
    )
  for (const o of things) if (/^(beach|sand)$/.test(o.t.natural) && isArea(o)) area(flat, o, '#e8d5a8')
  // Fine grain, so that the ground is not a plain colour.
  for (let i = 0; i < R * 60; i++) {
    flat.fillStyle = r() > 0.5 ? '#ffffff12' : '#00000010'
    const [x, y, s] = [(r() * 2 - 1) * R, (r() * 2 - 1) * R, 0.4 + r() * 1.6]
    flat.fillRect(x, y, s, s)
  }
  const ways = things.filter(
    (o) =>
      o.t.highway &&
      !o.dot &&
      o.t.tunnel !== 'yes' &&
      !(number(o.t.layer) < 0) &&
      o.t.location !== 'underground' &&
      widths[o.t.highway],
  )
  for (const o of ways)
    o.w = o.t.width
      ? Math.min(30, number(o.t.width))
      : o.t.lanes && isRoad(o.t)
        ? Math.max(widths[o.t.highway] * 0.7, number(o.t.lanes) * 3.1)
        : widths[o.t.highway]
  const onGround = ways.filter((o) => !o.t.bridge || o.t.bridge === 'no'),
    order = (o) => o.w
  onGround.sort((a, b) => order(a) - order(b))
  for (const o of onGround) if (o.t.area === 'yes' && isArea(o)) area(flat, o, color.path)
  for (const o of onGround)
    if (!isRoad(o.t) && o.t.area !== 'yes')
      line(flat, o, o.t.highway === 'service' ? tone(color.street, 0.1) : color.path, o.w)
  for (const o of onGround) if (isRoad(o.t)) line(flat, o, tone(color.ground, 0.07), o.w + 4.4)
  for (const o of onGround) if (isRoad(o.t)) line(flat, o, color.street, o.w)
  flat.setLineDash([3, 4])
  for (const o of onGround) if (isRoad(o.t) && o.w > 8.5) line(flat, o, '#ffffffb0', 0.28)
  flat.setLineDash([])
  for (const o of things)
    if (/^(rail|tram|light_rail)$/.test(o.t.railway) && o.t.tunnel !== 'yes' && !(number(o.t.layer) < 0))
      for (const w of [1.9, 1.3]) line(flat, o, w > 1.5 ? '#5d5852' : color.street, w)

  // ------------------------------------------------------------ water: cut out and lower

  const waters = things.filter((o) => isWater(o.t) && isArea(o)).map((o) => [o.p, ...(o.holes ?? [])])
  for (const o of things) {
    const w = { river: 18, canal: 8, stream: 2.5 }[o.t.waterway]
    // A line in the middle of a river counts only where nobody has drawn its banks.
    if (
      !w ||
      o.t.tunnel ||
      o.p.filter((q) => waters.some((list) => inside(list[0], ...q))).length > o.p.length * 0.3
    )
      continue
    waters.push([band(o.p, number(o.t.width) ?? w)])
  }
  const sea = seaOf(
    things.filter((o) => o.t.natural === 'coastline').map((o) => o.p),
    R,
  )
  flat.globalCompositeOperation = 'destination-out'
  for (const list of waters) area(flat, { p: list[0], holes: list.slice(1) }, '#000')
  for (const p of sea.water) area(flat, { p }, '#000')
  flat.globalCompositeOperation = 'source-over'
  for (const p of sea.islands) area(flat, { p }, color.ground)
  const wet = waters.length + sea.water.length > 0
  const deep = -Math.min(2.4, R * 0.008 + 0.4)
  const small = sheet(1024, { willReadFrequently: true })
  small.drawImage(flat.canvas, 0, 0, 1024, 1024)
  const alpha = small.getImageData(0, 0, 1024, 1024).data
  /** True where one stands on the ground and not in the water. */
  const dry = (x, z) => {
    const [i, j] = [x, z].map((v) => Math.round(((v + R) / R) * 512))
    return i >= 0 && j >= 0 && i < 1024 && j < 1024 && alpha[(j * 1024 + i) * 4 + 3] > 127
  }
  const map = new THREE.CanvasTexture(flat.canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 16
  const top = new THREE.CircleGeometry(R, 160).rotateX(-Math.PI / 2)
  const earth = new THREE.MeshStandardMaterial({
    map,
    roughness: 0.95,
    alphaTest: 0.5,
    emissive: '#ffdcae',
    emissiveIntensity: 0,
    side: THREE.DoubleSide,
  })
  earth.name = 'ground'
  const ground = new THREE.Mesh(top, earth)
  ground.name = 'ground'
  ground.receiveShadow = true
  // At night the streets shine a little, as if there were lamps along them.
  const shine = sheet(1024)
  shine.fillStyle = '#000'
  shine.fillRect(0, 0, 1024, 1024)
  shine.setTransform(512 / R, 0, 0, 512 / R, 512, 512)
  shine.lineCap = shine.lineJoin = 'round'
  const lit = (o) => isRoad(o.t) || /^(pedestrian|footway|steps)$/.test(o.t.highway)
  for (const o of onGround) if (lit(o)) line(shine, o, isRoad(o.t) ? '#a87a50' : '#80654a', o.w * 1.5)
  const soft = sheet(1024)
  soft.filter = 'blur(5px)'
  soft.drawImage(shine.canvas, 0, 0)
  earth.emissiveMap = new THREE.CanvasTexture(soft.canvas)
  earth.emissiveMap.colorSpace = THREE.SRGBColorSpace

  const model = new THREE.Group()
  model.add(ground)
  let sheen
  if (wet) {
    sheen = water({ color: color.water, deep: tone(color.water, -0.16), size: 46, wave: 0.55 })
    const lake = mesh(new THREE.CircleGeometry(R - 0.2, 128).rotateX(-Math.PI / 2), sheen, {
      at: [0, deep, 0],
      name: 'water',
    })
    lake.castShadow = false
    const banks = new Solid(),
      stone = new THREE.Color(tone(color.ground, -0.13))
    const bank = (p) =>
      p.forEach((a, i) => {
        const b = p[(i + 1) % p.length]
        if (!near(a, 0.999) || !near(b, 0.999)) return
        banks.tri([a[0], deep, a[1]], [b[0], deep, b[1]], [b[0], 0, b[1]], stone)
        banks.tri([a[0], deep, a[1]], [b[0], 0, b[1]], [a[0], 0, a[1]], stone)
      })
    waters.flat().forEach(bank)
    ;[...sea.water, ...sea.islands].forEach(bank)
    model.add(
      lake,
      banks.mesh(
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }),
        'banks',
      ),
    )
  }
  // The plate below, and its rim wherever there is land at the edge.
  const plate = mesh(
    shape.cylinder(R + 0.6, R * 0.05, { soft: R * 0.006, round: 160 }),
    paint.plain({ color: color.base, gloss: 0.45 }),
    { at: [0, deep - R * 0.05 - 0.05, 0], name: 'plate' },
  )
  const rim = new Solid(),
    dark = new THREE.Color(tone(color.ground, -0.2)),
    steps = 720
  for (let i = 0; i < steps; i++) {
    const [a, b] = [i, i + 1].map((n) => [
      Math.cos((n / steps) * Math.PI * 2) * R,
      Math.sin((n / steps) * Math.PI * 2) * R,
    ])
    if (!dry(a[0] * 0.995, a[1] * 0.995)) continue
    rim.tri([a[0], deep, a[1]], [b[0], 0, b[1]], [b[0], deep, b[1]], dark)
    rim.tri([a[0], deep, a[1]], [a[0], 0, a[1]], [b[0], 0, b[1]], dark)
  }
  model.add(
    plate,
    rim.mesh(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
      'rim',
    ),
  )

  // ------------------------------------------------------------ buildings

  const isHouse = (t) =>
    (t.building && t.building !== 'no') || (t['building:part'] && t['building:part'] !== 'no')
  let houses = things.filter(
    (o) =>
      isHouse(o.t) &&
      isArea(o) &&
      o.t.location !== 'underground' &&
      !(number(o.t.layer) < 0 && !o.t.height),
  )
  for (const o of houses)
    Object.assign(o, {
      area: Math.abs(areaOf(o.p)),
      mid: middleOf(o.p),
      part: !o.t.building,
      whole: o.p.every((q) => near(q, 0.995)),
    })
  // What stands across the edge is left out, together with everything that belongs to it.
  const cut = houses.filter((o) => !o.whole && near(o.mid, 1.2))
  houses = houses.filter((o) => o.whole && !cut.some((q) => q.area > o.area && inside(q.p, ...o.mid)))
  // Where somebody has drawn a building in parts, its simple outline is not needed.
  const parts = houses.filter((o) => o.part)
  houses = houses.filter((o) => {
    if (o.part) return true
    const mine = parts.filter((q) => q.area < o.area * 1.05 && inside(o.p, ...q.mid))
    return (
      mine.reduce(
        (n, q) => n + (number(q.t.min_height) > 3 || number(q.t['building:min_level']) > 0 ? 0 : q.area),
        0,
      ) <
      o.area * 0.55
    )
  })
  const floorsHigh = (t) =>
    (number(t['building:levels']) ?? NaN) * (/office|commercial|hotel/.test(t.building) ? 3.6 : 3.2)
  const known = houses
    .map((o) => ({
      mid: o.mid,
      h: number(o.t.height) ?? number(o.t['building:height']) ?? floorsHigh(o.t),
      part: o.part,
    }))
    .filter((o) => o.h > 2 && !o.part)
  let guessed = 0,
    highest = { h: 0 }
  const chance = (o) => {
    const s = Math.sin(o.mid[0] * 12.9898 + o.mid[1] * 78.233) * 43758.5453
    return s - Math.floor(s)
  }
  const walls = { home: new Solid(), office: new Solid(), glass: new Solid() },
    cover = new Solid(),
    extras = new Solid(),
    palette = options.palette ?? [
      '#efe4cf',
      '#e6d5b8',
      '#ddd3c6',
      '#d9c1a0',
      '#cdbfae',
      '#e9ddd0',
      '#c9a98a',
      '#d5cfc6',
    ]
  const shade = new THREE.Color()
  for (const o of houses) {
    const { t } = o,
      luck = chance(o)
    let h = number(t.height) ?? number(t['building:height'])
    if (!(h > 0)) h = floorsHigh(t) + (number(t['roof:levels']) ?? 0) * 2.6
    if (!(h > 0)) {
      guessed++
      // Neighbours are the best hint. Without them the size of the outline has to do.
      const around = known
        .filter((q) => Math.hypot(q.mid[0] - o.mid[0], q.mid[1] - o.mid[1]) < 70)
        .map((q) => q.h)
        .sort((a, b) => a - b)
      const usual =
        around.length > 2
          ? around[around.length >> 1]
          : ({
              house: 6.5,
              detached: 6.5,
              hut: 3,
              shed: 3,
              garage: 3,
              garages: 3,
              kiosk: 3,
              roof: 4,
              church: 16,
              cathedral: 28,
              apartments: 15,
              hotel: 18,
              office: 20,
            }[t.building] ??
            options.usual ??
            (o.area < 50 ? 4 : o.area < 260 ? 7 : o.area < 1200 ? 10 : 13))
      h = (o.area < 40 ? Math.min(usual, 4) : usual) * (0.85 + luck * 0.3)
    }
    const low = number(t.min_height) ?? (number(t['building:min_level']) ?? 0) * 3.2
    if (h <= low) continue
    o.h = h
    if (h > highest.h) highest = o
    const p = areaOf(o.p) > 0 ? o.p : o.p.toReversed(),
      holes = (o.holes ?? [])
        .filter((q) => q.length > 2 && inside(p, ...q[0]))
        .map((q) => (areaOf(q) > 0 ? q.toReversed() : q))
    const material = t['building:material']
    const safe = (c, other) => {
      if (!c) return other
      const named = /^#|^[a-z ]+$/i.test(c) ? c.replaceAll(' ', '').toLowerCase() : null
      return named && (/^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(named) || named in THREE.Color.NAMES)
        ? named
        : other
    }
    const wall = new THREE.Color(
      safe(t['building:colour'], materials[material] ?? palette[(luck * palette.length) | 0]),
    )
    // Map colours are often pure. In a model they look better a little closer to paper.
    wall.lerp(shade.set('#efe8dc'), 0.16).offsetHSL(0, 0, (luck - 0.5) * 0.035)
    const kind =
      material === 'glass' || (h > 110 && luck > 0.6 && !material)
        ? 'glass'
        : h > 42 || t.building === 'office'
          ? 'office'
          : 'home'
    const plain =
      t.building === 'roof' ||
      t['building:part'] === 'roof' ||
      /^(column|steps|plinth)$/.test(t['building:part']) ||
      o.area < 14 ||
      h - low < 2.4
    // Roof: what somebody wrote down, or a gable for small houses in an old town.
    let form =
      t['roof:shape'] ??
      (options.pitched && !o.part && o.area < 420 && p.length < 9 && !holes.length ? 'gabled' : 'flat')
    form =
      {
        side_hipped: 'hipped',
        'half-hipped': 'hipped',
        half_hipped: 'hipped',
        gambrel: 'gabled',
        saltbox: 'gabled',
        cone: 'pyramidal',
        round: 'gabled',
        many: 'flat',
        lean_to: 'skillion',
      }[form] ?? form
    if (holes.length && /gabled|hipped|skillion/.test(form)) form = 'flat'
    // The box around the outline, turned like its longest side.
    let long = 0,
      ax = 1,
      ay = 0
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length],
        l = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (l > long) ((long = l), (ax = (b[0] - a[0]) / l), (ay = (b[1] - a[1]) / l))
    })
    const span = (x, y) => {
      const all = p.map((q) => q[0] * x + q[1] * y)
      return [Math.min(...all), Math.max(...all)]
    }
    let [s0, s1] = span(ax, ay),
      [d0, d1] = span(-ay, ax)
    if (d1 - d0 > s1 - s0)
      (([ax, ay] = [-ay, ax]), ([s0, s1] = span(ax, ay)), ([d0, d1] = span(-ay, ax)))
    if (t['roof:orientation'] === 'across' && form === 'gabled')
      (([ax, ay] = [-ay, ax]), ([s0, s1] = span(ax, ay)), ([d0, d1] = span(-ay, ax)))
    const wide = (d1 - d0) / 2,
      ridge = (d0 + d1) / 2
    let rise =
      form === 'flat'
        ? 0
        : (number(t['roof:height']) ??
          (number(t['roof:levels'])
            ? number(t['roof:levels']) * 2.8
            : ({
                gabled: wide * 0.62,
                hipped: wide * 0.6,
                pyramidal: wide * 0.9,
                skillion: wide * 0.5,
                dome: wide,
                onion: wide * 1.6,
                mansard: 3.4,
              }[form] ?? 0)))
    rise = Math.min(rise, h - low)
    const eave = h - rise
    const cap = new THREE.Color(
      safe(
        t['roof:colour'],
        roofs[t['roof:material']] ??
          (rise && form !== 'mansard'
            ? (options.roof ?? '#b26a4a')
            : form === 'mansard'
              ? '#6a727c'
              : (options.flat ?? tone('#' + wall.getHexString(), -0.05))),
      ),
    )
    cap.lerp(shade.set('#efe8dc'), 0.1).offsetHSL(0, 0, (luck - 0.5) * 0.05)
    const side = (q) => -ay * q[0] + ax * q[1]
    // Height of the roof over any point of the outline.
    let over = () => eave
    if (form === 'gabled') over = (q) => h - (Math.abs(side(q) - ridge) / wide) * rise
    if (form === 'skillion') {
      const angle = number(t['roof:direction'])
      // The direction of a roof is where its water runs.
      const [dx, dy] =
        angle === undefined
          ? [-ay, ax]
          : [Math.sin((angle * Math.PI) / 180), -Math.cos((angle * Math.PI) / 180)]
      const all = p.map((q) => q[0] * dx + q[1] * dy),
        [m, n] = [Math.min(...all), Math.max(...all)]
      over = (q) => eave + ((n - (q[0] * dx + q[1] * dy)) / (n - m || 1)) * rise
    }
    // Walls. Windows are never cut: every side gets whole ones.
    const floors = Math.max(1, Math.round((eave - low) / (kind === 'home' ? 3.2 : 3.7))),
      into = walls[kind],
      shift = [Math.floor(luck * 8) / 8, Math.floor(luck * 64) / 8]
    for (const ring of [p, ...holes]) {
      let q = ring
      if (form === 'gabled')
        q = ring.flatMap((a, i) => {
          const b = ring[(i + 1) % ring.length],
            [m, n] = [side(a) - ridge, side(b) - ridge]
          return m * n < -0.01
            ? [a, [a[0] + ((b[0] - a[0]) * m) / (m - n), a[1] + ((b[1] - a[1]) * m) / (m - n)]]
            : [a]
        })
      q.forEach((a, i) => {
        const b = q[(i + 1) % q.length],
          l = Math.hypot(b[0] - a[0], b[1] - a[1])
        if (l < 0.05) return
        const n = plain ? 0 : Math.round(l / (kind === 'home' ? 2.9 : 3.3))
        const [u0, u1, v0, v1] = n
          ? [shift[0], shift[0] + n / 8, shift[1], shift[1] + floors / 8]
          : [0.002, 0.002, 0.002, 0.002]
        const [A, B, C, D] = [
          [a[0], low, a[1]],
          [b[0], low, b[1]],
          [b[0], over(b), b[1]],
          [a[0], over(a), a[1]],
        ]
        const [vc, vd] = n
          ? [C, D].map((x) => v0 + ((x[1] - low) / (eave - low || 1)) * (v1 - v0))
          : [v1, v1]
        into.tri(A, C, B, wall, [u0, v0], [u1, vc], [u1, v0])
        into.tri(A, D, C, wall, [u0, v0], [u0, vd], [u1, vc])
      })
    }
    // Roofs.
    const lid = (list, high, c = cap, inner = []) => {
      for (const [a, b, d] of fill(list, inner)) {
        const [A, B, D] = [a, b, d].map((q) => [q[0], typeof high === 'function' ? high(q) : high, q[1]])
        const up = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) < 0
        up ? cover.tri(A, B, D, c) : cover.tri(A, D, B, c)
      }
    }
    if (form === 'gabled')
      for (const s of [1, -1]) {
        const piece = half(p, -ay * s, ax * s, ridge * s)
        if (piece.length > 2) lid(piece, over)
      }
    else if (form === 'skillion') lid(p, over)
    else if (form === 'hipped' && s1 - s0 > 1) {
      const slope = rise / wide,
        run = (q) => ax * q[0] + ay * q[1]
      const high = (q) =>
        eave + Math.max(0, Math.min(wide - Math.abs(side(q) - ridge), run(q) - s0, s1 - run(q))) * slope
      // Two long sides and two short ones meet in lines of 45 degrees.
      const [nx, ny] = [-ay, ax]
      for (const s of [1, -1]) {
        let a = half(p, nx * s, ny * s, ridge * s)
        a = half(a, ax + nx * s, ay + ny * s, s0 + s * ridge + wide)
        a = half(a, -ax + nx * s, -ay + ny * s, -s1 + s * ridge + wide)
        if (a.length > 2) lid(a, high)
        let e = half(p, -s * ax, -s * ay, s > 0 ? -(s0 + wide) : s1 - wide)
        e = half(e, -s * ax + nx, -s * ay + ny, s > 0 ? -s0 - wide + ridge : s1 - wide + ridge)
        e = half(e, -s * ax - nx, -s * ay - ny, s > 0 ? -s0 - wide - ridge : s1 - wide - ridge)
        if (e.length > 2) lid(e, high)
      }
    } else if (/pyramidal|dome|onion|mansard/.test(form) && rise) {
      // Rings of the outline that get smaller towards the middle.
      const rows =
        {
          pyramidal: [
            [1, 0],
            [0, 1],
          ],
          mansard: [
            [1, 0],
            [1 - 1.3 / Math.max(2, wide), 0.78],
            [Math.max(0.1, 1 - 4 / Math.max(5, wide)), 1],
          ],
        }[form] ??
        Array.from({ length: 9 }, (_, i) => {
          const a = (i / 8) * (Math.PI / 2)
          return form === 'dome'
            ? [Math.cos(a), Math.sin(a)]
            : [i === 8 ? 0 : (1 + 0.28 * Math.sin(i * 0.78)) * (1 - (i / 8) ** 1.7), i / 8]
        })
      const at = (q, s, y) => [
        o.mid[0] + (q[0] - o.mid[0]) * s,
        eave + y * rise,
        o.mid[1] + (q[1] - o.mid[1]) * s,
      ]
      for (let i = 0; i + 1 < rows.length; i++)
        p.forEach((a, n) => {
          const b = p[(n + 1) % p.length],
            [s, y] = rows[i],
            [S, Y] = rows[i + 1]
          cover.tri(at(a, s, y), at(b, S, Y), at(b, s, y), cap)
          if (S > 0.01) cover.tri(at(a, s, y), at(a, S, Y), at(b, S, Y), cap)
        })
      const last = rows.at(-1)
      if (last[0] > 0.01)
        lid(
          p.map((q) => at(q, last[0], 1)).map((v) => [v[0], v[2]]),
          h,
        )
    } else {
      lid(p, h, cap, holes)
      // Machines and stairs on large flat roofs.
      const n = o.area > 140 && !plain ? Math.min(5, Math.round(o.area / 260) + 1) : 0
      for (let i = 0, tries = 0; i < n && tries < 20; tries++) {
        const [x, z] = [s0 + (s1 - s0) * (0.15 + r() * 0.7), d0 + (d1 - d0) * (0.15 + r() * 0.7)],
          [w, d, y] = [1.5 + r() * 4, 1.5 + r() * 3, 1 + r() * 2.2]
        const corner = (a, b) => [
          ax * (x + a * w) - ay * (z + b * d),
          ay * (x + a * w) + ax * (z + b * d),
        ]
        const c = [corner(-0.5, -0.5), corner(0.5, -0.5), corner(0.5, 0.5), corner(-0.5, 0.5)]
        if (!c.every((q) => inside(p, ...q)) || holes.some((hole) => c.some((q) => inside(hole, ...q))))
          continue
        i++
        const grey = new THREE.Color(cap).offsetHSL(0, -0.05, -0.05 + r() * 0.1)
        c.forEach((a, j) => {
          const b = c[(j + 1) % 4]
          extras.tri([a[0], h, a[1]], [b[0], h + y, b[1]], [b[0], h, b[1]], grey)
          extras.tri([a[0], h, a[1]], [a[0], h + y, a[1]], [b[0], h + y, b[1]], grey)
        })
        extras.tri([c[0][0], h + y, c[0][1]], [c[2][0], h + y, c[2][1]], [c[1][0], h + y, c[1][1]], grey)
        extras.tri([c[0][0], h + y, c[0][1]], [c[3][0], h + y, c[3][1]], [c[2][0], h + y, c[2][1]], grey)
      }
    }
  }
  const fronts = Object.fromEntries(Object.keys(walls).map((name) => [name, facade(name)]))
  for (const [name, solid] of Object.entries(walls))
    if (solid.p.length) model.add(solid.mesh(fronts[name], 'walls-' + name))
  const tiles = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    side: THREE.DoubleSide,
  })
  if (cover.p.length) model.add(cover.mesh(tiles, 'roofs'))
  if (extras.p.length) model.add(extras.mesh(tiles, 'roof-things'))

  // ------------------------------------------------------------ bridges

  const decks = []
  const deckLook = new THREE.MeshStandardMaterial({ color: tone(color.path, -0.06), roughness: 0.9 })
  for (const o of things) {
    if (o.t.man_made !== 'bridge' && o.t.man_made !== 'pier') continue
    const pier = o.t.man_made === 'pier',
      whole = isArea(o) && Math.abs(areaOf(o.p)) > 12 ? o.p : band(o.p, 2.5),
      p = whole.every((q) => near(q, 0.995)) ? whole : clipRound(whole, R * 0.995)
    if (p.length < 3) continue
    decks.push(...slab(p, pier ? deep + 0.9 : 0.16, pier ? 0.3 : 1))
  }
  const bridges = ways.filter((o) => o.t.bridge && o.t.bridge !== 'no')
  const lanes = []
  for (const o of bridges)
    for (const p of insideRound(o.p, R * 0.995)) {
      if (p.length < 2) continue
      decks.push(...slab(band(p, o.w + (isRoad(o.t) ? 4 : 0.8)), 0.2, 0.9))
      if (isRoad(o.t)) lanes.push(...slab(band(p, o.w), 0.26, 0.1))
    }
  if (decks.length) model.add(solidOf(decks, deckLook, 'bridges'))
  if (lanes.length)
    model.add(
      solidOf(
        lanes,
        new THREE.MeshStandardMaterial({ color: color.street, roughness: 0.95 }),
        'bridge-lanes',
      ),
    )

  // ------------------------------------------------------------ trees

  const spots = []
  const boxes = houses.map((o) => ({ p: o.p, m: o.mid, f: Math.sqrt(o.area) * 1.2 + 4 }))
  const clear = (x, z) =>
    near([x, z], 0.985) &&
    dry(x, z) &&
    !boxes.some((b) => Math.abs(b.m[0] - x) < b.f && Math.abs(b.m[1] - z) < b.f && inside(b.p, x, z))
  const plant = (x, z, s = 1) => clear(x, z) && spots.push({ x, z, scale: (2.1 + r() * 1.1) * s })
  for (const o of things) {
    if (o.t.natural === 'tree' && o.dot)
      plant(o.p[0][0], o.p[0][1], Math.min(1.6, (number(o.t.height) ?? 8) / 8))
    if (o.t.natural === 'tree_row') walk(o.p, 8, (x, z) => plant(x, z))
  }
  for (const o of greens) {
    if (o.t.leisure === 'pitch' || o.t.leisure === 'playground') continue
    const thick = o.t.natural === 'wood' || o.t.landuse === 'forest' ? 0.02 : 0.0045,
      n = Math.min(500, Math.abs(areaOf(o.p)) * thick),
      [x0, x1, y0, y1] = [0, 0, 1, 1].map((a, i) => Math[i % 2 ? 'max' : 'min'](...o.p.map((q) => q[a])))
    if (things.some((q) => q.dot && q.t.natural === 'tree' && inside(o.p, ...q.p[0]))) continue
    for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) {
      const [x, z] = [x0 + r() * (x1 - x0), y0 + r() * (y1 - y0)]
      if (inside(o.p, x, z) && !(o.holes ?? []).some((q) => inside(q, x, z))) (i++, plant(x, z, 0.9))
    }
  }
  const most = stage.phone ? 900 : 2200
  if (spots.length)
    model.add(forest(spots.slice(0, most), { color: options.tree ?? '#6d9450', fine: 0, sway: 0.03 }))

  // ------------------------------------------------------------ cars and lamps

  const routes = ways
    .filter((o) => isRoad(o.t))
    .flatMap((o) =>
      insideRound(o.p, R * 0.97).map((p) => ({
        p,
        w: o.w,
        high: o.t.bridge && o.t.bridge !== 'no' ? 0.3 : 0.05,
      })),
    )
    .map((o) => ({
      ...o,
      long: o.p.reduce(
        (n, q, i) => n + (i ? Math.hypot(q[0] - o.p[i - 1][0], q[1] - o.p[i - 1][1]) : 0),
        0,
      ),
    }))
    .filter((o) => o.long > 45)
  const total = routes.reduce((n, o) => n + o.long, 0),
    count = Math.min(options.cars ?? 70, Math.round(total / 45))
  const cars = []
  for (let i = 0; i < count; i++) {
    let at = r() * total
    const route = routes.find((o) => (at -= o.long) < 0) ?? routes[0]
    cars.push({
      route,
      at: r() * route.long,
      way: r() > 0.5 ? 1 : -1,
      speed: 6 + r() * 5,
      tone: ['#f2f0ec', '#2b2d31', '#8d949b', '#b8412f', '#30557c', '#d9d4ca', '#e0b23c'][(r() * 7) | 0],
    })
  }
  let traffic, beams
  const spot = new THREE.Object3D()
  if (cars.length) {
    const body = mergeGeometries([
      new THREE.BoxGeometry(1.9, 0.75, 4.3).translate(0, 0.72, 0),
      new THREE.BoxGeometry(1.65, 0.62, 2.2).translate(0, 1.36, -0.2),
    ])
    traffic = copies(
      body,
      new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 }),
      cars.map((c) => ({ x: 0, z: 0, color: c.tone })),
    )
    const lights = mergeGeometries(
      [-0.62, 0.62].flatMap((x) =>
        [2.17, -2.17].map((z) => {
          const g = new THREE.BoxGeometry(0.42, 0.26, 0.06).translate(x, 0.8, z)
          const c = z > 0 ? [1, 0.93, 0.75] : [1, 0.1, 0.05]
          g.setAttribute(
            'color',
            new THREE.BufferAttribute(new Float32Array(Array.from({ length: 24 }, () => c).flat()), 3),
          )
          return g
        }),
      ),
    )
    beams = new THREE.InstancedMesh(
      lights,
      new THREE.MeshBasicMaterial({ vertexColors: true }),
      cars.length,
    )
    beams.material.color.setScalar(5)
    traffic.frustumCulled = beams.frustumCulled = false
    traffic.name = 'cars'
    beams.visible = false
    beams.userData.helper = true
    model.add(traffic, beams)
  }
  const drive = (dt) => {
    cars.forEach((c, i) => {
      c.at += c.speed * c.way * dt
      const { route } = c
      if (c.at < 0 || c.at > route.long) c.at = c.way > 0 ? 0 : route.long
      let left = c.at,
        k = 1
      for (; k < route.p.length - 1; k++) {
        const l = Math.hypot(route.p[k][0] - route.p[k - 1][0], route.p[k][1] - route.p[k - 1][1])
        if (left <= l) break
        left -= l
      }
      const [a, b] = [route.p[k - 1], route.p[k]],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        [ux, uz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l],
        off = route.w > 6 ? (route.w / 4) * c.way : 0
      // Cars grow and shrink at the ends of their street, so that none pops up.
      const end = Math.min(1, Math.min(c.at, route.long - c.at) / 6)
      spot.position.set(a[0] + ux * left - uz * off, route.high, a[1] + uz * left + ux * off)
      spot.rotation.y = Math.atan2(ux * c.way, uz * c.way)
      spot.scale.setScalar(Math.max(0.001, end))
      spot.updateMatrix()
      traffic.setMatrixAt(i, spot.matrix)
      beams.setMatrixAt(i, spot.matrix)
    })
    if (cars.length) traffic.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true
  }
  drive(0)
  const posts = []
  for (const o of onGround)
    if (lit(o))
      walk(o.p, 26, (x, z, ux, uz, i) => {
        const s = i % 2 ? 1 : -1,
          [px, pz] = [x - uz * s * (o.w / 2 + 1), z + ux * s * (o.w / 2 + 1)]
        if (near([px, pz], 0.98) && dry(px, pz) && posts.length < 800)
          posts.push({ x: px, z: pz, y: isRoad(o.t) ? 5 : 3.6 })
      })
  const bulbs = copies(
    new THREE.IcosahedronGeometry(Math.max(0.6, R * 0.0026), 1),
    paint.glow({ color: '#ffc27a', power: 6 }),
    posts,
    { shadow: false },
  )
  bulbs.visible = false
  bulbs.userData.helper = true
  model.add(bulbs)

  stage.subject.add(model)

  // ------------------------------------------------------------ names of what one knows

  const wanted = Array.isArray(options.landmarks) ? options.landmarks : null
  const names = []
  for (const o of things) {
    const t = o.t
    if (
      !t.name ||
      t.highway ||
      t.railway === 'station' ||
      t.leisure === 'garden' ||
      (t.place && t.place !== 'square')
    )
      continue
    const mid = o.dot ? o.p[0] : middleOf(o.p)
    if (!near(mid, 0.93)) continue
    const weight =
      (t.wikidata ? 3 : 0) +
      (/attraction|museum/.test(t.tourism) ? 2.5 : 0) +
      (t.historic ? 1.6 : 0) +
      (/cathedral|church|temple|stadium/.test(t.building) ? 1 : 0) +
      Math.min(3, (o.h ?? 0) / 60) +
      (o.dot ? 0 : 0.6) -
      (/memorial|artwork|hotel/.test(t.historic + ' ' + t.tourism) ? 3 : 0)
    if (wanted ? !wanted.includes(t.name) : weight < 3) continue
    names.push({ name: t.name, x: mid[0], z: mid[1], weight })
  }
  names.sort(
    (a, b) => (wanted ? wanted.indexOf(a.name) - wanted.indexOf(b.name) : 0) || b.weight - a.weight,
  )
  const marks = []
  for (const n of names) {
    if (marks.length >= (wanted ? 20 : (options.landmarks ?? 5))) break
    if (marks.some((m) => m.name === n.name || (!wanted && Math.hypot(m.x - n.x, m.z - n.z) < R * 0.16)))
      continue
    // A name floats above the highest part that stands there.
    n.y =
      Math.max(
        4,
        ...houses.filter((o) => o.h && Math.hypot(o.mid[0] - n.x, o.mid[1] - n.z) < 22).map((o) => o.h),
      ) +
      R * 0.03
    marks.push(n)
  }
  const box = document.createElement('div')
  box.className = 'names'
  document.body.append(box)
  const v = new THREE.Vector3(),
    tags = marks.map((m) => {
      const e = document.createElement('button')
      e.textContent = m.name
      e.dataset.label = ''
      e.onclick = () => p.visit(m)
      box.append(e)
      return e
    })
  stage.onDraw = () => {
    const taken = []
    marks.forEach((m, i) => {
      v.set(m.x, m.y, m.z).project(camera)
      const [x, y] = [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight],
        w = tags[i].offsetWidth / 2 + 6
      // Names that would stand on each other or leave the window step back.
      const ok =
        v.z < 1 &&
        x > w &&
        x < innerWidth - w &&
        y > 30 &&
        y < innerHeight - 90 &&
        !taken.some((t) => Math.abs(t.x - x) < t.w + w && Math.abs(t.y - y) < 32)
      if (ok) taken.push({ x, y, w })
      tags[i].style.visibility = ok && box.dataset.off === undefined ? 'visible' : 'hidden'
      tags[i].style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
    })
  }
  // The licence of the data asks for this line. It stays, whatever the page looks like.
  const credit = document.createElement('a')
  Object.assign(credit, {
    className: 'credit',
    href: 'https://www.openstreetmap.org/copyright',
    target: '_blank',
    rel: 'noopener',
    textContent: '© OpenStreetMap contributors',
  })
  document.body.append(credit)

  const p = {
    model,
    names,
    marks,
    guessed,
    buildings: houses.length,
    highest: highest.h,
    mode: 'day',
    /** Changes the light: day, evening or night. */
    light(name) {
      const night = name === 'night'
      p.mode = document.documentElement.dataset.light = name
      stage.relight('day', { ...looks[name], ...options.look?.[name], aoRadius: 7, aoStrength: 1.1 })
      for (const m of Object.values(fronts))
        m.emissiveIntensity = night ? (m === fronts.home ? 5.5 : 3.2) : name === 'evening' ? 0.55 : 0
      earth.emissiveIntensity = night ? 1.5 : 0
      bulbs.visible = night
      if (beams) beams.visible = night
      stage.light.cover(new THREE.Vector3(0, Math.min(40, highest.h * 0.25), 0), R * 1.12)
      if (sheen) sheen.roughness = night ? 0.16 : 0.09
    },
    /** Shows everything from a direction. */
    above(from = options.from ?? [0.55, 0.62, 1], fly) {
      const tall = camera.aspect < 1
      // A narrow window has room above and below, so there one looks down more.
      if (tall && from[1] < 1 && from[1] > 0.3) from = [from[0], from[1] * 1.7, from[2]]
      const wide = R * 0.76
      stage.frame(
        new THREE.Box3(
          new THREE.Vector3(-wide, -R * 0.2, -wide),
          new THREE.Vector3(wide, Math.min(highest.h, R * 0.42), wide),
        ),
        { from, fill: tall ? 1.02 : 0.94, fly },
      )
    },
    /** Flies to a landmark. */
    visit(m, seconds = 2.2) {
      const far = Math.max(R * 0.42, m.y * 1.9),
        dir = new THREE.Vector3(camera.position.x - m.x, 0, camera.position.z - m.z).normalize()
      return stage.fly(
        [m.x + dir.x * far, m.y * 0.7 + far * 0.45, m.z + dir.z * far],
        [m.x, m.y * 0.4, m.z],
        seconds,
      )
    },
    update(dt) {
      wind(stage.time * 0.7)
      sheen?.userData.move(stage.time)
      drive(dt)
    },
  }
  stage.light.shadowSize = stage.phone ? 2048 : 4096
  document.querySelectorAll('[data-guessed]').forEach((e) => (e.textContent = guessed))
  document.querySelectorAll('[data-buildings]').forEach((e) => (e.textContent = houses.length))
  document.querySelectorAll('[data-if-guessed]').forEach((e) => (e.hidden = !guessed))
  p.light('day')
  p.above()
  if (stage.controls) Object.assign(stage.controls, { maxPolarAngle: 1.45, minDistance: R * 0.15 })
  const views = stage.views
  views['From the north'] = { before: () => (p.light('day'), p.above([-0.5, 0.55, -1])) }
  views['From above'] = { before: () => p.above([0, 1, 0.02]) }
  views.Low = { before: () => p.above([-1, 0.24, 0.35]) }
  views.Evening = { before: () => (p.light('evening'), p.above([0.9, 0.4, 0.7])) }
  views.Night = { before: () => (p.light('night'), p.above()) }
  if (marks[0])
    views[marks[0].name] = { before: () => (p.light('evening'), p.above(), p.visit(marks[0])) }
  views.Start = { before: () => (p.light('day'), p.above()) }
  stage.phoneView = 'Night'
  window.scene3d = Object.assign(window.scene3d ?? {}, {
    place: p,
    notes: houses.length ? [] : ['There are no buildings in place.json.'],
  })
  return p
}

// ---------------------------------------------------------------- helpers for lines and areas

/** Makes a line as wide as `w`. */
function band(p, w) {
  const left = [],
    right = []
  p.forEach((q, i) => {
    const a = p[Math.max(0, i - 1)],
      b = p[Math.min(p.length - 1, i + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      [nx, ny] = [(-(b[1] - a[1]) / l) * (w / 2), ((b[0] - a[0]) / l) * (w / 2)]
    left.push([q[0] + nx, q[1] + ny])
    right.unshift([q[0] - nx, q[1] - ny])
  })
  return [...left, ...right]
}
/** Calls `each` in equal steps along a line. */
function walk(p, step, each) {
  let left = step / 2,
    i = 0
  for (let k = 1; k < p.length; k++) {
    const [a, b] = [p[k - 1], p[k]],
      l = Math.hypot(b[0] - a[0], b[1] - a[1])
    for (; left < l; left += step)
      each(
        a[0] + ((b[0] - a[0]) * left) / l,
        a[1] + ((b[1] - a[1]) * left) / l,
        (b[0] - a[0]) / l,
        (b[1] - a[1]) / l,
        i++,
      )
    left -= l
  }
}
/** The pieces of a line inside the circle. */
function insideRound(p, R) {
  const out = []
  let now = []
  for (let i = 1; i < p.length; i++) {
    const [a, b] = [p[i - 1], p[i]],
      [dx, dy] = [b[0] - a[0], b[1] - a[1]],
      A = dx * dx + dy * dy,
      B = a[0] * dx + a[1] * dy,
      C = a[0] ** 2 + a[1] ** 2 - R * R,
      D = B * B - A * C
    if (!A) continue
    const [s, e] =
      D <= 0
        ? [2, 2]
        : [(-B - Math.sqrt(D)) / A, (-B + Math.sqrt(D)) / A].map((t) => Math.max(0, Math.min(1, t)))
    if (e <= s) {
      if (now.length) out.push(now)
      now = []
      continue
    }
    if (s > 0 && now.length) (out.push(now), (now = []))
    if (!now.length) now.push([a[0] + dx * s, a[1] + dy * s])
    now.push([a[0] + dx * e, a[1] + dy * e])
    if (e < 1) (out.push(now), (now = []))
  }
  if (now.length) out.push(now)
  return out
}
function clipRound(p, R) {
  for (let i = 0; i < 48 && p.length; i++) {
    const a = (i / 48) * Math.PI * 2
    p = half(p, -Math.cos(a), -Math.sin(a), -R)
  }
  return p
}
/** A thick plate as triangles. */
function slab(p, top, thick) {
  const out = [],
    q = areaOf(p) > 0 ? p : p.toReversed()
  for (const [a, b, d] of fill(q)) {
    const up = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) < 0
    out.push(
      [a, up ? b : d, up ? d : b].map((v) => [v[0], top, v[1]]),
      [a, up ? d : b, up ? b : d].map((v) => [v[0], top - thick, v[1]]),
    )
  }
  q.forEach((a, i) => {
    const b = q[(i + 1) % q.length]
    out.push(
      [
        [a[0], top - thick, a[1]],
        [b[0], top, b[1]],
        [b[0], top - thick, b[1]],
      ],
      [
        [a[0], top - thick, a[1]],
        [a[0], top, a[1]],
        [b[0], top, b[1]],
      ],
    )
  })
  return out
}
function solidOf(triangles, material, name) {
  const s = new Solid(),
    c = new THREE.Color('#fff')
  for (const [a, b, d] of triangles) s.tri(a, b, d, c)
  return s.mesh(material, name)
}
/**
 * The sea from coastlines. They have land on their left and water on their right, so from the point
 * where one leaves the circle the shore of the sea follows the circle to where the next one enters.
 */
function seaOf(lines, R) {
  const open = lines.map((p) => [...p]),
    chains = []
  const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.3
  while (open.length) {
    const chain = open.shift()
    for (let again = true; again; ) {
      again = false
      for (let i = 0; i < open.length; i++) {
        if (same(chain.at(-1), open[i][0])) chain.push(...open[i].slice(1))
        else if (same(open[i].at(-1), chain[0])) chain.unshift(...open[i].slice(0, -1))
        else continue
        open.splice(i, 1)
        again = true
        break
      }
    }
    chains.push(chain)
  }
  const water = [],
    islands = [],
    pieces = []
  for (const c of chains) {
    if (c.length > 3 && same(c[0], c.at(-1)) && c.every((q) => Math.hypot(...q) < R)) {
      // On a map with north up an island runs against the clock; here z points south.
      islands.push(c.slice(0, -1))
      continue
    }
    for (const p of insideRound(c, R))
      if (Math.hypot(...p[0]) > R * 0.985 && Math.hypot(...p.at(-1)) > R * 0.985) pieces.push(p)
  }
  const angle = (q) => (Math.atan2(q[1], q[0]) + Math.PI * 2) % (Math.PI * 2)
  const left = new Set(pieces)
  while (left.size) {
    const start = [...left][0],
      ring = []
    for (let p = start; p && left.has(p); ) {
      left.delete(p)
      ring.push(...p)
      const from = angle(p.at(-1))
      // With z to the south, clockwise on the map is the direction of growing angles.
      let next,
        best = 99
      for (const q of pieces) {
        const turn = (angle(q[0]) - from + Math.PI * 2) % (Math.PI * 2)
        if (turn < best) ((best = turn), (next = q))
      }
      for (let a = 0.03; a < best; a += 0.03) ring.push([Math.cos(from + a) * R, Math.sin(from + a) * R])
      p = next
    }
    water.push(ring)
  }
  if (!pieces.length && islands.length)
    water.push(
      Array.from({ length: 120 }, (_, i) => [Math.cos(i * 0.05236) * R, Math.sin(i * 0.05236) * R]),
    )
  return { water, islands }
}
