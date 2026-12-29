import type { Client, View } from '@fledgent/contracts'

type Entry = [hoursAgo: number, rev: number, kind: string, detail?: string]
const long: Entry[] = [
  [0.04, 10, 'skill', 'doc-review'],
  [0.07, 9, 'skill', 'doc-api'],
  [0.11, 8, 'skill', 'doc-mobile-f85d172a9'],
  [0.13, 7, 'documents', '4 · +3'],
  [0.2, 7, 'skill', 'verify-atlas-demo'],
  [0.25, 6, 'trial', 'sleep · review · 0.2 → 0.8'],
  [1.4, 6, 'route', 'playwright · on'],
  [27, 6, 'adopt', 'b313ef27a3c5e2ec'],
  [27.1, 5, 'adopt', 'b7290a1c77afba20'],
  [29, 4, 'pending', '5'],
  [31, 4, 'route', 'github · on'],
  [31.2, 4, 'freehandOn'],
  [76, 4, 'instructions', 'set'],
  [79, 3, 'memory', 'set'],
  [80, 3, 'learn', 'pnpm lint, pnpm build, pnpm test'],
  [124, 1, 'install', 'opencode'],
  [124.1, 1, 'install', 'codex'],
  [124.3, 1, 'scan', '118'],
]

/** What has happened to a sample agent so far. The first one has done the most. */
export function sampleLog(n: number, client: Client, empty: boolean): View['events'] {
  const now = Date.now()
  const all: Entry[] = [
    ...(n === 0 && !empty ? long : []),
    ...(empty ? [] : [[125, n === 0 ? 1 : 0, 'install', client] satisfies Entry]),
    [empty ? 0.3 : 125.1, 0, 'create', client],
  ]
  return all.map(([hours, rev, kind, detail = '']) => ({
    ...{ at: now - hours * 3600000, rev, kind, detail },
  }))
}
