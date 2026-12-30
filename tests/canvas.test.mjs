import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

async function load(name) {
  const { outputFiles } = await build({
    entryPoints: [`apps/ui/src/components/canvas/${name}.ts`],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
}
const camera = await load('camera'),
  { route, pathOf, pointsOf, courseOf } = await load('route'),
  { readOrder, readPlaces, saveOrder, savePlaces } = await load('places'),
  { dodge } = await load('dodge'),
  { Pointing } = await load('pointing'),
  { Away } = await load('away'),
  { inOrder, turnFor, turnOf } = await load('order')

const room = { width: 1000, height: 600 }
const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height })
const at = (x, y, zoom = 1) => ({ x, y, zoom })
const start = at(Infinity, Infinity)

test('a map starts in the middle, or at its top if it is higher than the window', () => {
  const small = camera.settle(start, room, box(0, 0, 800, 400))
  assert.deepEqual(small, at(100, 100))
  const high = camera.settle(start, room, box(0, 0, 800, 2000))
  assert.deepEqual(high, at(100, camera.margin))
})

test('a node that gets larger moves the map no further than it has to', () => {
  const view = at(100, 100)
  assert.deepEqual(camera.keep(view, room, box(0, 0, 800, 450)), view)
  assert.equal(camera.keep(view, room, box(0, 0, 800, 550)).y, 600 - 550 - camera.margin)
  const high = box(0, 0, 800, 2000)
  assert.deepEqual(camera.keep(view, room, high), view)
  assert.equal(camera.keep(at(100, -1700), room, high).y, 600 - 2000 - camera.margin)
})

test('scrolling ends where the map ends, and leaves a map alone that fits', () => {
  const high = box(0, 0, 800, 2000)
  const view = camera.settle(start, room, high)
  assert.equal(camera.scroll(view, room, high, { x: 0, y: 300 }).y, camera.margin - 300)
  assert.equal(camera.scroll(view, room, high, { x: 0, y: 9999 }).y, 600 - 2000 - camera.margin)
  assert.equal(camera.scroll(view, room, high, { x: 0, y: -9999 }).y, camera.margin)
  const small = box(0, 0, 800, 400)
  assert.deepEqual(camera.scroll(at(100, 100), room, small, { x: 50, y: 50 }), at(100, 100))
})

test('scrolling goes on from where somebody has dragged the map', () => {
  const small = box(0, 0, 800, 400)
  const far = camera.drag(at(100, 100), room, small, { x: -300, y: 200 })
  assert.deepEqual(far, at(-200, 300))
  // Away from the middle it stays, and back to the middle it moves.
  assert.equal(camera.scroll(far, room, small, { x: 0, y: -50 }).y, 300)
  assert.equal(camera.scroll(far, room, small, { x: 0, y: 50 }).y, 250)
})

test('a map cannot be dragged out of view', () => {
  const map = box(0, 0, 800, 400)
  for (const by of [-1e6, 1e6]) {
    const { x, y } = camera.drag(at(0, 0), room, map, { x: by, y: by })
    assert.ok(x + 800 > 0 && x < room.width && y + 400 > 0 && y < room.height)
  }
})

test('the point below the mouse stays there while the map is zoomed', () => {
  const mouse = { x: 340, y: 210 },
    before = at(-50, 20, 0.8)
  const after = camera.zoomAt(before, mouse, 1.5)
  const under = (v) => [(mouse.x - v.x) / v.zoom, (mouse.y - v.y) / v.zoom]
  under(after).forEach((n, i) => assert.ok(Math.abs(n - under(before)[i]) < 1e-9))
  assert.ok(camera.zoomAt(before, mouse, 1e9).zoom <= 3)
  assert.ok(camera.zoomAt(before, mouse, 1e-9).zoom > 0.1)
})

test('a node out of view comes into view by the shortest way', () => {
  const view = at(0, 0)
  assert.deepEqual(camera.reveal(view, room, box(100, 100, 200, 100)), view)
  assert.deepEqual(camera.reveal(view, room, box(950, 100, 200, 100)), at(-150 - camera.margin, 0))
  assert.deepEqual(camera.reveal(view, room, box(100, -80, 200, 100)), at(0, 80 + camera.margin))
})

/** The side of a box where a wire touches it. */
function side({ left, top, right, bottom }, { x, y }) {
  if (x < left) return 'left'
  if (x > right) return 'right'
  if (y < top) return 'top'
  return y > bottom ? 'bottom' : 'inside'
}
const sides = (a, b, ...rows) => {
  const { from, to } = route(a, b, ...rows)
  return side(a, from) + ' ' + side(b, to)
}

test('a wire starts at the sides that face each other, wherever the nodes are', () => {
  const a = box(400, 300, 150, 80)
  assert.equal(sides(a, box(700, 300, 150, 80), false, false), 'right left')
  assert.equal(sides(a, box(700, 900, 150, 80), false, false), 'right left')
  assert.equal(sides(a, box(100, 300, 150, 80), false, false), 'left right')
  assert.equal(sides(a, box(420, 600, 150, 80), false, false), 'bottom top')
  assert.equal(sides(a, box(420, 50, 150, 80), false, false), 'top bottom')
})

test('the wires of a row never leave through the rows above and below it', () => {
  const row = box(400, 300, 150, 40)
  for (let x = -100; x <= 1000; x += 50)
    for (let y = -100; y <= 800; y += 50) {
      const other = box(x, y, 150, 40)
      assert.match(sides(row, other, true, false), /^(left|right) /)
      assert.match(sides(other, row, false, true), / (left|right)$/)
    }
})

test('steep wires of one node share a line, and those of the next one have their own', () => {
  const folder = box(0, 0, 170, 200),
    session = (n) => box(230, n * 200, 500, 180)
  const wires = Array.from({ length: 12 }, (_, n) => route(folder, session(n), false, false))
  // The first ones are short enough for a curve.
  assert.equal(wires[0].trunk, undefined)
  const steep = wires.filter((w) => w.trunk)
  assert.ok(steep.length > 8)
  assert.equal(new Set(steep.map((w) => w.trunk.x)).size, 1)
  const { x } = steep[0].trunk
  assert.ok(x > folder.right && x < session(0).left)
  // The line is straight, and it leaves for its session only at the end.
  for (const wire of steep) {
    const points = pointsOf(wire)
    assert.deepEqual([points[0].x, points[0].y], [wire.from.x, wire.from.y])
    assert.deepEqual([points.at(-1).x, points.at(-1).y], [wire.to.x, wire.to.y])
    assert.ok(points.every((p) => p.x >= wire.from.x && p.x <= wire.to.x))
    assert.match(pathOf(wire), /^M[\d. ]+ C[\d. ]+ L[\d. ]+ C[\d. ]+$/)
    const { stops, long } = courseOf(wire)
    assert.ok(long > wire.to.y - wire.from.y)
    assert.deepEqual([stops[0].offset, stops.at(-1).offset], [0, 1])
    // It is as fast on the line as on the bends.
    for (const [i, stop] of stops.entries()) {
      const before = stops[i - 1]
      if (!i) continue
      const step = Math.hypot(stop.x - before.x, stop.y - before.y)
      assert.ok(Math.abs((stop.offset - before.offset) * long - step) < 0.01)
    }
  }
  const lines = Array.from(
    { length: 9 },
    (_, nth) => route(folder, session(9), false, false, nth).trunk.x,
  )
  assert.ok(new Set(lines).size > 3)
  assert.ok(lines.every((at) => at > folder.right + 6 && at < session(0).left - 6))
  // One that goes far to the side has room for a curve.
  assert.equal(route(folder, box(900, 900, 500, 180), false, false).trunk, undefined)
})

test('only somebody who moves the pointer points at a node', async () => {
  /** An element as far as this needs one. */
  class Element extends EventTarget {
    marks = new Set()
    parentElement = { closest: () => null }
    constructor(port) {
      super()
      this.dataset = { port }
    }
    closest() {
      return this.dataset.port ? this : null
    }
    hasAttribute(name) {
      return this.marks.has(name)
    }
    toggleAttribute(name, on) {
      this.marks[on ? 'add' : 'delete'](name)
    }
  }
  const before = { Element: globalThis.Element, window: globalThis.window }
  Object.assign(globalThis, { Element, window: globalThis })
  try {
    const pointing = new Pointing(),
      map = new Element(),
      [a, b] = [new Element('a'), new Element('b')]
    pointing.attach(map, new AbortController().signal)
    pointing.update([a, b], [], '')
    const tell = (type, target, clientX, clientY = 0) => {
      const event = Object.assign(new Event(type), { clientX, clientY })
      Object.defineProperty(event, 'target', { value: target })
      map.dispatchEvent(event)
    }
    const go = (target, x) => (tell('pointerover', target, x), tell('pointermove', target, x))
    const wait = () => new Promise((done) => setTimeout(done, 110))
    const dim = () => [a, b].map((el) => el.marks.has('data-dim'))
    go(a, 10)
    await wait()
    assert.deepEqual([pointing.active, dim()], ['a', [false, true]])
    // The map moves, and another node comes to the pointer.
    pointing.pause(true)
    assert.deepEqual([pointing.active, dim()], ['', [false, false]])
    tell('pointerover', b, 10)
    pointing.pause(false)
    await wait()
    assert.equal(pointing.active, '')
    // A node can also come to it by itself.
    tell('pointerover', a, 10)
    tell('pointerover', b, 10)
    await wait()
    assert.equal(pointing.active, '')
    tell('pointermove', b, 11)
    await wait()
    assert.deepEqual([pointing.active, dim()], ['b', [true, false]])
  } finally {
    Object.assign(globalThis, before)
  }
})

test('nodes far away are shown a whole room ahead, and only when one of them comes near', () => {
  const away = new Away(),
    el = (n) => ({ dataset: { port: String(n) } })
  const nodes = Array.from({ length: 30 }, (_, n) => el(n))
  away.measure(
    new Map(nodes.map((x, n) => [x, { el: x, at: { x: 0, y: n * 200 }, width: 500, height: 180 }])),
  )
  const hidden = () => nodes.filter((x) => away.has(x)).length
  assert.equal(away.hide(at(0, 0), room), true)
  const first = hidden()
  assert.ok(first > 20 && first < 30, String(first))
  assert.equal(away.show(at(0, 0), at(0, -10), room), false)
  assert.equal(hidden(), first)
  // Not one by one: each time the browser sorts everything on the map again.
  assert.equal(away.show(at(0, 0), at(0, -200), room), true)
  assert.ok(hidden() <= first - 4, String(hidden()))
  assert.equal(away.show(at(0, -200), at(0, -600), room), false)
})

test('light runs along the wire as it is drawn', () => {
  const curve = route(box(0, 0, 100, 40), box(300, 200, 100, 40), false, false)
  const points = pointsOf(curve)
  assert.deepEqual([points[0].x, points[0].y], [curve.from.x, curve.from.y])
  assert.deepEqual([points.at(-1).x, points.at(-1).y], [curve.to.x, curve.to.y])
  assert.match(pathOf(curve), /^M103 20 C[\d. ]+ 297 220$/)
})

test('what runs along a wire looks ahead and never spins', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.02, `${a} is not ${b}`)
  for (const [a, b] of [
    [box(0, 0, 100, 40), box(300, 200, 100, 40)],
    [box(300, 200, 100, 40), box(0, 0, 100, 40)],
    [box(0, 0, 100, 40), box(300, 0, 100, 40)],
    [box(0, 0, 100, 40), box(20, 300, 100, 40)],
  ])
    for (const back of [false, true]) {
      const curve = route(a, b, false, false),
        { stops, long } = courseOf(curve, back)
      const [first, last] = back ? [curve.to, curve.from] : [curve.from, curve.to]
      assert.deepEqual([stops[0].x, stops[0].y], [first.x, first.y])
      near(stops.at(-1).x, last.x)
      assert.ok(long >= Math.hypot(last.x - first.x, last.y - first.y) - 0.01)
      for (const [i, { x, y, turn }] of stops.entries()) {
        if (!i) continue
        const before = stops[i - 1]
        assert.ok(Math.abs(turn - before.turn) < 1, `${before.turn} to ${turn}`)
        const step = Math.hypot(x - before.x, y - before.y)
        near(before.x + step * Math.cos(turn), x)
        near(before.y + step * Math.sin(turn), y)
      }
    }
})

test('an arrangement is kept, and anything else in its place is ignored', () => {
  const saved = new Map()
  globalThis.localStorage = {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
    removeItem: (key) => saved.delete(key),
  }
  const places = new Map([
    ['hub', { x: 0.25, y: -40 }],
    ['free', { x: 1.5, y: 300 }],
  ])
  savePlaces('a/overview', places)
  assert.deepEqual([...readPlaces('a/overview')], [...places])
  assert.equal(readPlaces('b/overview').size, 0)
  savePlaces('a/overview', new Map())
  assert.equal(saved.size, 0)

  savePlaces('x', places)
  const [key] = saved.keys()
  for (const text of ['{', '{}', 'null', '[1,["a"],["b","1",2],[3,4,5]]']) {
    saved.set(key, text)
    assert.equal(readPlaces('x').size, 0)
  }
  // Sessions come and go, so the oldest places are dropped.
  savePlaces('x', new Map(Array.from({ length: 200 }, (_, i) => ['s' + i, { x: 0, y: i }])))
  const kept = [...readPlaces('x').keys()]
  assert.ok(kept.length < 200)
  assert.equal(kept.at(-1), 's199')
})

test('the order of a column is kept, also while things come and go', () => {
  assert.deepEqual(inOrder(['a', 'b', 'c'], []), ['a', 'b', 'c'])
  assert.deepEqual(inOrder(['a', 'b', 'c'], ['c', 'a', 'b']), ['c', 'a', 'b'])
  // One that is gone leaves no hole, and a new one keeps the turn it comes with.
  assert.deepEqual(inOrder(['a', 'c'], ['c', 'a', 'b']), ['c', 'a'])
  assert.deepEqual(inOrder(['a', 'new', 'b', 'c'], ['c', 'a', 'b']), ['c', 'new', 'a', 'b'])

  saveOrder('x', ['c', 'a'])
  assert.deepEqual(readOrder('x'), ['c', 'a'])
  assert.equal(readPlaces('x').size > 0, true, 'the free ones are kept apart from it')
  saveOrder('x', [])
  assert.deepEqual(readOrder('x'), [])
})

test('a dragged node takes the turn of another one when it covers half of it', () => {
  const items = [
    { top: 0, height: 100 },
    { top: 110, height: 60 },
    { top: 180, height: 200 },
  ]
  assert.equal(turnOf(items, 1, 110), 1)
  assert.equal(turnOf(items, 1, 51), 1)
  assert.equal(turnOf(items, 1, 49), 0)
  assert.equal(turnOf(items, 1, 219), 1)
  assert.equal(turnOf(items, 1, 221), 2)
  assert.equal(turnOf(items, 0, 900), 2)
  // At the same place it stays where it went, whatever the sizes are.
  const after = [
    { top: 0, height: 60 },
    { top: 70, height: 100 },
    { top: 180, height: 200 },
  ]
  assert.equal(turnOf(after, 0, 49), 0)
  assert.equal(turnFor(items, { top: -40, height: 60 }), 0)
  assert.equal(turnFor(items, { top: 120, height: 60 }), 2)
  assert.equal(turnFor([], { top: 5, height: 60 }), 0)
})

test('a free node steps aside on the shortest way until nothing is in its place', () => {
  const free = [box(100, 100, 100, 50)]
  assert.deepEqual(dodge(free, [], 10), { x: 0, y: 0 })
  assert.deepEqual(dodge(free, [box(0, 170, 500, 50)], 10), { x: 0, y: 0 })
  assert.deepEqual(dodge(free, [box(0, 130, 500, 200)], 10), { x: 0, y: -30 })
  assert.deepEqual(dodge(free, [box(180, 0, 300, 400)], 10), { x: -30, y: 0 })
  // Past the first one it would lie on the second.
  const wall = [box(0, 90, 500, 50), box(0, 150, 500, 40), box(0, 0, 500, 80)]
  assert.deepEqual(dodge(free, wall, 10), { x: 0, y: 100 })
  // What it takes along needs room as well.
  const two = [...free, box(220, 40, 100, 200)]
  const { x, y } = dodge(two, [box(220, 230, 100, 30)], 10)
  assert.deepEqual([x, y], [0, -20])
})
