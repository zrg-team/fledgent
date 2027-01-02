import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

/** Nobody changes the theme here, and reading it needs a page. */
const noTheme = {
  name: 'no-theme',
  setup(b) {
    b.onResolve({ filter: /theme\/store$/ }, () => ({ path: 'theme', namespace: 'none' }))
    b.onLoad({ filter: /./, namespace: 'none' }, () => ({
      contents: 'export const onTheme = () => () => {}',
    }))
  },
}
async function load(name) {
  const { outputFiles } = await build({
    entryPoints: [`apps/ui/src/${name}.ts`],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    plugins: [noTheme],
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
}
const { Physics, around } = await load('components/graph/physics'),
  { legible } = await load('components/graph/names'),
  { kin, steps } = await load('components/graph/kin'),
  { ink, inksOf } = await load('components/graph/inks'),
  { placeHues, circleHues } = await load('features/memory/hues'),
  { orbits } = await load('components/graph/orbits'),
  { Replay } = await load('components/graph/replay'),
  { calendar, looksAlike, matesOf, partOf, ready, storyOf } = await load('features/memory/use/model'),
  { GraphBoard } = await load('components/graph/board'),
  { contrast, fromHex } = await load('theme/color'),
  { paletteOf, schemeOf } = await load('theme/palette'),
  { presets } = await load('theme/presets'),
  { guessKind } = await load('features/memory/guess')

/** Two circles of friends with one line between them, and two dots that nobody knows. */
const few = [
  ...[0, 1, 2, 3].flatMap((a) => [0, 1, 2, 3].filter((b) => b > a).map((b) => [a, b])),
  ...[4, 5, 6, 7].flatMap((a) => [4, 5, 6, 7].filter((b) => b > a).map((b) => [a, b])),
  [3, 4],
]
/** Numbers by chance, but the same ones each time. */
function dice(seed = 7) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}
/** Many dots, of which a few have most of the lines. */
function many(count, lines) {
  const chance = dice()
  const wires = []
  while (wires.length < lines) {
    const a = Math.floor(chance() * count),
      b = Math.floor(chance() ** 2.4 * count)
    if (a !== b) wires.push([a, b])
  }
  return wires
}
const far = (p, a, b) => Math.hypot(p.x[a] - p.x[b], p.y[a] - p.y[b])
/** Lets it move until it is at rest, and tells how many seconds that took. */
function rest(p, most = 12) {
  let time = 0
  for (; time < most && p.step(1 / 60); time += 1 / 60);
  return time
}
const spots = (p) => [...p.x].map((x, i) => ({ x, y: p.y[i] }))
function overlaps(p) {
  let n = 0
  for (let i = 0; i < p.count; i++)
    for (let j = 0; j < i; j++) if (far(p, i, j) < p.radius[i] + p.radius[j]) n++
  return n
}

test('the same dots and lines always give the same picture', () => {
  const [a, b] = [0, 1].map(() => {
    const p = new Physics(120, many(120, 260), 1.6)
    p.settle()
    return p
  })
  assert.deepEqual([...a.x], [...b.x])
  assert.deepEqual([...a.y], [...b.y])
  assert.ok([...a.x, ...a.y].every(Number.isFinite))
})

test('what is connected is close together, and nothing lies on anything else', () => {
  const p = new Physics(10, few)
  p.settle()
  const middle = (all) => {
    const { x, y } = around(all.map((i) => ({ x: p.x[i], y: p.y[i] })))
    return [x, y]
  }
  const [a, b] = [middle([0, 1, 2, 3]), middle([4, 5, 6, 7])]
  const own = Math.max(far(p, 0, 1), far(p, 1, 2), far(p, 5, 6))
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > own, 'the two circles can be told apart')
  assert.equal(overlaps(p), 0)
  const large = new Physics(300, many(300, 830), 1.7)
  large.settle()
  assert.equal(overlaps(large), 0)
})

test('a wide window gets a wide picture', () => {
  const size = (wide) => {
    const p = new Physics(150, many(150, 300), wide)
    p.settle()
    return around(spots(p))
  }
  const [flat, high] = [size(2), size(0.7)]
  assert.ok(flat.width / flat.height > 1.3 && high.width / high.height < 1, JSON.stringify([flat, high]))
})

test('those who are connected follow a dot that is pulled, and all of it comes to rest', () => {
  const p = new Physics(10, few)
  p.settle()
  const start = { x: [...p.x], y: [...p.y] },
    way = (i) => p.x[i] - start.x[i]
  for (let n = 1; n <= 30; n++) {
    p.hold(0, { x: start.x[0] + 8 * n, y: start.y[0] })
    assert.ok(p.step(1 / 60))
  }
  for (let n = 0; n < 60; n++) p.step(1 / 60)
  assert.equal(p.x[0], start.x[0] + 240, 'it stays in the hand')
  assert.ok(way(1) > 50, `a friend comes along: ${way(1)}`)
  assert.ok(way(1) > way(6), 'and more than somebody far away')
  p.release()
  assert.ok(rest(p) < 8)
  assert.equal(p.step(1 / 60), false, 'then nothing moves any more')
})

test('a dot stays where it was put, until it is let go', () => {
  const p = new Physics(10, few)
  p.settle()
  p.pin(8, { x: 400, y: -90 })
  assert.ok(p.pinned(8))
  assert.ok(rest(p) < 8)
  assert.ok(Math.hypot(p.x[8] - 400, p.y[8] + 90) < 0.5)
  p.pin(8)
  assert.ok(!p.pinned(8))
  rest(p)
  assert.ok(Math.hypot(p.x[8], p.y[8]) < 250, 'it sinks back to the others')
})

test('a thrown dot flies on and comes back to its friends', () => {
  const p = new Physics(10, few)
  p.settle()
  const from = p.x[9]
  p.hold(9, { x: from, y: p.y[9] })
  p.release({ x: 1500, y: 0 })
  let most = 0
  while (p.step(1 / 60)) most = Math.max(most, p.x[9] - from)
  assert.ok(most > 60, `it flew ${most}`)
  assert.ok(far(p, 9, 0) < 400)
})

test('a new dot begins beside the one that it names, and the others stay where they were', () => {
  const old = new Physics(10, few)
  old.settle()
  const p = new Physics(11, [...few, [10, 2]], 1, (i) =>
    i < 10 ? { x: old.x[i], y: old.y[i] } : undefined,
  )
  assert.deepEqual([...p.x].slice(0, 10), [...old.x])
  assert.ok(far(p, 10, 2) < 80)
  assert.equal(p.parent[10], 2)
})

const of = (i) => (i < 38 ? 1 : i < 56 ? 2 : 3)
/**
 * A hub in the middle, and three around it with 34, 18 and 4 dots. `out` is the share of the lines
 * that lead to the dots of another hub.
 */
function hubs({ out = 0, on = (i) => [of(i)] } = {}) {
  const chance = dice(),
    wires = []
  while (wires.length < 70) {
    const [a, b] = [4 + Math.floor(chance() * 56), 4 + Math.floor(chance() ** 1.6 * 56)]
    if (a !== b && (of(a) === of(b) || chance() < out)) wires.push([a, b])
  }
  const p = new Physics(60, wires, 1.5, undefined, { sizes: [24, 19, 19, 19], root: 0, on })
  p.names = Array.from({ length: 4 }, () => ({ width: 90, height: 22 }))
  p.settle()
  return p
}
/** The dots that are nearer to another hub than to their own. */
const astray = (p) =>
  [...Array(60).keys()].filter((i) => {
    const near = [1, 2, 3].map((h) => far(p, i, h))
    return i > 3 && 1 + near.indexOf(Math.min(...near)) !== of(i)
  })

test('what hangs on a hub is around it, and those of two hubs do not mix', () => {
  const p = hubs()
  assert.deepEqual(astray(p), [])
  const few = astray(hubs({ out: 0.1 })).length
  assert.ok(few <= 3, `a line to another hub pulls ${few} dots away`)
  // Four dots can all be on one side of their hub.
  for (const h of [1, 2]) {
    const own = [...Array(60).keys()].filter((i) => i > 3 && of(i) === h),
      { x, y, width, height } = around(own.map((i) => ({ x: p.x[i], y: p.y[i] })))
    const off = Math.hypot(p.x[h] - x, p.y[h] - y)
    assert.ok(off < 0.3 * Math.max(width, height), `hub ${h} is in the middle of its dots: ${off}`)
  }
  assert.equal(overlaps(p), 0)
  const { x, y } = around(spots(p))
  assert.ok(Math.hypot(p.x[0] - x, p.y[0] - y) < 260, 'the first one is about in the middle')
})

test('no dot lies on a hub, or on its name', () => {
  const p = hubs({ out: 0.3 })
  for (let h = 0; h < 4; h++)
    for (let i = 0; i < 60; i++) {
      if (i === h) continue
      const [dx, dy] = [Math.abs(p.x[i] - p.x[h]), p.y[i] - p.y[h]]
      assert.ok(far(p, i, h) >= p.radius[i] + p.radius[h], `${i} is on hub ${h}`)
      const inside = dx < 45 && dy > p.radius[h] && dy < p.radius[h] + 22
      assert.ok(!inside, `the middle of ${i} is on the name of ${h}`)
    }
})

test('a dot with two hubs is between them', () => {
  const p = hubs({ on: (i) => (i === 59 ? [1, 2] : [of(i)]) })
  assert.ok(Math.max(far(p, 59, 1), far(p, 59, 2)) < far(p, 1, 2) * 1.2)
  assert.deepEqual([...p.near[59]].filter((i) => i < 4).sort(), [1, 2])
})

test('a hub that is pulled takes along what hangs on it', () => {
  const p = hubs()
  const from = [...p.x]
  for (let n = 1; n <= 30; n++) {
    p.hold(3, { x: from[3] + 8 * n, y: p.y[3] })
    p.step(1 / 60)
  }
  for (let n = 0; n < 60; n++) p.step(1 / 60)
  const way = (h) => {
    const own = [...Array(60).keys()].filter((i) => i > 3 && of(i) === h)
    return own.reduce((sum, i) => sum + p.x[i] - from[i], 0) / own.length
  }
  assert.ok(way(3) > 120, `its own dots come along: ${way(3)}`)
  assert.ok(way(3) > 2 * Math.abs(way(1)), `those of another hub hardly do: ${way(1)}`)
  p.release()
  assert.ok(rest(p) < 9)
})

test('a map without dots, with one, and with a line to itself', () => {
  for (const [count, wires] of [
    [0, []],
    [1, []],
    [2, [[0, 0]]],
  ]) {
    const p = new Physics(count, wires)
    p.settle()
    assert.ok([...p.x, ...p.y].every(Number.isFinite), `${count} dots`)
    assert.equal(p.step(1 / 60), false)
  }
})

test('names lie on nothing, and give up where there is no room', () => {
  const name = (x, y, more = {}) => ({ width: 40, height: 10, places: [{ x, y }], ...more })
  assert.deepEqual(legible([name(0, 0), name(10, 5), name(100, 0)]), [0, -1, 0])
  const two = {
    ...name(0, 0),
    places: [
      { x: 0, y: 0 },
      { x: 0, y: 30 },
    ],
  }
  assert.deepEqual(legible([name(0, 0), two]), [0, 1], 'the next place is free')
  const dot = { x: 0, y: 0, width: 10, height: 10 }
  assert.deepEqual(legible([name(0, 0)], [dot]), [-1])
  assert.deepEqual(legible([name(0, 0, { major: true })], [{ ...dot, minor: true }]), [0])
  assert.deepEqual(legible([name(NaN, 0)]), [-1], 'out of view')
})

/** The angle between two colors, in degrees. */
const between = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180)
const hue = (color) => (fromHex(color).h * 180) / Math.PI

test('those who are closely linked have almost the same number', () => {
  const all = kin(10, few, () => 0)
  const apart = (a, b) => Math.abs(all[a] - all[b])
  // Two circles of four: everybody in one of them is on the same side of all in the other.
  const [first, second] = [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
  ].map((circle) => circle.map((i) => all[i]))
  assert.ok(Math.max(...first) < Math.min(...second) || Math.max(...second) < Math.min(...first))
  assert.ok(apart(3, 4) < apart(0, 7), 'the two that know each other are the nearest of both')
  assert.deepEqual([all[8], all[9]], [-1, -1], 'nobody knows these')
  assert.deepEqual([...kin(10, few, () => 0)], [...all], 'always the same')

  // In a large picture, a line joins numbers that are much nearer than two by chance.
  const wires = many(300, 420),
    large = kin(300, wires, () => 0)
  const mean = (list) => list.reduce((sum, x) => sum + x, 0) / list.length
  const joined = mean(wires.map(([a, b]) => Math.abs(large[a] - large[b])))
  assert.ok(joined < 0.22, `lines join what is ${joined.toFixed(2)} apart`)
  assert.ok(large.every((x) => x === -1 || (x > 0 && x < 1)))
})
test('each group has all numbers for itself, and a line to another group says nothing', () => {
  const all = kin(8, few, (i) => +(i > 3))
  for (const half of [all.slice(0, 4), all.slice(4)])
    assert.deepEqual(
      [...half].sort().map((x) => +x.toFixed(3)),
      [0.125, 0.375, 0.625, 0.875],
    )
  assert.deepEqual([...kin(2, [[0, 1]], (i) => i)], [-1, -1])
})
test('how far away somebody is counts the lines between', () => {
  const line = [[1], [0, 2], [1, 3], [2], []]
  const { far, order } = steps(0, line)
  assert.deepEqual(order, [0, 1, 2, 3])
  assert.deepEqual(
    [...far],
    [
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
    ],
  )
  assert.deepEqual(steps(0, line, 2).order, [0, 1, 2])
})
test('dots of one hub are of one family of colors, stronger with more lines', () => {
  const hues = [250, 30],
    on = Array.from({ length: 10 }, (_, i) => [i < 8 ? 0 : 1])
  const { hubs, dots, lines } = inksOf(hues, on, [...few, [0, 9]], 'dark')
  assert.equal(hubs.length, 2)
  dots.forEach(([color], i) => assert.ok(between(hue(color), hues[on[i][0]]) < 40, `dot ${i}`))
  const strength = (i) => fromHex(dots[i][0]).c
  assert.ok(strength(0) > strength(9) && strength(9) > strength(8), 'more lines, more color')
  // A line within a hub has one color. One from hub to hub goes from the one to the other.
  assert.equal(typeof lines[0], 'string')
  assert.deepEqual(lines.at(-1), hubs)
})
test('every dot can be seen in every theme', () => {
  for (const [name, pair] of Object.entries(presets)) {
    const { bg } = paletteOf(pair),
      scheme = schemeOf(pair.base)
    for (let h = 0; h < 360; h += 15)
      for (const tone of [-1, 0, 1])
        for (const part of [0, 0.25, 0.5, 1]) {
          const seen = contrast(ink(h, scheme, tone, part), bg),
            // One without any line is meant to stand back, and one with a single line a little.
            least = part > 0.25 ? 3 : part ? 2.6 : 2.2
          assert.ok(
            seen >= least,
            `${name}: hue ${h}, tone ${tone}, part ${part} has ${seen.toFixed(2)}`,
          )
        }
  }
})
test('large projects have colors that nobody confuses, and keep them', () => {
  const count = new Map([
    ['a', 300],
    ['b', 150],
    ['c', 60],
    ['d', 50],
    ['e', 50],
    ['f', 13],
    ['g', 4],
    ['h', 2],
  ])
  const hues = placeHues(count, new Map([['b', '#ff8a5b']]))
  assert.ok(between(hues.get('b'), hue('#ff8a5b')) < 1, 'the color of its figure')
  const large = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => hues.get(id))
  large.forEach((x, i) =>
    large.slice(0, i).forEach((y) => assert.ok(between(x, y) >= 28, `${x} and ${y}`)),
  )
  // One more memory, or another order, changes nothing.
  const later = new Map([...count].reverse().map(([id, n]) => [id, n + 1]))
  assert.deepEqual([...placeHues(later, new Map([['b', '#ff8a5b']]))].sort(), [...hues].sort())
})

test('what a sentence is about is guessed in both languages', () => {
  const said = {
    user: [
      "I'm a designer and new to Rust",
      'My team is in Hanoi',
      'Tôi là lập trình viên',
      'Mình không biết Rust',
    ],
    feedback: [
      'Always run the tests before you push',
      'Answer in Vietnamese',
      "Don't add packages without asking",
      'Luôn chạy test trước khi push',
      'Trả lời ngắn gọn',
    ],
    reference: [
      'The designs are in the folder docs/design',
      'Bugs are tracked in the Linear project SHOP',
      'https://example.com/dashboard shows the errors',
      'See docs/api.md',
      'Thiết kế nằm trong thư mục docs/design',
    ],
    project: [
      'Prices are stored in cents',
      'The shop opens on the first of March',
      'Phiên bản 2 ra mắt vào tháng ba',
    ],
  }
  for (const [kind, all] of Object.entries(said))
    for (const text of all) assert.equal(guessKind(text), kind, text)
})

/** Three circles of five dots, the first dot of each is used most, and two that are never used. */
const used = {
  worth: [...[0, 1, 2].flatMap((c) => [1 - c / 10, 0.6, 0.5, 0.4, 0.3]), 0, 0],
  circle: [...[0, 1, 2].flatMap((c) => [c, c, c, c, c]), undefined, undefined],
  wires: [0, 5, 10].flatMap((a) => [1, 2, 3, 4].map((b) => [a, a + b])),
}
test('what is used most is nearest to the middle, and each circle has a side of its own', () => {
  const { worth, circle, wires } = used
  const at = orbits(
      worth,
      circle,
      wires,
      wires.map(() => 0.8),
    ),
    far = at.map((p) => Math.hypot(p.x, p.y))
  const order = far.map((_, i) => i).sort((a, b) => far[a] - far[b])
  assert.deepEqual(order.slice(0, 3), [0, 5, 10])
  assert.deepEqual(order.slice(-2), [15, 16])
  const sides = [0, 1, 2].map((c) =>
    at
      .filter((_, i) => circle[i] === c)
      .map((p) => (Math.atan2(p.y, p.x) + 2.5 * Math.PI) % (2 * Math.PI)),
  )
  const spans = sides.map((s) => [Math.min(...s), Math.max(...s)]).sort((a, b) => a[0] - b[0])
  for (const [n, span] of spans.slice(1).entries()) assert.ok(spans[n][1] < span[0], 'no two mix')
  assert.deepEqual(orbits([], [], [], []), [])
})

test('a dot that is used more is larger, and a strong line is shorter than a weak one', () => {
  const wires = [
    [0, 1],
    [0, 2],
  ]
  const p = new Physics(3, wires, 1, undefined, undefined, {
    worth: (i) => [1, 0.5, 0.5][i],
    holds: [1, 0.05],
  })
  rest(p)
  assert.ok(p.radius[0] > p.radius[1] * 1.8)
  assert.ok(far(p, 0, 1) < far(p, 0, 2) - 15, `${far(p, 0, 1)} and ${far(p, 0, 2)}`)
  assert.equal(overlaps(p), 0)
})

const index = new Map(['a', 'b', 'c'].map((id, i) => [id, i]))
const story = {
  events: [
    { at: 0.2, read: ['a', 'b'], wrote: [] },
    { at: 0.6, read: ['a', 'gone'], wrote: ['c'] },
  ],
  born: new Map([['c', 0.6]]),
  long: 10,
}
test('a replay shows what was used up to a moment, in both directions', () => {
  const r = new Replay(story, index, 3, false)
  assert.deepEqual(
    [[...r.level], [...r.there]],
    [
      [0, 0, 0],
      [1, 1, 0],
    ],
  )
  r.step(3)
  assert.deepEqual([r.flashes.length, r.heat[0], r.heat[2], r.level[1], r.seen], [1, 1, 0, 1, 1])
  assert.ok(r.level[0] > 0 && r.level[0] < 1)
  r.seek(1)
  assert.deepEqual([r.level[0], r.there[2], r.seen], [1, 1, 2])
  r.seek(0.3)
  assert.deepEqual([r.there[2], r.seen, r.flashes.length], [0, 1, 0])
  for (let n = 0; n < 200; n++) r.step(0.1)
  assert.deepEqual([r.part, r.runs, r.glows], [1, false, false])
})
test('nothing flashes in a replay for somebody who wants it calm', () => {
  const r = new Replay(story, index, 3, true)
  r.step(7)
  assert.deepEqual([r.flashes.length, r.wrote.length, r.level[0]], [0, 0, 1])
})

test('a circle keeps its color when others come before it, and two never share one', () => {
  const [first, second] = circleHues([
    ['a1', 'a2', 'a3'],
    ['b1', 'b2', 'b3'],
  ])
  assert.notEqual(first, second)
  const next = circleHues([
    ['c1', 'c2', 'c3', 'c4'],
    ['b1', 'b2', 'b4'],
    ['a1', 'a2', 'a3'],
  ])
  assert.deepEqual(next.slice(1), [second, first])
  assert.ok(!next.slice(1).includes(next[0]))
})

const hour = 3_600_000,
  use = (id, extra = {}) => ({ id, name: id, reads: 1, weight: 0.5, born: null, ...extra })
const uses = (since, moments, extra = {}) =>
  ready({ rev: '1', since, moments, ties: [], list: [use('a'), use('b'), use('c')], ...extra })
test('the bars of a history stand for hours, days or weeks, and nothing is lost in them', () => {
  const ago = (days) => Date.now() - days * 24 * hour
  for (const [days, each] of [
    [0, 'hours'],
    [3, 'hours'],
    [40, 'day'],
    [400, 'week'],
  ]) {
    const times = Array.from({ length: 30 }, (_, n) => ago(days * (1 - n / 30)))
    const u = uses(
      times[0],
      times.map((time, n) => [time, n % 3 ? [0] : [0, 1], []]),
    )
    const all = calendar(u),
      one = calendar(u, 'b')
    assert.equal(all.each, each, days + ' days')
    assert.ok(all.bars.length <= 92)
    const sum = (c) => c.bars.reduce((n, b) => n + b.count, 0)
    assert.deepEqual([sum(all), sum(one)], [30, 10])
    assert.ok(all.bars.every((b, n) => !n || b.from > all.bars[n - 1].from))
    for (const [n, b] of all.bars.entries()) assert.equal(all.at(b.from), n, each + ' ' + n)
    const { events, long } = storyOf(u, all)
    assert.ok(events.every((e, n) => e.at > 0 && e.at < 1 && (!n || e.at >= events[n - 1].at)))
    assert.ok(long >= 8 && long <= 20)
  }
  assert.equal(calendar(uses(null, [])).bars.length > 0, true, 'also without any session')
})
test('a memory comes in a replay when a session wrote it, unless it was there before', () => {
  const u = uses(Date.now() - 50 * hour, [[Date.now() - 40 * hour, [], [0, 1]]], {
    list: [use('a', { born: Date.now() - 40 * hour }), use('b')],
  })
  assert.deepEqual([...storyOf(u, calendar(u)).born.keys()], ['a'])
})
test('what is used together comes closest first, and what nobody opens is never used', () => {
  const u = uses(0, [], {
    ties: [
      [0, 1, 0.3, 2],
      [0, 2, 0.9, 5],
    ],
  })
  assert.deepEqual(
    matesOf(u, 'a').map((m) => [m.id, m.sessions]),
    [
      ['c', 5],
      ['b', 2],
    ],
  )
  assert.deepEqual(matesOf(u, 'unknown'), [])
  assert.deepEqual(
    [undefined, use('x', { reads: 0 }), use('x'), use('x', { weight: 0.9 })].map(partOf),
    ['never', 'never', 'sometimes', 'often'],
  )
})

/** A board without a page. `next` draws a picture, and all work in the background is done by then. */
function boardOf(t, { width = 900, height = 700, pad = [70, 26, 96, 26] } = {}) {
  const asked = [],
    before = {
      matchMedia: globalThis.matchMedia,
      requestAnimationFrame: globalThis.requestAnimationFrame,
    }
  globalThis.matchMedia = () => ({ matches: false })
  globalThis.requestAnimationFrame = (run) => asked.push(run)
  globalThis.devicePixelRatio = 1
  t.after(() => Object.assign(globalThis, before))
  const board = new GraphBoard()
  Object.assign(board, {
    room: { dataset: {}, setPointerCapture() {}, style: {} },
    frame: { pad },
    size: { width, height },
    painter: { label: (text, level) => ({ text, level, width: 90 }), width: () => 60, draw() {} },
  })
  let now = performance.now()
  const next = async () => {
    for (let n = 0; n < 400 && (board.making || board.ahead); n++) await new Promise(setImmediate)
    now += 1000 / 60
    for (const run of asked.splice(0)) run(now)
    return asked.length > 0
  }
  return { board, next }
}
/** Memories around a project. What they are worth and how they hold together can change. */
function memories(change = 0) {
  const count = 60,
    chance = dice(11),
    worth = Array.from({ length: count }, () => chance() ** 2)
  worth[7] = Math.min(1, worth[7] + change)
  const wires = Array.from({ length: 70 }, (_, i) => [i % 40, (i * 7 + 3) % 40]).filter(
    ([a, b]) => a !== b,
  )
  return {
    key: 'use',
    hubs: [{ id: 'hub', name: 'Project', root: true, color: '#888888' }],
    dots: worth.map((w, i) => ({
      ...{ id: 'm' + i, name: 'Memory ' + i, on: [0], colors: ['#888888'] },
      ...{ worth: i < 40 ? w : 0, circle: i < 40 ? i % 4 : undefined },
    })),
    wires,
    inks: wires.map(() => '#888888'),
    holds: wires.map((_, i) => 0.2 + ((i * 3) % 7) / 10 + change / 10),
    circles: ['#111111', '#222222', '#333333', '#444444'],
  }
}
const placesOf = (board) => Array.from(board.physics.x, (x, i) => [x, board.physics.y[i]])

test('numbers that come while the map opens do not disturb it, and nothing swings to its new place', async (t) => {
  const { board, next } = boardOf(t)
  board.show(memories())
  board.show(memories(0.05))
  assert.ok(board.making, 'the first picture is still worked out')
  for (let n = 0; n < 20; n++) await next()
  assert.ok(board.growth, 'it opens')
  const goal = Array.from(board.growth.x)
  board.show(memories(0.3))
  await next()
  assert.deepEqual(Array.from(board.growth.x), goal, 'it goes on to where it was going')

  while (board.growth) await next()
  const from = placesOf(board)
  await next()
  while (!board.glide) await next()
  const to = Array.from(board.glide.x, (x, i) => [x, board.glide.y[i]])
  let last = from
  while (board.glide) {
    await next()
    const at = placesOf(board)
    for (const [i, [x, y]] of at.entries()) {
      const left = ([a, b]) => Math.hypot(to[i][0] - a, to[i][1] - b)
      assert.ok(left([x, y]) <= left(last[i]) + 1e-6, `dot ${i} does not turn back`)
    }
    last = at
  }
  for (let n = 0; n < 200 && (await next()); n++);
  assert.deepEqual(placesOf(board), to, 'and there it rests')
  assert.equal(board.picture.dots[7].worth, memories(0.3).dots[7].worth, 'the newest numbers')
})

test('the map can be used while it looks for new places, and a hand decides', async (t) => {
  const { board, next } = boardOf(t)
  board.show(memories())
  for (let n = 0; n < 400 && (await next()); n++);
  const before = placesOf(board)
  board.show(memories(0.3))
  assert.ok(board.ahead && !board.making)
  assert.deepEqual(placesOf(board), before, 'all of it stays until the new places are known')
  board.take({ pointer: 1, at: board.onScreen(5), i: 5, map: false })
  board.physics.hold(5, { x: 300, y: 0 })
  await next()
  assert.ok(!board.ahead && !board.glide)
  board.show(memories(0.5))
  assert.equal(board.held.i, 5, 'nothing takes the dot out of the hand')
  board.drop(false)
  for (let n = 0; n < 900 && (await next()); n++);
  assert.equal(board.picture.dots[7].worth, memories(0.5).dots[7].worth)
})

test('a map at rest is in view with all of its dots, and with room for their names', async (t) => {
  for (const [width, height] of [
    [1280, 1000],
    [860, 820],
    [480, 640],
  ]) {
    const pad = [70, 26, 96, 26],
      { board, next } = boardOf(t, { width, height, pad })
    board.show(memories())
    for (let n = 0; n < 600 && (await next()); n++);
    const aside = Math.min(70, width * 0.07),
      above = Math.min(28, height * 0.07)
    board.ids.forEach((id, i) => {
      const { x, y } = board.onScreen(i)
      assert.ok(x > pad[3] + aside && x < width - pad[1] - aside, `${id} at ${x} of ${width}`)
      assert.ok(y > pad[0] + above && y < height - pad[2] - above, `${id} at ${y} of ${height}`)
    })
  }
})

test('a map is only arranged anew for a difference that somebody would see', () => {
  const of = (...weights) =>
    ready(uses(0, [], { list: weights.map((weight, i) => use('m' + i, { weight })) }))
  const all = of(0.2, 0.8)
  assert.ok(looksAlike(all, of(0.24, 0.79)))
  assert.ok(looksAlike(all, of(0.2, 0.8, 0.05)))
  assert.ok(!looksAlike(all, of(0.4, 0.8)))
  assert.ok(!looksAlike(all, of(0.2)))
  assert.ok(!looksAlike(all, of(0.2, 0.8, 0.5)))
})
