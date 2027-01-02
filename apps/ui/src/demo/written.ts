import type { FilePlace, FilePlan, FileReason, FilesLook, View, WrittenFiles } from '@fledgent/contracts'
import { createTranslator, matchLocale } from '@fledgent/i18n'
import type { FilesAct } from '../services/api'
import { gitAlone } from '../features/tasks/location'
import { localizeSample } from './localize'

type Own = Pick<WrittenFiles, 'both' | 'keys' | 'edits'> & {
  place: FilePlace
  /** The whole folder, or one file, with why it is not as Fledgent has written it. */
  wrong: WrittenFiles['differences']
  /** The user has shared these. */
  shared: Set<string>
  /** Changes with everything that is done. */
  mark: number
}
const all = new Map<string, Own>()
const first: Record<string, FilePlace> = { 'demo-0': 'project', 'demo-1': 'ignored' }
const min = 60000,
  now = Date.now()

/** With `#files` behind the address, the sample has a project for each state of its files. */
export const sampleStates = (
  (globalThis.location?.hash ?? '') === '#files'
    ? ([
        'every-state',
        'many-changes',
        'folder-away',
        'folder-gone',
        'no-access',
        'left-open',
        'disk-full',
      ] as const)
    : []
) as readonly string[]
const folders: Record<string, FileReason> = {
  'folder-away': 'away',
  'folder-gone': 'missing',
  'no-access': 'denied',
  'left-open': 'open',
  'disk-full': 'full',
}
const skillFile = (name: string) => `skills/${name}/SKILL.md`
const clash = (file: string, ours = 42, theirs = 6) => ({
  ...{ file, oursAt: now - ours * min, theirsAt: now - theirs * min },
  parts: [
    {
      part: 'text',
      before: '{{demo.fileBefore}}',
      ours: '{{demo.fileHere}}',
      theirs: '{{demo.fileThere}}',
    },
  ],
})
/** Each of these files has a state of its own. */
const single: [file: string, why: FileReason, line: number][] = [
  ['instructions.md', 'both', 0],
  [skillFile('release'), 'head', 3],
  [skillFile('check-scroll'), 'held', 0],
  [skillFile('write-migration'), 'link', 0],
  [skillFile('deploy'), 'key', 14],
  ['project.json', 'newer', 0],
]
function begin(name: string): Partial<Own> {
  const whole = folders[name]
  if (whole) return { wrong: [{ file: '', line: 0, why: whole }] }
  if (name === 'many-changes') {
    const files = [...Array(38).keys()].map((i) => skillFile('step-' + String(i + 1).padStart(2, '0')))
    return {
      wrong: files.map((file) => ({ file, line: 0, why: 'both' })),
      both: files.map((file, i) => clash(file, (i + 3) * 31, (((i * 7) % 11) + 1) * 29)),
    }
  }
  if (name !== 'every-state') return {}
  return {
    wrong: single.map(([file, why, line]) => ({ file, why, line })),
    both: [clash('instructions.md')],
    keys: [{ file: skillFile('deploy'), line: 14, hint: 'sk-l…', id: 'k1' }],
    edits: [
      {
        ...{ file: 'rules.md', at: now - 2 * min },
        ...{ less: ['{{demo.fileWas}}'], more: ['{{demo.fileNow}}', '{{demo.fileNew}}'] },
      },
    ],
  }
}
function own(a: View) {
  const old = all.get(a.id)
  if (old) return old
  const made: Own = {
    place:
      first[a.id] ??
      (a.name === 'left-open' ? 'ignored' : sampleStates.includes(a.name) ? 'project' : 'managed'),
    ...{ wrong: [], shared: new Set(), mark: 0 },
    ...begin(a.name),
  }
  all.set(a.id, made)
  return made
}
export function placeSample(a: View, place: FilePlace) {
  own(a).place = place
}

/** What Fledgent has found out by itself, and the user has not written. */
function learnedOf({ policy }: View) {
  const own = (x: { source?: string; origin?: string }) => x.source === 'history' || x.origin === 'sleep'
  return [
    ...policy.rules.filter(own).map((r) => ({ file: 'rules.md', text: r.text })),
    ...(policy.skills ?? []).filter(own).map((s) => ({ file: skillFile(s.name), text: s.name })),
  ]
}
function filesOf(a: View, { place, wrong, shared }: Own) {
  const stays = learnedOf(a).filter((x) => place === 'project' && !shared.has(x.text)),
    here = (text: string) => stays.some((x) => x.text === text)
  const { instructions, rules, skills = [] } = a.policy
  const count = rules.filter((r) => !here(r.text)).length
  const list = [
    ...(instructions ? [{ file: 'instructions.md', count: instructions.split('\n').length }] : []),
    ...(count ? [{ file: 'rules.md', count }] : []),
    ...skills.filter((s) => !here(s.name)).map((s) => ({ file: skillFile(s.name), count: 1 })),
    { file: 'project.json', count: 1 },
  ]
  // The states have files that the rest of the sample knows nothing about.
  const more = [
    ...wrong,
    ...(sampleStates.includes(a.name)
      ? [{ file: 'instructions.md' }, { file: 'rules.md' }, { file: skillFile('release') }]
      : []),
  ].filter(({ file }, i, all) => file && ![...list, ...all.slice(0, i)].some((x) => x.file === file))
  return {
    stays,
    files: [...list, ...more.map(({ file }) => ({ file, count: file === 'rules.md' ? 3 : 1 }))],
  }
}
const inWords = <T>(value: T) =>
  localizeSample(value, createTranslator(matchLocale([document.documentElement.lang])))

/** What the list of projects says about them. */
export function briefOf(a: View): NonNullable<View['files']> {
  const { place, wrong, mark } = own(a),
    quiet: FileReason[] = ['held', 'busy', 'away', 'added']
  return { place, check: wrong.filter((x) => !quiet.includes(x.why)).length, mark: String(mark) }
}
export function writtenOf(a: View, ask: FilesAct): WrittenFiles {
  const x = own(a),
    { act } = ask
  const settle = (which?: string[]) => {
    const gone = (file: string) => !which || which.includes(file)
    x.wrong = x.wrong.filter((d) => !gone(d.file))
    x.both = x.both?.filter((d) => !gone(d.file))
    x.keys = x.keys?.filter((d) => !gone(d.file))
  }
  if (act && act !== 'folder') x.mark++
  if (act === 'restore') settle(ask.files)
  if (act === 'decide') settle(ask.files ?? x.both?.map((b) => b.file))
  if (act === 'allow') settle(x.keys?.map((k) => k.file))
  if (act === 'undo') x.edits = x.edits?.filter((e) => !ask.files.includes(e.file))
  if (act === 'share')
    for (const { text } of learnedOf(a))
      if (!ask.files || ask.files.includes(inWords(text))) x.shared.add(text)
  if (act === 'move') {
    x.place = ask.to
    settle()
  }
  const { stays, files } = filesOf(a, x),
    { place, wrong, both, keys, edits } = x
  return inWords({
    ...{ files: place, all: files, differences: wrong, both, keys, edits },
    folder: place === 'managed' ? `~/.fledgent/projects/${a.id}/files` : a.root + '/.fledgent',
    learned: stays.length ? stays : undefined,
  })
}
export function planOf(a: View, to: FilePlace): FilePlan {
  const x = { ...own(a), place: to },
    { stays, files } = filesOf(a, x)
  return {
    ...{ folder: to === 'managed' ? '~/.fledgent' : a.root + '/.fledgent', there: [], keys: [] },
    ...{ files: files.map((f) => f.file), controls: gitAlone, learned: stays.length },
  }
}
/** Somebody has shared what they know about this folder. */
const shared = '~/Projects/marketing-site'
export function lookOf(root: string): FilesLook {
  if (root !== shared) return { controls: gitAlone }
  return inWords({
    controls: gitAlone,
    brings: {
      ...{ rules: 3, skills: 1 },
      files: [
        { file: 'instructions.md', text: '{{demo.fileHere}}\n' },
        { file: 'rules.md', text: '- {{demo.fileNow}}\n- {{demo.fileNew}}\n- {{demo.rulePnpm}}\n' },
        {
          file: skillFile('release'),
          text: '---\nname: release\ndescription: {{demo.fileSkill}}\n---\n\n- {{demo.fileNow}}\n',
        },
      ],
    },
  })
}
