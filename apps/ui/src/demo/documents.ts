import type { AgentDocuments, Nearby, Request, Skill, View } from '@fledgent/contracts'

type Ask = Extract<Request, { op: 'readDocuments' | 'documents' | 'documentDraft' }>

/** A draft from two lines of a document. */
function drafted(now: number, file: string, title: string, lines: string[]): Skill {
  const refs = lines.map((line, i) => ({ id: `${file}#L${i * 2 + 3}`, line }))
  return {
    name: 'doc-' + file.replace(/\W+/g, '-').toLowerCase(),
    description: title,
    origin: 'resource',
    file,
    body: `## ${title}\n- ${lines.join('\n- ')}`,
    source_trajectories: refs.map((r) => r.id),
    proof: { at: now - 7200000, inputRev: 8, processed: 6, refs },
  }
}
/** The skill whose test runs when the sample opens. */
export const inTest = 'doc-docs-errors-md'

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
    'docs/ERRORS.md': { hash: 'a3', lines: 5 },
    'docs/RELEASE.md': { hash: 'a4', lines: 6 },
    'docs/STYLE.md': { hash: 'a5', lines: 4 },
  },
  dropped: [],
  // One in each state: its test runs, it waits for the user, and it did not help.
  drafts: [
    drafted(now, 'docs/ERRORS.md', '{{demo.errorsTitle}}', [
      '{{demo.errorsSay}}',
      '{{demo.errorsTrace}}',
    ]),
    drafted(now, 'docs/RELEASE.md', '{{demo.releaseTitle}}', [
      '{{demo.releaseTag}}',
      '{{demo.releaseNotes}}',
    ]),
    {
      ...drafted(now, 'docs/STYLE.md', '{{demo.styleTitle}}', [
        '{{demo.styleName}}',
        '{{demo.styleFile}}',
      ]),
      test: { tasks: 3, with: 0.67, without: 0.67, trigger: 1, at: now - 3600000, client: 'claude' },
    },
  ],
})
/** The second sample project has only begun to learn. */
export function samplePayments(now: number): { documents: AgentDocuments; skill: Skill } {
  const api = drafted(now, 'docs/API.md', '{{demo.apiTitle}}', [
    '{{demo.apiStatus}}',
    '{{demo.apiContract}}',
  ])
  return {
    skill: {
      ...api,
      ...{ baseline: 0.44, candidate: 0.89 },
      proof: { ...api.proof!, appliedAt: now - 5400000, appliedRev: 9 },
    },
    documents: {
      sources: [{ path: 'docs', folder: true }],
      every: 0,
      at: now - 7200000,
      files: {
        'docs/API.md': { hash: 'b1', lines: 2 },
        'docs/AMOUNTS.md': { hash: 'b2', lines: 3 },
        'docs/REFUNDS.md': { hash: 'b3', lines: 4 },
      },
      dropped: [],
      drafts: [
        drafted(now, 'docs/AMOUNTS.md', '{{demo.amountTitle}}', [
          '{{demo.amountCents}}',
          '{{demo.amountRound}}',
        ]),
        drafted(now, 'docs/REFUNDS.md', '{{demo.refundTitle}}', [
          '{{demo.refundQueue}}',
          '{{demo.refundLog}}',
        ]),
      ],
    },
  }
}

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
  const d = (a.documents ??= { ...sampleDocuments(0), sources: [], files: {}, drafts: [], every: 0 })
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
