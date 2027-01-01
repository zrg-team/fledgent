import {
  clients,
  each,
  type Client,
  type FolderLook,
  type FoundFolder,
  type Memory,
  type Mismatch,
  type SyncSide,
} from '@fledgent/contracts'

export type Gap = Omit<Mismatch, 'status' | 'fate'>
export type Sample = Omit<FoundFolder, 'name' | 'memories'> & {
  same: number
  gaps: Gap[]
  /** Who knows how many of its memories, and what they are. */
  notes: Memory[]
  files: FolderLook['guides']
}

const day = 24 * 3600000,
  now = Date.now()
const before = (days: number) => now - days * day
const others: Client[] = ['codex', 'opencode']

/** What a folder has of its own, so that two folders never share an ID. */
let made = 0
const idOf = () => (0xc0000 + ++made).toString(16).padStart(16, '0')
const file = (name: string, clients: Client[], days: number, text: string, line: number): SyncSide => ({
  ...{ key: text, clients, places: [{ file: name, line }], text, at: before(days) },
})
/** The side that each rule takes. Without a tie-break the newer one also decides between equal ones. */
function byRule(sides: SyncSide[]): Gap['by'] {
  const best = (of: (s: SyncSide) => number) =>
    sides.reduce((top, s, i) => (of(s) > of(sides[top]!) ? i : top), 0)
  const newer = best((s) => s.at ?? 0)
  const at = (c: Client) => {
    const has = sides.findIndex((s) => s.clients.includes(c))
    return has < 0 ? newer : has
  }
  return { newer, most: best((s) => s.clients.length), ...each(at) }
}
const lacking = (sides: SyncSide[]) => clients.filter((c) => !sides.some((s) => s.clients.includes(c)))

/** The two files with instructions say something different. `right`: the project itself shows which. */
function differs(
  texts: [string, string],
  days: [number, number],
  line: number,
  right?: 0 | 1,
  at = '',
): Gap {
  const sides = [
    file(at + 'CLAUDE.md', ['claude'], days[0], texts[0], line),
    file(at + 'AGENTS.md', others, days[1], texts[1], line + 1),
  ]
  return {
    ...{ id: idOf(), area: 'instructions', scope: 'project', state: 'differs', how: 'tell' },
    ...{
      title: texts[0],
      sides,
      without: lacking(sides),
      safe: right !== undefined,
      choice: right === undefined,
    },
    ...(right === undefined
      ? { by: byRule(sides), likely: { side: byRule(sides)!.newer!, why: 'later' } }
      : { likely: { side: right, why: 'project' } }),
  }
}
/** Only some of them have it, and nobody says otherwise. */
const lacks = (area: Gap['area'], title: string, side: SyncSide): Gap => ({
  ...{ id: idOf(), area, scope: area === 'servers' ? 'user' : 'project', state: 'missing', title },
  ...{ sides: [side], without: lacking([side]), how: area === 'servers' ? 'route' : 'tell' },
  ...{ safe: true, choice: false },
})
const said = (text: string, mine: boolean, days: number, line: number) =>
  lacks(
    'instructions',
    text,
    mine ? file('CLAUDE.md', ['claude'], days, text, line) : file('AGENTS.md', others, days, text, line),
  )
/** OpenCode reads both folders with skills. */
const folderOf = (name: string, mine: boolean, days: number, alone = false): SyncSide => {
  const path = (mine ? '.claude/skills/' : '.agents/skills/') + name,
    clients: Client[] = alone ? ['codex'] : mine ? ['claude', 'opencode'] : others
  return { key: path, clients, places: [{ file: path }], at: before(days) }
}
const skill = (name: string, mine: boolean, days: number) =>
  lacks('skills', name, folderOf(name, mine, days))
const server = (name: string, c: Client) =>
  lacks('servers', name, { key: name, clients: [c], places: [] })

/** One of each kind that nothing on the computer proves. */
function open(): Gap[] {
  const deploy = [folderOf('deploy', true, 2), folderOf('deploy', false, 150, true)]
  const sentry: SyncSide[] = [
    { key: 'sentry-a', clients: others, places: [], version: '2.4.0' },
    { key: 'sentry-b', clients: ['claude'], places: [{ file: '.mcp.json' }], version: '1.9.2' },
  ]
  return [
    differs(['{{demo.saysTuesday}}', '{{demo.saysThursday}}'], [3, 96], 8),
    differs(['{{demo.saysEnglish}}', '{{demo.saysGerman}}'], [212, 12], 9),
    {
      ...{
        id: idOf(),
        area: 'skills',
        scope: 'project',
        state: 'differs',
        title: 'deploy',
        how: 'tell',
      },
      ...{ sides: deploy, without: lacking(deploy), files: ['SKILL.md'], safe: false, choice: true },
      ...{ by: byRule(deploy), likely: { side: 0, why: 'later' } },
    },
    {
      ...{ id: idOf(), area: 'servers', scope: 'user', state: 'differs', title: 'sentry' },
      ...{ sides: sentry, without: lacking(sentry), safe: false, choice: false },
      parts: [{ what: 'version', names: [] }],
    },
  ]
}
const proven = () => [
  differs(['{{demo.saysNpm}}', '{{demo.saysPnpm}}'], [212, 96], 3, 1),
  differs(['{{demo.saysNpmTest}}', '{{demo.saysPnpmTest}}'], [212, 96], 4, 1),
  differs(['{{demo.saysPort}} 3000', '{{demo.saysPort}} 5173'], [212, 96], 7, 1),
  differs(['{{demo.saysNode}} 20', '{{demo.saysNode}} 24'], [212, 96], 6, 1),
]
/** What only some of them have, in each direction. */
const missing = () => [
  said('{{demo.saysTexts}}', true, 212, 15),
  said('{{demo.saysParts}}', true, 212, 16),
  said('{{demo.saysEnv}}', false, 96, 12),
  skill('release-notes', false, 150),
  skill('add-product', true, 2),
  server('shop-db', 'opencode'),
]
/** The file of one client imports another one, which the others do not follow. */
function whole(): Gap {
  const side = {
    key: 'docs/style.md',
    clients: ['claude' as const],
    places: [{ file: 'docs/style.md' }],
  }
  return {
    ...{ id: idOf(), area: 'instructions', scope: 'project', state: 'unread', title: 'docs/style.md' },
    ...{ sides: [{ ...side, at: before(60) }], without: lacking([side]), whole: 14 },
    ...{ how: 'tell', safe: true, choice: false },
  }
}

/** The parts of a large shop. */
const names = (
  'checkout cart search login invoices mails reports uploads exports payments shipping stock coupons images ' +
  'webhooks billing alerts roles audit tags orders returns prices reviews wishlist profile address taxes ' +
  'banners menus filters sizes gifts vouchers stores pickup labels carriers refunds newsletter'
).split(' ')
const people = ['Mia', 'Jonas', 'Lan', 'Ali', 'Sofia']
/** Every part of the large project has instructions of its own, and nothing proves most of them. */
const parts = () =>
  names.flatMap((name, i): Gap[] => {
    const at = `packages/${name}/`,
      // Now one of the files is newer, and now the other.
      days: [number, number] = i % 3 ? [40 + i * 2, 5 + i] : [4 + i, 60 + i]
    const pair = (text: string, a: string | number, b: string | number, right?: 0 | 1) =>
      differs([`${name}: ${text} ${a}`, `${name}: ${text} ${b}`], days, 2 + (i % 5), right, at)
    return [
      pair('{{demo.saysPort}}', 3000 + i, 5170 + i, i % 2 ? 1 : undefined),
      pair('{{demo.saysAsk}}', people[i % 5]!, people[(i + 2) % 5]!),
      pair('{{demo.saysPage}}', i % 2 ? 20 : 25, i % 2 ? 50 : 100),
      pair('{{demo.saysLimit}}', '10 s', '30 s', 1),
      pair('{{demo.saysNode}}', 20, 24),
      ...(i % 2 ? [skill('test-' + name, i % 4 === 1, 9 + i * 3)] : []),
      ...(i % 5 ? [] : [server(name + '-db', i % 4 ? 'codex' : 'opencode')]),
    ]
  })

/** Titles that the memories of the other samples have, too. */
const usual = ['scroll', 'cursor', 'flags', 'phone', 'migrations', 'designs', 'small', 'checks']
const note = (title: string, i: number, clients: readonly Client[]): Memory => ({
  ...{ id: 'found' + ++made, place: '', kind: 'project', title, text: '', edits: true },
  ...{ clients: [clients[i % clients.length]!], hows: ['note'], at: before(1 + ((i * 13) % 170)) },
})
/** So many memories, each known to one client only. */
const notes = (count: number, clients: readonly Client[]) =>
  Array.from({ length: count }, (_, i) => {
    const area = names[i % names.length]!,
      topic = (Math.floor(i / names.length) + i * 7) % 12
    return note(
      i < usual.length ? `{{memoryText.${usual[i]}_}}` : `${area}: {{demo.note${topic}}}`,
      i,
      clients,
    )
  })
/** The Memory page has them already, because it shows folders without a project, too. */
const ofSite = ['launch', 'freeze', 'voice', 'pictures'].map((name, i) =>
  note(`{{memoryText.${name}_}}`, i, ['claude']),
)

const both: Sample['files'] = [
  { label: 'CLAUDE.md', clients: ['claude'], scope: 'project' },
  { label: 'AGENTS.md', clients: others, scope: 'project' },
]
const folder = (
  path: string,
  days: number,
  sessions: number,
  clients: Client[],
  same: number,
  gaps: Gap[],
  kept: Memory[],
  files = both,
): Sample => ({ path, used: before(days), sessions, clients, same, gaps, notes: kept, files })

/** Folders in which clients have worked, and that are no project yet. */
export const folders = [
  folder(
    '~/Projects/shop-web',
    0,
    102,
    [...clients],
    41,
    [...open(), ...proven(), ...missing(), whole()],
    notes(55, ['claude', 'codex']),
  ),
  folder(
    '~/Work/client-portal',
    1,
    1340,
    [...clients],
    1130,
    [...open(), ...proven(), ...missing(), whole(), ...parts()],
    notes(918, clients),
  ),
  folder(
    '~/Projects/marketing-site',
    2,
    68,
    ['claude'],
    2,
    [skill('publish-page', true, 20)],
    ofSite,
    [],
  ),
  folder(
    '~/Projects/design-kit',
    6,
    41,
    ['claude', 'codex'],
    11,
    [said('{{demo.saysParts}}', true, 60, 4), skill('check-colors', true, 6)],
    notes(9, ['claude', 'codex']),
  ),
  folder('~/Projects/booking-api', 9, 57, ['codex', 'claude'], 29, [], notes(7, ['codex'])),
  folder(
    '~/Projects/mobile-app',
    14,
    33,
    ['claude', 'codex'],
    18,
    missing().slice(0, 4),
    notes(10, ['claude']),
  ),
  folder('~/Projects/support-bot', 23, 12, ['opencode', 'claude'], 9, proven().slice(3), []),
  folder(
    '~/Projects/data-import',
    31,
    8,
    ['codex'],
    6,
    [said('{{demo.saysEnv}}', false, 96, 3)],
    notes(4, ['codex']),
    both.slice(1),
  ),
  folder(
    '~/Projects/docs-site',
    52,
    19,
    ['claude', 'codex'],
    14,
    proven().slice(1, 3),
    notes(6, ['claude']),
  ),
]
/** The sample does not look into a folder of the user, so any other one is empty. */
export const folderAt = (root: string) => folders.find((f) => f.path === root)
