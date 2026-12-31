import {
  fold,
  marksIn,
  wordsOf,
  type FindAsk,
  type FoundFile,
  type FoundFiles,
  type MatchedFolder,
  type FoundLines,
  type Result,
} from '@fledgent/contracts'
import { namesWith } from '../lib/namesWith'
import { code } from './preview'

const minute = 60000
const born = Date.now()
const file = (path: string, kind: Result['kind'], ago: number, project = 'demo-0') => ({
  ...{ project, path, kind, size: code[path]?.length ?? 2400, at: born - ago * minute },
})
/** Some files of the sample projects. Those with a text can also be found by it. */
const files = [
  file('src/api/projects.ts', 'code', 2),
  file('site/src/basket.ts', 'code', 3),
  file('site/index.html', 'page', 4),
  file('site/styles.css', 'code', 5),
  file('src/pages/ProjectList.tsx', 'code', 9),
  file('docs/launch-plan.md', 'text', 38),
  file('src/api/client.ts', 'code', 64),
  file('handout/menu.docx', 'file', 95),
  file('src/pages/SearchPage.tsx', 'code', 260),
  file('src/lib/session.ts', 'code', 900),
  file('src/payments/refund.ts', 'code', 30, 'demo-1'),
  file('src/payments/money.ts', 'code', 2100, 'demo-1'),
]

type Asked = Omit<Extract<FindAsk, { op: 'findFiles' }>, 'op'>
const inProject = ({ project }: Asked) =>
  files.filter((x) => !project || x.project === project).sort((a, b) => b.at - a.at)

/** The search of the sample. It has no program for it, so short forms and typos find nothing. */
export const sampleFinder = {
  // The standalone HTML has no native bridge. Match literal terms against the sample only.
  async running({ text, nodes }: Omit<Extract<FindAsk, { op: 'findRunning' }>, 'op'>) {
    const words = fold(text).replaceAll('\\', '/').trim().split(/\s+/)
    const direct = nodes.map(({ fields }) =>
      words.map((word) => {
        const at = word.indexOf(':')
        const key = at > 1 ? word.slice(0, at) : ''
        const part = key ? word.slice(at + 1) : word
        return (
          !!part &&
          Object.entries(fields).some(([name, value]) => {
            if (key && key !== name && !(key === 'path' && name === 'file')) return false
            if (/^\d+$/.test(part)) return value.split(/\D+/).includes(part)
            return fold(value).replaceAll('\\', '/').includes(part)
          })
        )
      }),
    )
    const all = nodes.map(({ parents }, i) =>
      direct[i].every((yes, w) => yes || parents?.some((p) => direct[p][w])),
    )
    return nodes.flatMap(({ parents }, i) => (all[i] && !parents?.some((p) => all[p]) ? [i] : []))
  },
  names: async ({ text, names, count }: Omit<Extract<FindAsk, { op: 'findNames' }>, 'op'>) =>
    namesWith(text, names, count),
  async files(q: Asked): Promise<FoundFiles> {
    const all = inProject(q),
      row = (x: (typeof files)[number], score = 0): FoundFile => ({
        ...{ ...x, score, marks: marksIn(x.path, wordsOf(q.text)) },
      })
    const dirs = new Map<string, MatchedFolder>()
    const text = q.text.replaceAll('\\', '/').replace(/\/+$/, '')
    for (const x of all) {
      for (let i = x.path.indexOf('/'); i !== -1; i = x.path.indexOf('/', i + 1)) {
        const path = x.path.slice(0, i)
        const key = x.project + '/' + path
        if (!dirs.has(key))
          dirs.set(key, {
            ...x,
            path,
            size: 0,
            kind: 'folder',
            score: 0,
            marks: marksIn(path, wordsOf(text)),
          })
      }
    }
    const folders = [...dirs.values()]
    const matches = text
      ? namesWith(
          text,
          folders.map((x) => ({
            text: x.path.split('/').at(-1)!,
            note: x.path,
          })),
          q.count,
        ).map(({ at, score }) => ({ ...folders[at], score }))
      : folders
    const names = all.map(({ path }) => {
      const name = path.split('/').at(-1)!
      return { text: name, note: path }
    })
    const list = q.text.trim()
      ? namesWith(q.text, names, q.count).map(({ at, score }) => row(all[at]!, score))
      : all.map((x) => row(x))
    return {
      folders: { list: matches.slice(0, q.count), total: matches.length },
      list: list.slice(0, q.count).map((x) => ({ ...x, like: 0 })),
      ...{ total: list.length, reading: false },
    }
  },
  async lines(q: Asked): Promise<FoundLines> {
    const words = wordsOf(q.text)
    const list = inProject(q).flatMap((x) => {
      const lines = (code[x.path] ?? '').split('\n').flatMap((text, i) => {
        const all = fold(text)
        return words.every((w) => all.includes(w))
          ? [{ line: i + 1, text: text.trim(), marks: marksIn(text.trim(), words) }]
          : []
      })
      return lines.length ? [{ ...x, score: 0, marks: [], count: lines.length, places: lines }] : []
    })
    return { list: list.slice(0, q.count), total: list.length, reading: false, cut: false }
  },
}
