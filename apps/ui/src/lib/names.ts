import type { Result } from '@fledgent/contracts'

/**
 * Keep the exact text and offset for Markdown and the cells of a terminal. A URL can itself
 * contain parentheses around a filename, so consume it as one word before discarding it.
 */
export function namesIn(text: string) {
  const words =
    /https?:\/\/[^\s"'`<>]+|(?<!\w)(["'`])(.+?)\1([:#][\dL:-]+)?|(?:\\ |[^\s"'`()<>|[\]{},;*])+/gi
  return [...text.matchAll(words)].flatMap((m) => {
    // A suffix after the closing quote ("some file.ts":42) belongs to the same link.
    const quoted = m[2] && !m[3]
    const name = (quoted ? m[2]! : m[0]).replace(/[.:!?]+$/, '')
    const known = /[./\\]|^(?:docker|make)file$/i.test(name) && !/^https?:/i.test(name)
    return name.length > 1 && known ? [{ name, at: m.index + (quoted ? 1 : 0) }] : []
  })
}

/** Without a path the link opens the list for a folder. */
export type Hit = { path?: string; line?: number; external?: boolean }

const slashes = (path: string) => path.replaceAll('\\', '/').replace(/^\/\/\?\//, '')

/** Keep the drive or leading slash. A relative path can't climb out of the project. */
function normalized(path: string) {
  const prefix = /^(?:[a-z]:\/|\/\/?)/i.exec(path)?.[0] ?? ''
  const parts: string[] = []
  for (const part of path.slice(prefix.length).split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (!parts.pop()) return
    } else {
      if (part.includes(':')) return
      parts.push(part)
    }
  }
  return prefix + parts.join('/')
}

/** Only files in this session's list can become links. Never infer a path by its last few folders. */
export function findFile(files: Result[], name: string, root: string): Hit | undefined {
  const unquote = (s: string) => s.replace(/^(["'`])(.*)\1$/, '$2')
  const text = unquote(name.trim().replace(/[.,;:!?]+$/, ''))
  const where = /(?::(\d+)(?::\d+)?|#L(\d+)(?:-L\d+)?)$/i.exec(text)
  const line = where ? Number(where[1] ?? where[2]) : undefined
  let path = unquote(text.slice(0, where?.index)).replace(/^file:\/\/(?:localhost)?\//i, '/')
  try {
    if (/%[\da-f]{2}/i.test(path)) path = decodeURIComponent(path)
  } catch {
    return
  }
  path = slashes(path.replaceAll('\\ ', ' '))
  const project = slashes(root)
  const windows = /^(?:[a-z]:\/|\/\/)/i.test(project)
  const key = (s: string) => (windows ? s.toLowerCase() : s)
  // Both Git Bash (/c/) and local file links (/C:/) can spell a Windows drive this way.
  if (windows) path = path.replace(/^\/([a-z]):?\//i, '$1:/')
  const bare = !path.includes('/')
  let wanted = normalized(key(path))
  if (!wanted) return
  if (/^(?:[a-z]:\/|\/)/i.test(wanted)) {
    const base = normalized(key(project))
    if (!base) return
    const prefix = base.endsWith('/') ? base : base + '/'
    if (!wanted.startsWith(prefix)) return
    wanted = wanted.slice(prefix.length)
  }
  let file: Result | undefined
  let folder = false
  for (const x of files) {
    const relative = key(x.path)
    if (!bare && relative.startsWith(wanted + '/')) folder = true
    if (relative === wanted || (bare && relative.endsWith('/' + wanted))) {
      // Even a file at the root can have a namesake. Use ./ to point to it explicitly.
      if (file) return
      file = x
    }
  }
  if (file) return { path: file.path, line, external: file.external }
  return folder ? {} : undefined
}
