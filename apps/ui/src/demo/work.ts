import type {
  ResultText,
  ResultSession,
  TeamQuestion,
  View,
  WorkAbout,
  WorkContext,
  WorkItem,
  WorkKind,
  WorkList,
  WorkMade,
} from '@fledgent/contracts'
import { AppError } from '@fledgent/i18n'
import picture from '../../../../engines/app/src/service/preview/picture.txt'
import pointing from '../../../../engines/app/src/service/preview/work.txt'
import first from './cut1.txt'
import second from './cut2.txt'
import { frame, samplePreview as results } from './preview'

const minute = 60000
/** A file of the sample with its content: a drawing, a clip in Base64, or a text. */
type Piece = { file: string; at: number; inside: string }

/** A night train that goes past a town. `late` is how far the night is, from 0 to 1. */
const train = (
  late: number,
  warm = 42,
) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 600" width="960" height="600">
<defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="hsl(228 48% ${26 - 14 * late}%)"/><stop offset="1" stop-color="hsl(${20 + 210 * late} 52% ${58 - 34 * late}%)"/></linearGradient></defs>
<rect width="960" height="600" fill="url(#s)"/><circle cx="${720 - 90 * late}" cy="${190 - 70 * late}" r="46" fill="hsl(${warm} 88% 84%)"/>
${[40, 150, 265, 400, 500, 640, 810].map((x, i) => `<circle cx="${x}" cy="${50 + ((i * 67) % 130)}" r="${1.5 + (i % 3)}" fill="#fff" opacity="${0.25 + 0.6 * late}"/>`).join('')}
<path d="M0 410 150 290l110 90 130-150 190 190 130-110 250 160v130H0z" fill="hsl(232 34% ${24 - 9 * late}%)"/>
<rect y="450" width="960" height="150" fill="hsl(230 30% ${15 - 5 * late}%)"/><rect y="506" width="960" height="5" fill="#8d8698"/>
<g fill="hsl(${8 + 190 * late} 46% ${38 - 10 * late}%)"><path d="M70 420h590q90 0 130 82H70z"/></g>
${[100, 200, 300, 400, 500].map((x) => `<rect x="${x}" y="438" width="66" height="34" rx="6" fill="hsl(${warm} 96% 74%)"/>`).join('')}
<path d="M612 438h44q40 0 68 34H612z" fill="hsl(${warm} 96% 82%)"/><path d="M786 498 960 468v60z" fill="hsl(${warm} 96% 80%)" opacity="${0.25 + 0.3 * late}"/></svg>`
const ticket = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 320" width="640" height="320"><rect width="640" height="320" fill="#20263f"/><path d="M60 60h520v60a40 40 0 0 0 0 80v60H60v-60a40 40 0 0 0 0-80z" fill="#f4e6c6"/><path d="M430 72v176" stroke="#b59a63" stroke-width="4" stroke-dasharray="10 10"/><path d="M110 190h180q40 0 60 34H110z" fill="#b3472f"/><circle cx="505" cy="160" r="40" fill="none" stroke="#b3472f" stroke-width="8"/></svg>`
const letter = [
  '{{demo.letterTitle}}',
  '{{demo.letterOne}}',
  '{{demo.letterRefrain}}',
  '{{demo.letterTwo}}',
  '{{demo.letterRefrain}}',
]
const write = (...lines: string[]) => '# ' + lines.join('\n\n') + '\n'

const began = Date.now()
const ago = (file: string, minutes: number, inside: string): Piece => ({
  ...{ file, inside, at: began - minutes * minute },
})
const samples: Record<WorkKind, () => Piece[]> = {
  picture: () => [
    ago('posters/night-passage.svg', 190, train(0.1)),
    ago('posters/night-passage-v2.svg', 42, train(0.65)),
    ago('posters/ticket.svg', 260, ticket),
  ],
  video: () => [
    ago('cuts/harbor.webm', 150, first.trim()),
    ago('cuts/harbor-v2.webm', 31, second.trim()),
  ],
  text: () => [
    ago('chapters/island-letters.md', 300, write(...letter.with(1, '{{demo.letterBefore}}'))),
    ago('chapters/island-letters-v2.md', 25, write(...letter)),
    ago('notes/characters.md', 900, write('{{demo.peopleTitle}}', '{{demo.peopleLine}}')),
  ],
}
const made = new Map<string, Piece[]>()
const approved = new Map<string, { file: string; at: number }>()
function piecesOf(project: string, kind: WorkKind) {
  const key = project + ' ' + kind
  let list = made.get(key)
  if (!list) made.set(key, (list = samples[kind]()))
  return list
}
const all = (project: string) =>
  [...made].flatMap(([key, x]) => (key.startsWith(project + ' ') ? x : []))
const stampOf = (x: Piece) => `${x.at}-${x.inside.length}`
/** Like `name_of` in engines/app/src/service/work.rs */
function nameOf(file: string) {
  const [, base = '', n, end = ''] = /^(.+?)(?:-v(\d+))?\.(\w+)$/.exec(file)!
  return { key: `${base}.${end}`, base, n: Number(n ?? 1), end }
}
function itemsOf(project: string, kind: WorkKind): WorkItem[] {
  const items = new Map<string, WorkItem>()
  for (const x of piecesOf(project, kind)) {
    const { key, base, n } = nameOf(x.file)
    const item = items.get(key) ?? { key, name: base.split('/').at(-1)!, versions: [] }
    item.versions.push({ file: x.file, n, at: x.at, size: x.inside.length, stamp: stampOf(x) })
    items.set(key, item)
  }
  for (const item of items.values()) {
    item.versions.sort((a, b) => a.n - b.n)
    const yes = approved.get(project + ' ' + item.key)
    if (yes) item.approved = { ...yes, same: true }
  }
  const last = (x: WorkItem) => Math.max(...x.versions.map((v) => v.at))
  return [...items.values()].sort((a, b) => last(b) - last(a))
}
function nextOf(project: string, kind: WorkKind, file: string) {
  const { key, base, end } = nameOf(file)
  const numbers = piecesOf(project, kind).map((x) => nameOf(x.file))
  return `${base}-v${Math.max(...numbers.filter((x) => x.key === key).map((x) => x.n)) + 1}.${end}`
}

/** The pictures, videos and texts of the sample. Nothing of it is a file. */
export const sampleWork = {
  look: async (project: string, kind: WorkKind): Promise<WorkList> => ({
    ...{ items: itemsOf(project, kind), more: 0 },
  }),
  async approve(
    project: string,
    r: { kind: WorkKind; item: string; file: string; stamp: string; on: boolean },
  ) {
    const key = project + ' ' + r.item
    if (r.on) approved.set(key, { file: r.file, at: Date.now() })
    else approved.delete(key)
    return itemsOf(project, r.kind).find((x) => x.key === r.item)!
  },
  async back(): Promise<string> {
    throw new AppError('workNotKept')
  },
}

/** Only somebody who asks for a change gets a new version. */
const asks = (text: string) => /\?\s*$/.test(text)
export const sampleAbout = (project: string, work: WorkContext): WorkAbout => {
  const kind = (['picture', 'video', 'text'] as const).find((kind) =>
    piecesOf(project, kind).some((x) => x.file === work.file),
  )!
  return { ...work, kind, next: nextOf(project, kind, work.file) }
}
export const sampleSays = (round: TeamQuestion) =>
  asks(round.text) ? ('demo.workAnswer' as const) : (`demo.workDone_${round.work!.kind}` as const)
/** The version that comes of a message, once its answer is there. */
export function sampleMade(project: string, round: TeamQuestion): WorkMade[] | undefined {
  const { work } = round
  if (!work || asks(round.text)) return
  const list = piecesOf(project, work.kind),
    from = list.find((x) => x.file === work.file)
  if (!from) return
  const n = list.length
  const inside =
    work.kind === 'picture'
      ? from.inside.includes('M430 72')
        ? ticket.replace('#f4e6c6', '#dfe9f2')
        : train(Math.min(1, 0.45 + 0.18 * n), 34 + n * 4)
      : work.kind === 'video'
        ? from.inside === first.trim()
          ? second.trim()
          : first.trim()
        : work.place?.kind === 'text' && from.inside.includes('{{demo.letterRefrain}}')
          ? from.inside.replace(
              /\{\{demo\.letterRefrain\}\}(?![\s\S]*\{\{demo\.letterRefrain\}\})/,
              '{{demo.letterNew}}',
            )
          : from.inside.trimEnd() + '\n\n{{demo.letterNew}}\n'
  const next: Piece = { file: work.next, at: Date.now(), inside }
  list.push(next)
  return [{ file: next.file, stamp: stampOf(next) }]
}

const dark =
  'body{margin:0;background:#14171a;color:#e6ecea;font:15px/1.7 system-ui}@media(prefers-color-scheme:light){body{background:#fafbfb;color:#1d2020}}'
const script = `<script>${pointing}</script>`
function pageOf({ file, inside }: Piece) {
  if (file.endsWith('.webm'))
    return frame(
      dark +
        'body{display:grid;height:100vh;place-items:center}video{max-width:100%;max-height:100vh;width:100%}',
      `<video controls src="data:video/webm;base64,${inside}"></video>${script}`,
    )
  const drawn = picture
    .replace('{{src}}', 'data:image/svg+xml,' + encodeURIComponent(inside))
    .replace('{{name}}', file.split('/').at(-1)!)
  return frame(dark, drawn + script)
}
export const samplePreview = {
  ...results,
  read: async (id: string, path: string): Promise<ResultText> => {
    const own = all(id).find((x) => x.file === path)
    return own ? { text: own.inside, cut: false } : results.read(id, path)
  },
  async open(id: string, path: string, _locale?: string, _generated?: ResultSession, _work?: boolean) {
    const own = all(id).find((x) => x.file === path)
    return own ? { url: 'about:srcdoc', page: pageOf(own) } : results.open(id, path)
  },
}

/** With `#types` in its address, the sample also has a project of each type that works on something. */
export const sampleTypes: [name: string, mode: NonNullable<View['mode']>][] =
  (globalThis.location?.hash ?? '') === '#types'
    ? [
        ['tidepool', 'software'],
        ['night-passage', 'images'],
        ['harbor-cut', 'video'],
        ['island-letters', 'writing'],
      ]
    : []
