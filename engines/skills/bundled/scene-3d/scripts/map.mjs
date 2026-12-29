/*
 * Gets a small part of OpenStreetMap and keeps it in the project as place.json. The server is the one
 * of private.coffee, a non-profit whose terms allow every kind of project. There is one question for
 * a place, and none when the answer is there already. Nominatim is not used: its rules do not allow
 * it in tools like this one.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fail } from './browser.mjs'

const home = 'https://overpass.private.coffee/api/interpreter'
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))

async function ask(server, query) {
  for (let tries = 1; ; tries++) {
    let answer, text
    try {
      answer = await fetch(server, {
        method: 'POST',
        body: new URLSearchParams({ data: query }),
        headers: { 'User-Agent': 'scene-3d-skill/1.0' },
        signal: AbortSignal.timeout(90000),
      })
      text = await answer.text()
    } catch (error) {
      if (tries > 3)
        fail(
          `The map server does not answer: ${error.cause?.code ?? error.message}. Try again later or name another one with --server.`,
        )
      await pause(4000 * tries)
      continue
    }
    if (answer.ok && text.trimStart().startsWith('{')) {
      const data = JSON.parse(text)
      if (!data.remark?.includes('error')) return data
    }
    if (answer.status === 400)
      fail(
        'The map server did not understand the question: ' + text.match(/Error<\/strong>:([^<]*)/)?.[1],
      )
    if (tries > 4)
      fail(
        `The map server is busy (${answer.status}). Try again in some minutes, or name another one with --server.`,
      )
    console.log(`The map server is busy, trying again in ${tries * 8} s.`)
    await pause(8000 * tries)
  }
}

/** Finds a place by its exact name. The best known one wins. */
async function find(server, name) {
  const safe = name.trim().replace(/[\\"]/g, '')
  const first = safe.split(',')[0].trim()
  const list = ['name', 'name:en'].map((k) => `nwr["${k}"="${first}"]["wikidata"];`).join('')
  const data = await ask(server, `[out:json][timeout:25];(${list});out center tags 60;`)
  const weight = (t) =>
    (t.wikipedia ? 3 : 0) +
    Object.keys(t).filter((k) => k.startsWith('name:')).length * 0.2 +
    (t.tourism || t.historic ? 2 : 0) +
    (t.place ? 2 : 0) +
    (t.population ? Math.log10(Number(t.population) || 1) : 0)
  const found = data.elements
    .filter((e) => e.lat ?? e.center?.lat)
    .sort((a, b) => weight(b.tags) - weight(a.tags))
  if (!found.length)
    fail(
      `"${first}" was not found. Give the place as "LAT,LON" instead: in most maps a right click shows these numbers.`,
    )
  const tell = (e) =>
    `${e.tags.name} (${e.tags.place ?? e.tags.tourism ?? e.tags.historic ?? e.tags.amenity ?? e.type})  ${(e.lat ?? e.center.lat).toFixed(5)},${(e.lon ?? e.center.lon).toFixed(5)}`
  console.log('Found ' + tell(found[0]))
  if (found.length > 1)
    console.log(
      'If that is the wrong one, use the numbers of another:\n' +
        found
          .slice(1, 5)
          .map((e) => '  ' + tell(e))
          .join('\n'),
    )
  return {
    lat: found[0].lat ?? found[0].center.lat,
    lon: found[0].lon ?? found[0].center.lon,
    name: found[0].tags.name,
  }
}

const question = (box) => `[out:json][timeout:60][bbox:${box}];
(way[building];rel[building];way["building:part"];rel["building:part"];
way[highway];way[railway~"^(rail|tram|light_rail|subway)$"];
way[natural~"^(water|wood|scrub|grassland|beach|sand|coastline|tree_row)$"];rel[natural~"^(water|wood|beach)$"];
way[waterway~"^(river|canal|stream|dock)$"];rel[waterway~"^(riverbank|dock)$"];
way[leisure~"^(park|garden|pitch|playground|swimming_pool|marina)$"];rel[leisure~"^(park|garden)$"];
way[landuse~"^(grass|forest|recreation_ground|cemetery|village_green|meadow|farmland|orchard)$"];rel[landuse~"^(grass|forest|cemetery)$"];
way[man_made~"^(pier|bridge)$"];way[place~"^(square|islet|island)$"];rel[place~"^(islet|island)$"];
node[natural=tree];
node[name][~"^(tourism|historic|amenity|railway|place)$"~"^(attraction|museum|monument|memorial|castle|theatre|townhall|place_of_worship|station|square|university)$"];);
out geom qt;`

/** Tags that change how something looks. Everything else is left out, which makes the file small. */
const keep =
  /^(building|building:part|height|min_height|building:levels|building:min_level|building:height|roof:(shape|height|levels|colour|material|direction|orientation|angle)|building:(colour|material)|highway|railway|bridge|tunnel|covered|layer|location|width|lanes|area|natural|waterway|leisure|landuse|man_made|place|name|name:en|tourism|historic|amenity|wikidata|leaf_type|water|intermittent)$/

export async function map(dir, where, radius, server = home, file) {
  radius = Number(radius)
  if (!(radius >= 50 && radius <= 1000))
    fail('--radius is a number of metres from 50 to 1000. 300 is a good start.')
  if (!where) fail('Say where: scene.mjs map DIR "40.7074,-74.0113" --radius 300')
  if (!/^https:\/\//.test(server)) fail('--server needs an address that starts with https://')
  const target = path.join(dir, 'place.json')
  const pair = where.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/)
  let spot = pair && { lat: Number(pair[1]), lon: Number(pair[2]) }
  if (spot && (Math.abs(spot.lat) > 85 || Math.abs(spot.lon) > 180))
    fail('First comes the latitude (-85 to 85), then the longitude (-180 to 180).')
  if (fs.existsSync(target)) {
    const old = JSON.parse(fs.readFileSync(target, 'utf8'))
    const same =
      old.radius === radius &&
      (spot ? Math.hypot(old.lat - spot.lat, old.lon - spot.lon) < 1e-5 : old.asked === where)
    if (same && !file)
      return tell(
        old,
        'It was saved before, so nobody was asked. Delete place.json for newer data.',
        target,
      )
  }
  spot ??= await find(server, where)
  let data
  if (file) data = JSON.parse(fs.readFileSync(file, 'utf8'))
  else {
    const wide = radius * 1.15,
      dy = wide / 111320,
      dx = wide / (111320 * Math.cos((spot.lat * Math.PI) / 180))
    const box = [spot.lat - dy, spot.lon - dx, spot.lat + dy, spot.lon + dx]
      .map((x) => x.toFixed(6))
      .join()
    console.log('Asking the map server.')
    data = await ask(server, question(box))
  }
  const place = { ...pack(data, spot, radius), asked: where, name: spot.name ?? where }
  fs.writeFileSync(target, JSON.stringify(place))
  tell(
    place,
    'Map data © OpenStreetMap contributors, under the ODbL. The page has to say so, and it does.',
    target,
  )
}

/** Turns degrees into metres around the middle: x to the east, z to the south. */
function pack(data, { lat, lon }, radius) {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180),
    kz = -111320,
    r1 = (x) => Math.round(x * 10) / 10
  const flat = (list) => {
    const out = []
    for (const p of list ?? []) {
      if (!p) continue
      const [x, z] = [r1((p.lon - lon) * kx), r1((p.lat - lat) * kz)]
      if (x !== out.at(-2) || z !== out.at(-1)) out.push(x, z)
    }
    return out
  }
  // Lakes and seas may reach far away. Only the piece around the place is kept.
  const edge = radius * 1.14
  const cut = (p) => {
    for (const [k, sign] of [
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
    ]) {
      const out = [],
        far = (i) => edge - p[i + k] * sign
      for (let i = 0; i < p.length; i += 2) {
        const n = (i + 2) % p.length,
          [a, b] = [far(i), far(n)]
        if (a >= 0) out.push(p[i], p[i + 1])
        if (a >= 0 !== b >= 0)
          out.push(
            r1(p[i] + ((p[n] - p[i]) * a) / (a - b)),
            r1(p[i + 1] + ((p[n + 1] - p[i + 1]) * a) / (a - b)),
          )
      }
      p = out
    }
    return p
  }
  const ground = (t) =>
    !t.building &&
    !t['building:part'] &&
    !t.highway &&
    !t.railway &&
    t.natural !== 'coastline' &&
    t.natural !== 'tree_row'
  const closed = (p) => Math.hypot(p[0] - p.at(-2), p[1] - p.at(-1)) < 0.3
  const things = [],
    parts = new Set()
  const tagsOf = (t) => Object.fromEntries(Object.entries(t ?? {}).filter(([k]) => keep.test(k)))
  for (const e of data.elements) {
    const t = tagsOf(e.tags)
    if (e.type === 'node')
      things.push({ t, p: [r1((e.lon - lon) * kx), r1((e.lat - lat) * kz)], dot: 1 })
    else if (e.type === 'way') {
      if (parts.has(e.id) || (e.geometry?.length ?? 0) < 2) continue
      let p = flat(e.geometry)
      if (closed(p) && ground(t)) p = cut(p)
      if (p.length >= 4) things.push({ t, p, id: e.id })
    } else if (e.type === 'relation') {
      // Rings of an area come in pieces that have to be joined.
      const rings = (role) => {
        const open = (e.members ?? [])
            .filter(
              (m) =>
                m.type === 'way' &&
                (role === 'inner' ? m.role === 'inner' : m.role !== 'inner') &&
                m.geometry,
            )
            .map((m) => flat(m.geometry))
            .filter((p) => p.length >= 4),
          out = []
        const joins = (p, q) => Math.hypot(p.at(-2) - q[0], p.at(-1) - q[1]) < 0.3
        while (open.length) {
          let ring = open.shift()
          for (let again = true; again && !joins(ring, ring); ) {
            again = false
            for (let i = 0; i < open.length; i++) {
              const back = []
              for (let k = open[i].length - 2; k >= 0; k -= 2) back.push(open[i][k], open[i][k + 1])
              const next = joins(ring, open[i]) ? open[i] : joins(ring, back) ? back : null
              if (!next) continue
              ring = ring.concat(next.slice(2))
              open.splice(i, 1)
              again = true
              break
            }
          }
          out.push(ring)
        }
        return out
      }
      let outer = rings('outer'),
        inner = rings('inner')
      if (ground(t))
        [outer, inner] = [outer, inner].map((list) => list.map(cut).filter((p) => p.length >= 6))
      if (!outer.length) continue
      for (const m of e.members) if (m.type === 'way' && t.building) parts.add(m.ref)
      outer.forEach((p) => things.push({ t, p, holes: inner.length ? inner : undefined }))
    }
  }
  return {
    lat,
    lon,
    radius,
    date: data.osm3s?.timestamp_osm_base?.slice(0, 10),
    things: things
      .filter((o) => !(o.id && parts.has(o.id) && !o.t['building:part']))
      .map(({ id, ...o }) => o),
  }
}
function tell(place, text, target) {
  const all = place.things.filter((o) => o.t.building || o.t['building:part']),
    high = all.filter((o) => o.t.height || o.t['building:height']).length,
    floors = all.filter((o) => !o.t.height && o.t['building:levels']).length
  console.log(
    `${path.relative('.', target)}  ${(fs.statSync(target).size / 1e6).toFixed(1)} MB, ${place.radius} m around ${place.lat.toFixed(5)},${place.lon.toFixed(5)}`,
  )
  console.log(
    `  ${all.length} buildings and parts: ${high} with a height, ${floors} with a number of floors, ${all.length - high - floors} guessed`,
  )
  // The best known ones first. Statues and plaques have names, too, but nobody looks for them.
  const known = ({ t }) =>
    (t.wikidata ? 2 : 0) +
    (/attraction|museum/.test(t.tourism) ? 2 : 0) +
    (t.building ? 1 : 0) +
    (t['name:en'] ? 1 : 0) +
    (t.place === 'square' ? 1 : 0) -
    (/memorial|artwork|hotel|information|guest/.test(t.historic + ' ' + t.tourism) ? 4 : 0)
  const names = place.things
    .filter(
      (o) =>
        o.t.name && !o.t.highway && Math.hypot(o.p[0], o.p[1]) < place.radius * 0.93 && known(o) > 1,
    )
    .sort((a, b) => known(b) - known(a))
    .map((o) => o.t.name)
  if (names.length)
    console.log(
      `  Known places for the names in the picture: ${[...new Set(names)].slice(0, 24).join(', ')}`,
    )
  if (!all.length)
    console.log('CHECK: There are no buildings in this area. Is the place right? Latitude comes first.')
  else if ((high + floors) / all.length < 0.3)
    console.log('CHECK: Most heights are guessed. Tell the user, and say it on the page.')
  console.log('  ' + text)
}
