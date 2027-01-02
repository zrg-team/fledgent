import {
  reviewScript,
  type ProjectFile,
  type FileAction,
  type FileMarks,
  type Result,
  type Results,
  type ResultSession,
  type ResultText,
} from '@fledgent/contracts'

import { AppError } from '@fledgent/i18n'
import picture from '../../../../engines/app/src/service/preview/picture.txt'

const minute = 60000
const born = Date.now()
const result = (path: string, kind: Result['kind'], ago: number, size: number, more = {}): Result => ({
  ...{ path, kind, size, at: born - ago * minute },
  ...more,
})
const files = [
  result('site/index.html', 'page', 4, 9200, { title: '{{demo.siteTitle}}' }),
  result('site/icons', 'pictures', 12, 41000, { count: 8 }),
  result('docs/launch-plan.md', 'text', 38, 5100),
  result('handout/menu.docx', 'file', 95, 88000),
]
/** What one session of the sample has made. */
const own = [
  files[0]!,
  result('site/icons/loaf.svg', 'picture', 12, 4200),
  result('site/src/basket.ts', 'code', 3, 640),
  result('site/styles.css', 'code', 5, 2100),
].map((file) => ({ ...file, external: true }))
/** What is in the code files of the sample. The search looks through it as well. */
export const code: Record<string, string> = {
  'src/api/client.ts': `/** Every request of the app goes through here. */
export async function get<T>(path: string): Promise<T> {
  const reply = await fetch('/api' + path)
  if (!reply.ok) throw new Error(reply.statusText)
  return reply.json()
}
`,
  'src/api/projects.ts': `import { get } from './client'

export type Project = { id: string; name: string; status: 'draft' | 'active' }

/** One page of the project list. */
export async function listProjects(page = 1) {
  return get<Project[]>('/projects?page=' + page)
}

/** The search asks for every project. */
export const allProjects = () => get<Project[]>('/projects')
`,
  'src/pages/ProjectList.tsx': `import { useEffect, useState } from 'react'
import { listProjects, type Project } from '../api/projects'

/** The project list. It keeps its place when the user comes back. */
export function ProjectList() {
  const [projects, show] = useState<Project[]>([])
  useEffect(() => void listProjects().then(show), [])
  return projects.map((p) => <a key={p.id}>{p.name}</a>)
}
`,
  'src/pages/SearchPage.tsx': `import { allProjects } from '../api/projects'

/** Finds a project by its name. */
export async function search(text: string) {
  return (await allProjects()).filter((p) => p.name.includes(text))
}
`,
  'src/lib/session.ts': `/** Nobody has to sign in again within this time. */
const days = 30

export const expires = () => Date.now() + days * 86_400_000
`,
  'src/payments/refund.ts': `import { inCents } from './money'

/** Gives money back, once for each payment. */
export async function refund(payment: string, amount: number) {
  return { payment, cents: inCents(amount) }
}
`,
  'src/payments/money.ts': `/** Amounts are counted in cents, so that nothing is lost. */
export const inCents = (amount: number) => Math.round(amount * 100)
`,
  'site/src/basket.ts': `import { money } from './money'

/** One kind of bread in the basket. */
export type Item = { name: string; price: number; count: number }

// From this sum on, the delivery is free.
const free = 25
const delivery = 3.5

export function total(items: Item[]) {
  const sum = items.reduce((all, x) => all + x.price * x.count, 0)
  return sum >= free || !items.length ? sum : sum + delivery
}

export function label(items: Item[]) {
  return items.length ? \`Order for \${money(total(items))}\` : 'Your basket is empty'
}
`,
  'site/styles.css': `/* The colors of the crust */
:root {
  --crust: #b4472a;
  --flour: #fbf5ea;
}
body {
  margin: 0;
  background: var(--flour);
  font: 17px/1.6 Georgia, serif;
}
`,
}
export const frame = (head: string, body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><script>${reviewScript}</script><style>${head}</style></head><body>${body}</body></html>`
const loaf = (hue: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><ellipse cx="60" cy="66" rx="50" ry="8" fill="#0002"/><path d="M10 48c0-22 24-34 50-34s50 12 50 34c0 12-10 18-20 18H30c-10 0-20-6-20-18z" fill="hsl(${hue} 58% 52%)"/><path d="M34 26l12 22M56 22l12 24M78 26l12 20" stroke="hsl(${hue} 70% 82%)" stroke-width="5" stroke-linecap="round"/></svg>`
const site = frame(
  `*{box-sizing:border-box;margin:0}body{background:#fbf5ea;color:#2c2118;font:17px/1.6 Georgia,serif}
  nav{display:flex;gap:28px;align-items:center;padding:24px 6vw;font:600 15px system-ui}nav b{margin-right:auto;font:700 21px Georgia}
  header{display:grid;grid-template-columns:1.1fr 1fr;gap:5vw;align-items:center;padding:5vh 6vw 8vh}h1{font-size:clamp(38px,5.4vw,76px);line-height:1.05;letter-spacing:-.02em}
  header p{max-width:30em;margin:22px 0 30px;font-size:19px;color:#6b5847}.go{display:inline-block;padding:14px 26px;border-radius:99px;background:#b4472a;color:#fff;font:600 16px system-ui}
  .big{padding:7%;border-radius:32px;background:#f0dfc2}section{display:grid;grid-template-columns:repeat(3,1fr);gap:22px;padding:0 6vw 9vh}
  article{padding:24px;border-radius:22px;background:#fff;box-shadow:0 1px 0 #0001}article h2{margin-top:12px;font-size:21px}article p{color:#6b5847;font:15px/1.5 system-ui}
  @media(max-width:700px){header,section{grid-template-columns:1fr}nav span{display:none}}`,
  `<nav><b>{{demo.siteName}}</b><span>{{demo.siteMenu}}</span><span>{{demo.siteHours}}</span></nav>
  <header><div><h1>{{demo.siteHead}}</h1><p>{{demo.siteLine}}</p><a class="go">{{demo.siteButton}}</a></div><div class="big">${loaf(28)}</div></header>
  <section>${[28, 18, 38].map((hue, i) => `<article>${loaf(hue)}<h2>{{demo.siteBread${i + 1}}}</h2><p>{{demo.siteAbout${i + 1}}}</p></article>`).join('')}</section>`,
)
// Like packages/service/preview/viewer.ts
const plain =
  'body{margin:0;padding:34px;background:#14171a;color:#e6ecea;font:15px/1.7 system-ui}@media(prefers-color-scheme:light){body{background:#fafbfb;color:#1d2020}}'
const sourceOf = (path: string) => (path === 'site/icons/loaf.svg' ? loaf(28) : code[path])
const pages: Record<string, string> = {
  'site/index.html': site,
  'site/icons/loaf.svg': frame(plain, loaf(28)),
  'site/icons': frame(
    plain + 'main{display:grid;grid-template-columns:repeat(4,1fr);gap:22px}',
    `<main>${[10, 22, 34, 46, 58, 70, 82, 94].map(loaf).join('')}</main>`,
  ),
  'docs/launch-plan.md': frame(
    plain + 'main{max-width:680px;margin:auto}',
    '<main><h1>{{demo.planTitle}}</h1><p>{{demo.planLine}}</p><ul><li>{{demo.planOne}}</li><li>{{demo.planTwo}}</li></ul></main>',
  ),
}

/** The results of the sample. Nothing is read or started for them. */
export const samplePreview = {
  list: async (_: string, session?: ResultSession): Promise<Results> => ({
    ...{ files: session ? own : files, more: 0, site: null },
  }),
  read: async (id: string, path: string): Promise<ResultText> => ({
    text: edits.get(id + '/' + path) ?? sourceOf(path) ?? '',
    cut: false,
  }),
  open: async (id: string, path: string) => ({
    url: 'about:srcdoc',
    page:
      path === 'site/icons'
        ? frame(
            plain +
              '.many{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:12px}.many img{width:100%}.many figure{margin:0}',
            '<div class="many">' +
              [10, 22, 34, 46, 58, 70, 82, 94]
                .map(
                  (hue, i) =>
                    '<figure><button><img alt="" src="data:image/svg+xml,' +
                    encodeURIComponent(loaf(hue)) +
                    '"><span>loaf-' +
                    (i + 1) +
                    '.svg</span></button></figure>',
                )
                .join('') +
              '</div>' +
              picture.replace('src="{{src}}" ', '').replace('{{name}}', ''),
          )
        : path === 'site/icons/loaf.svg'
          ? frame(
              plain,
              picture
                .replace(
                  '{{src}}',
                  'data:image/svg+xml,' + encodeURIComponent(edits.get(id + '/' + path) ?? loaf(28)),
                )
                .replace('{{name}}', 'loaf.svg'),
            )
          : (edits.get(id + '/' + path) ?? pages[path] ?? ''),
  }),
  still: async (_: string, path: string) => ({ url: null, page: pages[path] }),
  run: async () => null,
  stop: async () => null,
  show: async () => null,
}

/** The demo keeps edits in this window only. */
const entries = new Map([...files, ...own].filter((x) => x.kind !== 'pictures').map((x) => [x.path, x]))
for (const path of Object.keys(code)) entries.set(path, result(path, 'code', 1, code[path].length))
const edits = new Map<string, string>()
const directories = new Set<string>()
for (const key of entries.keys()) {
  for (let i = key.indexOf('/'); i >= 0; i = key.indexOf('/', i + 1)) directories.add(key.slice(0, i))
}
entries.set('.gitignore', result('.gitignore', 'code', 3, 6))
entries.set('.cache/log.txt', result('.cache/log.txt', 'code', 2, 0))
directories.add('.cache')
const sampleText = new Map([
  ['.gitignore', '.cache/'],
  ['.cache/log.txt', ''],
])
export const sampleFiles = {
  async status(): Promise<FileMarks> {
    return [
      ['.cache', 'ignored'],
      ['site/styles.css', 'modified'],
      ['src/api/client.ts', 'added'],
      ['docs/launch-plan.md', 'untracked'],
    ]
  },
  async manage(id: string, action: FileAction, path: string, target?: string) {
    if (action === 'reveal') return path
    const dest = target ?? path
    if (action !== 'trash' && (entries.has(dest) || directories.has(dest)))
      throw new AppError('fileExists')
    if (action === 'newFolder') directories.add(dest)
    else if (action === 'newFile') {
      entries.set(dest, result(dest, 'code', 0, 0))
      sampleText.set(dest, '')
    } else {
      const affected = (key: string) => key === path || key.startsWith(path + '/')
      for (const key of [...directories].filter(affected)) {
        if (action !== 'trash') directories.add(dest + key.slice(path.length))
        if (action !== 'copy') directories.delete(key)
      }
      for (const key of [...entries.keys()].filter(affected)) {
        if (action !== 'trash') {
          const next = dest + key.slice(path.length)
          const text = edits.get(id + '/' + key) ?? sampleText.get(key) ?? sourceOf(key) ?? pages[key]
          entries.set(next, result(next, text === undefined ? 'file' : 'code', 0, text?.length ?? 0))
          if (text !== undefined) sampleText.set(next, text)
        }
        if (action !== 'copy') {
          entries.delete(key)
          sampleText.delete(key)
          edits.delete(id + '/' + key)
        }
      }
    }
    return dest
  },
  async list(_: string, path: string, from = 0, around?: string) {
    const folders = new Set<string>(),
      names: string[] = []
    const prefix = path ? path + '/' : ''
    for (const folder of directories) {
      if (folder.startsWith(prefix) && !folder.slice(prefix.length).includes('/'))
        folders.add(folder.slice(prefix.length))
    }
    for (const key of entries.keys()) {
      if (!key.startsWith(prefix)) continue
      const [name, child] = key.slice(prefix.length).split('/')
      if (child) folders.add(name)
      else names.push(name)
    }
    const all = [...Array.from(folders).sort(), ...names.sort()]
    return {
      stamp: '',
      total: all.length,
      folders: folders.size,
      from,
      names: all.slice(from),
      index: around && all.includes(around) ? all.indexOf(around) : undefined,
    }
  },
  async open(id: string, path: string): Promise<ProjectFile> {
    const entry = entries.get(path)!
    const text = edits.get(id + '/' + path) ?? sampleText.get(path) ?? sourceOf(path) ?? pages[path]
    if (text === undefined) return { ...entry, stamp: '' }
    return { ...entry, size: text.length, stamp: '', source: { text, revision: '' } }
  },
  changes: async () => [],
  lines: async () => ({ rows: 0, done: true, lines: [] }),
  async save(id: string, path: string, _: string, text: string) {
    edits.set(id + '/' + path, text)
    return { stamp: '', revision: '', size: text.length }
  },
}
