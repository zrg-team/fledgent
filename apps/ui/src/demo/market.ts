import {
  apps,
  type Grade,
  type Market,
  type MarketAsk,
  type MarketDetail,
  type MarketNote,
  type MarketPick,
  type MarketSkill,
  type SkillCheck,
  type SkillSource,
  type Topic,
  type TopicShare,
} from '@fledgent/contracts'
import { AppError } from '@fledgent/i18n'

type Row = [
  name: string,
  source: string,
  topic: Topic,
  about: string,
  weekly: number[],
  grade: Grade,
  extra?: Partial<MarketSkill>,
]
const curve = (top: number, shape: number[]) => shape.map((n) => Math.round((top * n) / 100))
const steady = [82, 90, 86, 94, 97, 92, 96, 100]
const rising = [12, 18, 25, 33, 46, 58, 74, 100]
const falling = [100, 96, 91, 88, 80, 77, 71, 66]
const official = { official: true }
const react = { fits: 'React' }

/** Made up. The names only show what kinds of skills there are. */
const rows: Row[] = [
  [
    'react-patterns',
    'sample-labs/skills',
    'frontend',
    'React',
    curve(41200, rising),
    'A',
    { ...react, ...official },
  ],
  ['web-design-review', 'sample-labs/skills', 'design', 'Design', curve(38700, steady), 'A'],
  ['browser-testing', 'demo-tools/browser', 'testing', 'Browser', curve(29800, rising), 'A', official],
  ['pull-request-review', 'example-dev/review', 'review', 'Review', curve(24100, steady), 'B'],
  ['agent-planning', 'example-dev/agents', 'planning', 'Planning', curve(19400, rising), 'A'],
  ['release-notes', 'demo-tools/writing', 'docs', 'Notes', curve(15200, steady), 'B'],
  ['database-queries', 'sample-data/postgres', 'data', 'Database', curve(13800, falling), 'C'],
  ['secret-scanner', 'example-security/skills', 'security', 'Secrets', curve(11900, rising), 'A'],
  ['deploy-preview', 'demo-cloud/skills', 'devops', 'Deploy', curve(9300, steady), 'B', official],
  ['mobile-layouts', 'sample-labs/mobile', 'mobile', 'Mobile', curve(6100, falling), 'C', react],
  ['landing-page-copy', 'demo-tools/writing', 'marketing', 'Copy', curve(5200, steady), 'D'],
  ['image-prompts', 'example-media/skills', 'media', 'Images', curve(3600, rising), 'B'],
]
const all: MarketSkill[] = rows.map(([name, source, topic, about, weekly, , extra]) => ({
  registry: 'skills.sh',
  id: `${source}/${name}`,
  name,
  source,
  topic,
  description: `{{demo.skill${about}}}`,
  installs: weekly.reduce((n, x) => n + x, 0) * 3,
  weekly,
  growth: weekly[7] / weekly[6] - 1,
  official: false,
  verified: false,
  installed: false,
  ...extra,
}))
const shares: TopicShare[] = [...new Set(all.map((s) => s.topic))]
  .map((topic) => {
    const own = all.filter((s) => s.topic === topic)
    const weekly = curve(1, steady).map((_, i) => own.reduce((n, s) => n + s.weekly![i], 0))
    return { topic, weekly, skills: own.length, installs: own.reduce((n, s) => n + s.installs!, 0) }
  })
  .sort((x, y) => y.weekly[7] - x.weekly[7])

export function sampleMarket(q: Extract<MarketAsk, { op: 'market' }>): Market {
  const words = (q.query ?? '').toLowerCase()
  const views = {
    popular: () => true,
    rising: (s: MarketSkill) => (s.growth ?? 0) > 0.02,
    fits: (s: MarketSkill) => !!s.fits,
    official: (s: MarketSkill) => s.official,
    reviewed: (s: MarketSkill) => s.official,
  }
  const items = all
    .filter((s) => (words ? (s.name + s.source).includes(words) : views[q.view](s)))
    .filter((s) => !q.topic || s.topic === q.topic)
  if (!words && q.view === 'rising') items.sort((x, y) => y.growth! - x.growth!)
  return {
    at: Date.now() - 1500000,
    items: items.slice(0, q.count),
    found: items.length,
    more: false,
    partial: false,
    missing: [],
    listed: 1280,
    compared: all.length,
    topics: shares,
    stack: ['React', 'TypeScript', 'pnpm'],
  }
}

const scores: Record<Grade, number> = { A: 96, B: 84, C: 71, D: 58, F: 40 }
export function sampleNotes(picks: MarketPick[]): MarketNote[] {
  return picks.flatMap(({ registry, id }) => {
    const i = all.findIndex((s) => s.id === id)
    if (i < 0) return []
    return {
      registry,
      id,
      description: all[i].description!,
      license: 'MIT',
      grade: rows[i][5],
      score: scores[rows[i][5]],
      tokens: 38 + i * 9,
      body: 900 + i * 260,
      files: 1 + (i % 4),
      scripts: i % 3 === 2 ? 1 : 0,
    }
  })
}
export const sampleChecks = (grade: Grade, body: number): SkillCheck[] => [
  { id: 'format', state: 'pass' },
  { id: 'name', state: 'pass' },
  { id: 'about', state: 'pass', detail: 148 },
  { id: 'trigger', state: grade === 'A' ? 'pass' : grade === 'B' ? 'warn' : 'fail' },
  { id: 'size', state: grade < 'C' ? 'pass' : 'warn', detail: grade < 'C' ? body : body + 5200 },
  ...(grade < 'D'
    ? [{ id: 'links', state: 'pass' } as const]
    : [{ id: 'links', state: 'warn', detail: 'references/examples.md' } as const]),
  { id: 'safety', state: 'pass' },
  { id: 'content', state: 'pass' },
]
/** The skills of the apps are real ones. The sample only makes up what the checks say. */
function appSkill(id: string) {
  const pick = apps.flatMap((x) => x.skills).find((s) => s.id === id)
  if (!pick) return
  const parts = id.split('/'),
    name = parts.pop()!
  const description = '{{demo.skillBetter}}'
  const note: MarketNote = {
    ...pick,
    description,
    license: 'MIT',
    grade: 'A',
    score: 94,
    tokens: 74,
    body: 1650,
    files: 3,
    scripts: 1,
  }
  return { ...pick, name, source: parts.join('/'), description, note }
}
export function sampleDetail(from: SkillSource): MarketDetail {
  const id = 'link' in from ? from.link.replace(/^https?:\/\/[^/]+\//, '') : from.id
  const own = appSkill(id)
  const [note] = own ? [own.note] : sampleNotes([{ registry: 'skills.sh', id }])
  const s = own ?? all.find((x) => x.id === id)
  if (!note || !s) throw new AppError('marketMissing')
  return {
    ...note,
    name: s.name,
    source: s.source,
    link: own?.registry === 'fledgent' ? '' : 'https://skills.sh/',
    text: `---\nname: ${s.name}\ndescription: ${s.description}\n---\n\n# ${s.name}\n\n1. {{demo.draftTests}}\n2. {{demo.draftNavigation}}\n`,
    checks: sampleChecks(note.grade, note.body),
    list: [
      { path: 'SKILL.md', size: 4200, script: false },
      { path: 'references/examples.md', size: 2600, script: false },
      { path: 'scripts/check.mjs', size: 1900, script: true },
    ].slice(0, Math.max(1, note.files)),
    audits: [{ provider: 'Sample Scanner', status: 'pass', summary: '', at: '2026-01-05' }],
    stars: 1840,
    pushed: '2026-01-05T00:00:00Z',
    installed: false,
    risky: false,
  }
}
