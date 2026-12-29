import type { AgentDocuments, Nearby, Request, Skill, View } from '@fledgent/contracts'

type Ask = Extract<Request, { op: 'readDocuments' | 'documents' | 'documentDraft' }>

export const sampleDocuments = (now: number): AgentDocuments => ({
  sources: [
    { path: 'README.md', folder: false },
    { path: 'docs', folder: true },
  ],
  every: 86400,
  at: now - 7200000,
  files: {
    'README.md': { hash: 'a1', lines: 4 },
    'docs/API.md': { hash: 'a2', lines: 2 },
  },
  dropped: [],
  drafts: [],
})

/** What each sample project has that it could learn from. Every folder has two files. */
export const sampleNearby = (id: string): Nearby[] =>
  id === 'demo-0'
    ? [{ path: 'CONTRIBUTING.md' }]
    : [{ path: 'README.md' }, { path: 'CONTRIBUTING.md' }, { path: 'docs', files: 2 }]

/** Whether a file is this source, or inside it. */
export const folderOf = (place: string, file?: string) =>
  !!file && (file === place || file.startsWith(place + '/'))

const topics = [
  ['release', '{{demo.releaseTitle}}', ['{{demo.releaseTag}}', '{{demo.releaseNotes}}']],
  ['browser', '{{demo.interfaceTesting}}', ['{{demo.draftTests}}', '{{demo.draftNavigation}}']],
] as const

function draft(file: string, rev: number, n: number, topic?: string): Skill {
  const [key, title, lines] = topics[n % topics.length]
  const refs = lines.map((line, i) => ({ id: `${file}#L${i * 2 + 3}`, line }))
  return {
    name: `doc-${key}-${file.replace(/\W+/g, '-').toLowerCase()}`,
    description: topic ?? title,
    origin: 'resource',
    file,
    body: `## ${title}\n- ${lines.join('\n- ')}`,
    source_trajectories: refs.map((r) => r.id),
    proof: { at: Date.now(), inputRev: rev, processed: 6, refs },
  }
}

/** The three document requests on sample data. Returns the drafts to add without a test. */
export function simulateDocuments(a: View, r: Ask): Skill[] {
  const d = (a.documents ??= { ...sampleDocuments(0), sources: [], files: {}, every: 0 })
  if (r.op === 'documents') {
    d.every = r.every ?? d.every
    d.sources = d.sources.filter((s) => s.path !== r.remove)
    return []
  }
  if (r.op === 'documentDraft') {
    const found = d.drafts.filter((s) => r.names.includes(s.name))
    d.drafts = d.drafts.filter((s) => !found.includes(s))
    return r.accept ? found : []
  }
  for (const path of r.add ?? [])
    if (!d.sources.some((s) => s.path === path)) d.sources.push({ path, folder: !/\.\w+$/.test(path) })
  // Every folder has two sample files besides the ones that were read before.
  const places = d.sources.flatMap((s) =>
    s.folder ? [`${s.path}/RELEASE.md`, `${s.path}/TESTING.md`] : [s.path],
  )
  const fresh = r.file ? [r.file] : places.filter((file) => !d.files[file])
  for (const file of fresh) d.files[file] ??= { hash: file, lines: 6 }
  const drafts = fresh.map((file, i) => draft(file, a.rev, i, r.topic))
  d.drafts = [...drafts, ...d.drafts.filter((s) => !drafts.some((x) => x.name === s.name))]
  d.at = Date.now()
  d.last = {
    files: r.file ? 1 : Object.keys(d.files).length,
    changed: fresh.length,
    drafts: drafts.length,
    plain: 0,
    skipped: 0,
    left: 0,
  }
  return []
}
