/*
 * Turns a simple table of rooms into plan.json. A table has one row for each room: name, x, y, width,
 * depth, all in metres from the top left corner of the plan. Doors and windows may be rows as well.
 * If there are none, they get usual places, and the script says so.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fail } from './browser.mjs'

const columns = {
  name: /^(name|room|raum|pièce|tên|phòng)/,
  use: /^(use|kind|type|loại)/,
  x: /^(x|left|trái)\b/,
  y: /^(y|top|trên)\b/,
  w: /^(w|width|breite|largeur|rộng|chiều rộng)\b/,
  d: /^(d|depth|length|l|tiefe|länge|dài|chiều dài|sâu)\b/,
  floor: /^(floor|boden|sol|sàn)/,
}
const r2 = (x) => Math.round(x * 100) / 100

export function readPlan(file) {
  if (!fs.existsSync(file)) fail(`There is no ${file}.`)
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  if (/\.json$/i.test(file)) {
    let plan
    try {
      plan = JSON.parse(text)
    } catch (e) {
      fail(`${path.basename(file)} is not valid JSON: ${e.message}`)
    }
    if (!Array.isArray(plan.rooms) || !plan.rooms.length)
      fail('The plan needs "rooms": [{ "name", "x", "y", "w", "d" }].')
    return complete(plan)
  }
  const lines = text
      .split(/\r?\n/)
      .filter((x) => x.trim() && !/^[\s|:-]+$/.test(x) && !x.startsWith('#')),
    split = lines[0]?.includes('|')
      ? '|'
      : lines[0]?.includes('\t')
        ? '\t'
        : lines[0]?.includes(';')
          ? ';'
          : ','
  const cells = (x) =>
    x
      .trim()
      .replace(/^\||\|$/g, '')
      .split(split)
      .map((c) => c.trim().replace(/^"|"$/g, ''))
  const head = cells(lines[0] ?? '').map((h) =>
    Object.keys(columns).find((k) => columns[k].test(h.toLowerCase())),
  )
  const missing = ['name', 'x', 'y', 'w', 'd'].filter((k) => !head.includes(k))
  if (missing.length)
    fail(
      `The table has no column for: ${missing.join(', ')}. The first line names the columns: name, x, y, w, d. x and y say where the top left corner of the room is, in metres. If only sizes are known, arrange the rooms first.`,
    )
  const plan = { name: path.basename(file).replace(/\.\w+$/, ''), rooms: [] }
  lines.slice(1).forEach((line, i) => {
    const row = Object.fromEntries(cells(line).map((c, n) => [head[n], c])),
      num = (k) =>
        row[k]
          ? Number(
              split === ','
                ? row[k].replace(/\s*m$/, '')
                : row[k].replace(',', '.').replace(/\s*m$/, ''),
            )
          : NaN
    const [x, y, w, d] = ['x', 'y', 'w', 'd'].map(num),
      name = row.name ?? ''
    const bad = (what) => fail(`Line ${i + 2} of the table (${name || 'no name'}): ${what}`)
    if (!(x >= -500 && y >= -500)) bad('x and y have to be numbers in metres.')
    if (/^(window|fenster|fenêtre|cửa sổ)/i.test(name)) {
      const bath = d > 0 && d < 0.9
      return (plan.windows ??= []).push({
        at: [x, y],
        width: w > 0 ? w : 1.4,
        sill: bath ? 1.4 : 0.85,
        height: d > 0 ? d : 1.35,
      })
    }
    if (/\b(door|tür|porte)$|^door|^cửa/i.test(name)) {
      const kind = /front|entry|main|haus|entrée|chính/i.test(name)
        ? 'front'
        : /glass|patio|terrace|sliding|balcon|kính/i.test(name)
          ? 'glass'
          : undefined
      return (plan.doors ??= []).push({
        at: [x, y],
        width: w > 0 ? w : kind === 'glass' ? 2 : 0.9,
        ...(kind && { kind }),
      })
    }
    if (!name) bad('the room has no name.')
    if (!(w > 0.5 && d > 0.5 && w < 60 && d < 60))
      bad('width and depth have to be metres between 0.5 and 60.')
    if (plan.rooms.some((r) => r.name === name)) bad('this name is used twice. Give each room its own.')
    plan.rooms.push({
      name,
      ...(row.use && { use: row.use }),
      x,
      y,
      w,
      d,
      ...(row.floor && { floor: row.floor }),
    })
  })
  if (!plan.rooms.length) fail('The table has no rooms.')
  return complete(plan)
}

/** Adds doors and windows where a plan has none. */
function complete(plan) {
  const words = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'kit/rooms.json'), 'utf8')),
    use = (r) =>
      words[r.use]
        ? r.use
        : (Object.keys(words).find((k) =>
            new RegExp(words[k]).test((r.use ?? r.name ?? '').toLowerCase()),
          ) ?? 'other')
  const rooms = plan.rooms.filter((r) => !r.points),
    said = []
  for (const a of rooms)
    for (const b of rooms)
      if (
        a !== b &&
        Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.05 &&
        Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y) > 0.05 &&
        a.name < b.name
      )
        said.push(`CHECK: ${a.name} and ${b.name} lie on top of each other.`)
  if (rooms.length < plan.rooms.length) return { plan, said }
  /** Where two rooms touch: [x, y, length, along x or y]. */
  const shared = (a, b) => {
    const [x0, x1, y0, y1] = [
      Math.max(a.x, b.x),
      Math.min(a.x + a.w, b.x + b.w),
      Math.max(a.y, b.y),
      Math.min(a.y + a.d, b.y + b.d),
    ]
    if (x1 - x0 > 0.9 && Math.abs(y1 - y0) < 0.06) return { s: x0, e: x1, at: y0, flat: true }
    if (y1 - y0 > 0.9 && Math.abs(x1 - x0) < 0.06) return { s: y0, e: y1, at: x0, flat: false }
  }
  const point = (o, t) => (o.flat ? [r2(t), r2(o.at)] : [r2(o.at), r2(t)])
  /** Pieces of the walls of a room with nothing behind them. */
  const outside = (r) =>
    [
      [r.x, r.x + r.w, r.y, true, -1],
      [r.x, r.x + r.w, r.y + r.d, true, 1],
      [r.y, r.y + r.d, r.x, false, -1],
      [r.y, r.y + r.d, r.x + r.w, false, 1],
    ]
      .flatMap(([s, e, at, flat, way]) => {
        const marks = [s, e, ...rooms.flatMap((q) => (flat ? [q.x, q.x + q.w] : [q.y, q.y + q.d]))]
            .filter((v) => v >= s && v <= e)
            .sort((a, b) => a - b),
          out = []
        for (let i = 0; i + 1 < marks.length; i++) {
          const [a, b] = [marks[i], marks[i + 1]],
            [x, y] = flat ? [(a + b) / 2, at + way * 0.1] : [at + way * 0.1, (a + b) / 2]
          if (b - a < 0.02 || rooms.some((q) => x > q.x && x < q.x + q.w && y > q.y && y < q.y + q.d))
            continue
          if (out.length && Math.abs(out.at(-1).e - a) < 0.02) out.at(-1).e = b
          else out.push({ s: a, e: b, at, flat })
        }
        return out
      })
      .sort((a, b) => b.e - b.s - (a.e - a.s))

  const taken = []
  if (!plan.doors) {
    plan.doors = []
    // From the hall one gets everywhere. Without a hall the living room does its work.
    const worth = {
      hall: 9,
      living: 6,
      dining: 5,
      other: 4,
      kitchen: 3,
      office: 2,
      laundry: 1.5,
      bedroom: 1,
      child: 1,
      bath: 0,
    }
    const start = rooms.toSorted((a, b) => worth[use(b)] - worth[use(a)] || b.w * b.d - a.w * a.d)[0],
      done = new Set([start])
    if (!plan.open) {
      plan.open = []
      for (const a of rooms)
        for (const b of rooms)
          if (
            use(a) === 'living' &&
            /kitchen|dining/.test(use(b)) &&
            (shared(a, b)?.e ?? 0) - (shared(a, b)?.s ?? 0) > 2
          )
            plan.open.push([a.name, b.name])
      for (const [a, b] of plan.open) said.push(`Added: no wall between ${a} and ${b}`)
    }
    while (done.size < rooms.length) {
      let best
      for (const a of done)
        for (const b of rooms) {
          const wall = !done.has(b) && shared(a, b)
          if (!wall) continue
          const joined = plan.open.some((o) => o.includes(a.name) && o.includes(b.name)),
            score = (joined ? 50 : 0) + worth[use(a)] * 3 + worth[use(b)] + Math.min(2, wall.e - wall.s)
          if (!best || score > best.score) best = { a, b, wall, score, joined }
        }
      if (!best) {
        said.push(
          'CHECK: No door leads to ' +
            rooms
              .filter((r) => !done.has(r))
              .map((r) => r.name)
              .join(', ') +
            '. Rooms have to touch each other.',
        )
        break
      }
      done.add(best.b)
      if (best.joined) continue
      const { s, e } = best.wall,
        width = use(best.b) === 'bath' ? 0.8 : 0.9
      // Near a corner, so that a long wall stays free for furniture.
      const at = point(best.wall, e - s > 2.4 ? s + width / 2 + 0.35 : (s + e) / 2)
      plan.doors.push({ at, width })
      taken.push(at)
      said.push(`Added: door between ${best.a.name} and ${best.b.name}`)
    }
    const entry = rooms
      .toSorted((a, b) => worth[use(b)] - worth[use(a)])
      .map((r) => [r, outside(r).find((o) => o.e - o.s > 1.3)])
      .find((x) => x[1] && worth[use(x[0])] > 2)
    if (entry) {
      const at = point(
        entry[1],
        entry[1].e - entry[1].s > 3 ? entry[1].s + 0.9 : (entry[1].s + entry[1].e) / 2,
      )
      plan.doors.push({ at, width: 1, kind: 'front' })
      taken.push(at)
      said.push(`Added: front door in ${entry[0].name}`)
    }
  }
  if (!plan.windows) {
    plan.windows = []
    for (const r of rooms) {
      const kind = use(r),
        most = kind === 'living' ? 3 : /bath|hall|laundry/.test(kind) ? 1 : 2
      let n = 0
      for (const o of outside(r)) {
        if (n >= most) break
        const long = o.e - o.s,
          width =
            kind === 'bath'
              ? 0.8
              : /hall|laundry/.test(kind)
                ? 0.9
                : r2(Math.min(2, Math.max(1, long * 0.42)))
        const place = [0.5, 0.7, 0.3]
          .map((t) => o.s + long * t)
          .find(
            (t) =>
              t - width / 2 > o.s + 0.3 &&
              t + width / 2 < o.e - 0.3 &&
              !taken.some(
                (q) => Math.hypot(q[0] - point(o, t)[0], q[1] - point(o, t)[1]) < width / 2 + 0.8,
              ),
          )
        if (place === undefined) continue
        const low = kind === 'bath' ? [1.4, 0.7] : kind === 'kitchen' ? [1.05, 1.15] : [0.8, 1.4]
        plan.windows.push({ at: point(o, place), width, sill: low[0], height: low[1] })
        n++
      }
    }
    said.push(`Added: ${plan.windows.length} windows in outer walls`)
  }
  return { plan, said }
}

/** Like JSON.stringify, but with one room, door or window in a line. */
export const planText = (plan) =>
  '{\n' +
  Object.entries(plan)
    .map(
      ([k, v]) =>
        `  ${JSON.stringify(k)}: ` +
        (Array.isArray(v) && v.length
          ? '[\n' + v.map((x) => '    ' + JSON.stringify(x)).join(',\n') + '\n  ]'
          : JSON.stringify(v)),
    )
    .join(',\n') +
  '\n}\n'
