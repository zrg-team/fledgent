import type { Result } from '@fledgent/contracts'

/**
 * Keep the exact text and offset for Markdown and the cells of a terminal. A URL can itself
 * contain parentheses around a filename, so consume it as one word before discarding it.
 */
export function namesIn(text: string): { name: string; at: number; target?: string }[] {
  // When a path occupies the whole row it can contain spaces even without quotes.
  const row = text.trim()
  if (
    /^(?:file:\/|[a-z]:[\\/]|[^\s:/\\"'`<>|]*[\\/])[^\r\n"'`<>|]+\.[\w+-]+(?:[:#][\dLC:-]+)?$/i.test(row) &&
    row.includes(' ') &&
    !/\.[\w+-]+\s|\s(?:[a-z]:)?[\\/]/i.test(row)
  )
    return [{ name: row, at: text.indexOf(row) }]
  const words =
    /https?:\/\/[^\s"'`<>]+|(?<!\w)(["'`])(.+?)\1([:#][\dLC:-]+)?|\[[^[\]\n]*\]\((<[^<>\n]+>|[^\s)]+)\)|(?:\\ |[^\s"'`()<>|[\]{},;*])+/gi
  return [...text.matchAll(words)].flatMap((m) => {
    // In raw Markdown both the label and the path should open the destination.
    if (m[4]) {
      const target = m[4].replace(/^<(.+)>$/, '$1')
      return /^https?:/i.test(target) ? [] : [{ name: m[0], at: m.index, target }]
    }
    // A suffix after the closing quote ("some file.ts":42) belongs to the same link.
    const quoted = m[2] && !m[3]
    const name = (quoted ? m[2]! : m[0]).replace(/[.:!?]+$/, '')
    const known =
      /[./\\]|^(?:(?:docker|make)file|readme|license)$/i.test(name) && !/^https?:/i.test(name)
    return name.length > 1 && known ? [{ name, at: m.index + (quoted ? 1 : 0) }] : []
  })
}

/** Without a path the link opens the list for a folder. */
export type Hit = {
  path?: string
  line?: number
  external?: boolean
  /** A client image that might have arrived since the last list. */
  image?: number | string
}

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

/** Match a listed file. For a direct link also return exact project paths to check on click. */
export function findFile(
  files: Result[],
  name: string,
  root: string,
  direct?: { session?: string },
): Hit | undefined {
  const unquote = (s: string) => s.replace(/^(["'`])(.*)\1$/, '$2')
  const text = unquote(name.trim().replace(/[.,;:!?]+$/, ''))
  const where = /(?::(\d+)(?::\d+)?|#L(\d+)(?:C\d+)?(?:-L\d+(?:C\d+)?)?)$/i.exec(text)
  const line = where ? Number(where[1] ?? where[2]) : undefined
  let path = unquote(text.slice(0, where?.index))
  if (/^file:/i.test(path)) {
    // A file URL with a remote host is never a local project path.
    const local = /^file:(?:\/\/(?:localhost)?\/(?!\/)|\/\/(?=[a-z]:\/)|\/(?!\/))/i
    if (!local.test(path)) return
    path = path.replace(local, '/').split(/[?#]/, 1)[0]!
  }
  try {
    if (/%[\da-f]{2}/i.test(path)) path = decodeURIComponent(path)
  } catch {
    return
  }
  path = slashes(path.replaceAll('\\ ', ' '))
  if (/[\x00-\x1f]/.test(path)) return
  const project = slashes(root)
  const windows = /^(?:[a-z]:\/|\/\/)/i.test(project)
  const key = (s: string) => (windows ? s.toLowerCase() : s)
  // Both Git Bash (/c/) and local file links (/C:/) can spell a Windows drive this way.
  if (windows) path = path.replace(/^\/([a-z]):?\//i, '$1:/')
  const bare = !path.includes('/')
  const full = normalized(path)
  if (!full) return
  let relative = full
  if (/^(?:[a-z]:\/|\/)/i.test(full)) {
    const image = files.find((x) => x.generated && key(x.path) === key(full))
    if (image) return { path: image.path, line, external: image.external }
    const base = normalized(key(project))
    if (!base) return
    const prefix = base.endsWith('/') ? base : base + '/'
    if (!key(full).startsWith(prefix)) {
      // Only a fresh list from this session can confirm an outside path.
      if (direct?.session && key(full.split('/').at(-2) ?? '') === key(direct.session))
        return { image: name }
      return
    }
    relative = full.slice(prefix.length)
  }
  const wanted = key(relative)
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
  if (folder) return {}
  if (!direct || !relative || relative.split('/').some((p) => p.startsWith('.'))) return
  // Don't mistake punctuation, version numbers, or every word in a code snippet for a file.
  if (!/\.[a-z][\w+-]{0,15}$|(?:^|\/)(?:(?:docker|make)file|readme|license)$/i.test(relative)) return
  if (/[<>|*?]/.test(relative) || (bare && /[={}]/.test(relative))) return
  return { path: relative, line }
}
