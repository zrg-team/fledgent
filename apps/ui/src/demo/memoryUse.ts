import { clients, type Client, type MemoryUse, type MemoryUses } from '@fledgent/contracts'

/** Notes that sessions need for the same kind of work. The first ones are opened most. */
const works: readonly (readonly string[])[] = [
  ['small', 'scroll', 'designs', 'phone', 'cursor', 'words', 'pages'],
  ['contract', 'migrations', 'flags', 'cookie', 'slow', 'search'],
  ['tests', 'checks', 'release', 'status', 'packages', 'logs'],
]
const days = 46,
  hour = 3_600_000
/** The same numbers every time, so that the sample looks the same. */
function dice(seed: number) {
  let n = seed
  return () => {
    n = (n * 1664525 + 1013904223) % 4294967296
    return n / 4294967296
  }
}
type Note = { id: string; name: string; place: string; at: number; clients: readonly Client[] }

/** A few weeks of sessions that open and change these notes. */
export function sampleUses(notes: readonly Note[], rev: string, now: number): MemoryUses {
  const next = dice(7)
  const calls: { at: number; session: number; client: Client; read: Note[]; wrote: Note[] }[] = []
  const places = new Map<string, Note[]>()
  for (const n of notes) places.set(n.place, [...(places.get(n.place) ?? []), n])
  let session = 0
  for (const own of places.values()) {
    const groups = works.map((names) => names.flatMap((name) => own.find((n) => n.name === name) ?? []))
    // In a small project all of them are about the same work.
    const themes = groups.some((g) => g.length) ? groups.filter((g) => g.length) : [own.slice(0, 4)]
    const busy = Math.min(3.4, 0.35 + own.length / 7)
    for (let day = days; day >= 0; day--) {
      if (day % 7 > 4 && next() < 0.8) continue
      for (let n = Math.floor(next() * busy + 0.4); n > 0; n--) {
        const theme = themes[Math.floor(next() ** 1.2 * themes.length)]!,
          at = now - day * 24 * hour - (1 + next() * 8) * hour,
          client = clients[Math.min(clients.length - 1, Math.floor(next() ** 2.4 * clients.length))]!
        session++
        for (let call = 0; call < 2; call++) {
          const read = theme.filter((_, i) => next() < 0.86 / (1 + i * 0.42 + call))
          // Everybody reads how this project is tested.
          const tests = own.find((x) => x.name === 'tests')
          if (!call && tests && !read.includes(tests) && next() < 0.45) read.push(tests)
          const wrote = theme.filter(() => next() < 0.025)
          if (read.length || wrote.length)
            calls.push({ at: at + call * 9 * 60_000, session, client, read, wrote })
        }
      }
    }
  }
  calls.sort((a, b) => a.at - b.at)
  const used = notes.filter((n) => calls.some((c) => c.read.includes(n) || c.wrote.includes(n))),
    at = new Map(used.map((n, i) => [n, i]))
  const sessionsOf = (n: Note) => new Set(calls.filter((c) => c.read.includes(n)).map((c) => c.session))
  const sessions = used.map(sessionsOf),
    much = sessions.map((s) => Math.log1p(s.size)),
    most = Math.max(...much, 1)
  const themeOf = (n: Note) => {
    const own = works.findIndex((names) => names.includes(n.name))
    return own < 0 ? works.length + [...places.keys()].indexOf(n.place) : own
  }
  const circles = [...new Set(used.map(themeOf))]
  const ties = used.flatMap((a, i) =>
    used.slice(i + 1).flatMap((b, k): MemoryUses['ties'] => {
      const j = i + 1 + k,
        both = [...sessions[i]!].filter((s) => sessions[j]!.has(s)).length
      const close = both / Math.sqrt((sessions[i]!.size || 1) * (sessions[j]!.size || 1))
      if (both < 2 || a.place !== b.place || close < (themeOf(a) === themeOf(b) ? 0.3 : 0.55)) return []
      return [[i, j, Math.round(close * 1000) / 1000, both]]
    }),
  )
  const list = used.map((n, i): MemoryUse => {
    const reads = calls.filter((c) => c.read.includes(n)),
      wrote = calls.filter((c) => c.wrote.includes(n)),
      by: Partial<Record<Client, number>> = {}
    for (const { client } of reads) by[client] = (by[client] ?? 0) + 1
    return {
      ...{ id: n.id, name: n.name, reads: reads.length, sessions: sessions[i]!.size },
      ...{ writes: wrote.length, at: reads.at(-1)?.at ?? null, changed: wrote.at(-1)?.at ?? null },
      ...{ born: null, weight: much[i]! / most, circle: circles.indexOf(themeOf(n)), clients: by },
    }
  })
  return {
    ...{ rev, reading: null, since: calls[0]?.at ?? null, list, ties },
    sessions: session,
    moments: calls.map(({ at: time, read, wrote }) => [
      time,
      read.map((n) => at.get(n)!),
      wrote.map((n) => at.get(n)!),
    ]),
  }
}
