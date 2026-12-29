import type { Result } from '@fledgent/contracts'
import { createContext, type ReactNode, use } from 'react'

/** What a name in a text leads to. Without `path` it is a folder, so the list says what is in it. */
export type Hit = { path?: string; line?: number }

/** Finds what a name stands for in the files of a session. The newest comes first there. */
export function findFile(files: Result[], name: string): Hit | undefined {
  const [, text = '', line] = /^(.*?)(?::(\d+)(?::\d+)?)?[.,;:!?]*$/s.exec(name.trim()) ?? []
  const wanted = text.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '').toLowerCase()
  if (wanted.length < 2) return
  const same = (path: string) =>
    path === wanted || path.endsWith('/' + wanted) || wanted.endsWith('/' + path)
  const file = files.find((x) => same(x.path.toLowerCase()))
  if (file) return { path: file.path, line: line ? Number(line) : undefined }
  // A single word is only a folder when it is written like one.
  if (!/[\\/]/.test(text)) return
  const holds = (path: string) => {
    const at = path.lastIndexOf('/')
    return at > 0 && same(path.slice(0, at))
  }
  return files.some((x) => holds(x.path.toLowerCase())) ? {} : undefined
}

/** The files of the session whose conversation is shown, and the way to open one. */
export const Files = createContext<{
  find: (name: string) => Hit | undefined
  open: (hit: Hit) => void
}>({
  find: () => undefined,
  open: () => {},
})
/** A name in a conversation. It can be clicked when the session has made such a file. */
export function FileName({ text, children }: { text: string; children: ReactNode }) {
  const { find, open } = use(Files)
  const hit = find(text)
  if (!hit) return children
  return (
    <button className="tkFile" onClick={() => open(hit)}>
      {children}
    </button>
  )
}
