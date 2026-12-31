import {
  modelEnds,
  type AgentTerminal,
  type Result,
  type ResultKind,
  type Results,
  type Site,
} from '@fledgent/contracts'
import type { Format, Translator } from '@fledgent/i18n'
import {
  AppWindow,
  Box,
  Clapperboard,
  File,
  FileCode,
  FileText,
  Image,
  Images,
  LetterText,
  Music,
  type LucideIcon,
} from 'lucide-react'
import { demo } from '../../services/api'

export const icons: Record<ResultKind, LucideIcon> = {
  page: AppWindow,
  pictures: Images,
  picture: Image,
  video: Clapperboard,
  sound: Music,
  pdf: FileText,
  model: Box,
  text: LetterText,
  code: FileCode,
  file: File,
}
/** The groups that the list can be narrowed to. A folder of pictures belongs to the pictures. */
export const kinds = [
  'page',
  'picture',
  'video',
  'sound',
  'pdf',
  'model',
  'text',
  'code',
  'file',
] as const
export type Kind = (typeof kinds)[number]
export const groupOf = (x: Result): Kind => (x.kind === 'pictures' ? 'picture' : x.kind)

/** What the page shows: a file by its path, or the website that the project starts itself. */
export const website = ':site'
/** Fledgent can show these. The computer has a program for the others. */
export const canShow = (x: Result) =>
  x.kind === 'model' ? !demo && modelEnds.includes(endOf(x.path)) : x.kind !== 'file'
/** A rendered view is available in addition to any source. */
export const canPreview = (x: Result) => x.kind !== 'code' && canShow(x)

const endOf = (path: string) => path.split('.').at(-1)!.toLowerCase()
export const fileOf = (path: string) => path.split('/').at(-1) ?? path
export const fileSize = (fmt: Format, bytes: number) =>
  bytes < 1000 ? fmt.number(bytes) + ' B' : bytes < 1e6 ? fmt.kilobytes(bytes) : fmt.bytes(bytes)
export const folderOf = (path: string) => path.split('/').slice(0, -1).join('/')
export const nameOf = (x: Result, t: Translator) =>
  x.generated ? t('preview.generated') : x.title || fileOf(x.path) || t('preview.projectFolder')
export const commandOf = (site: Site) => `${site.manager} run ${site.script}`

/** What is worth to be seen first: the website, then the newest page, then what is new. */
export function firstOf({ files, site }: Results) {
  if (site) return website
  return (files.find((x) => x.kind === 'page') ?? files.find(canShow) ?? files[0])?.path
}

/** `least` is the smallest scale that can still be read. In a low window the device gets shorter. */
export const screens = {
  desktop: { width: 1280 },
  tablet: { width: 820, height: 1180, least: 0.55 },
  phone: { width: 390, height: 844, least: 0.8 },
} as const
export type Device = keyof typeof screens

/** A place on a page that the user has chosen, and what is wanted there. */
export type Mark = { n: number; selector: string; tag: string; text: string; note: string }

/** The sessions that can hear a request about the results of an agent. */
export const listeners = (list: AgentTerminal[], agent: string) =>
  list.filter((x) => x.agent === agent && !x.ended && !x.run)

/** The request in the words of the user, with the places and the size they saw it in. */
export function requestText(
  t: Translator,
  what: string,
  { note, marks, width }: { note: string; marks: Mark[]; width?: number },
) {
  const lines = [t('preview.askIn', { what }) + (width ? ' ' + t('preview.askWidth', { width }) : '')]
  if (note.trim()) lines.push('', note.trim())
  if (marks.length) lines.push('')
  for (const { n, selector, text, note } of marks)
    lines.push(
      `${n}. \`${selector}\`${text ? ` “${text}”` : ''}: ${note.trim() || t('preview.askHere')}`,
    )
  return [...lines, '', t('preview.askLive')].join('\n')
}
export const troubleText = (t: Translator, what: string, troubles: string[]) =>
  [
    t('preview.askTrouble', { what }),
    '',
    ...troubles.map((x) => '- ' + x),
    '',
    t('preview.askLive'),
  ].join('\n')
