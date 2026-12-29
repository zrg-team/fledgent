import { createContext, Fragment, memo, use, type ReactNode } from 'react'
import { Code } from '../../components/Code'
import { namesIn } from '../../lib/names'
import { FileName } from './files'

const inline =
  /(`+)(?!`)(.+?)(?<!`)\1(?!`)|\*\*(?!\s)(.+?)\*\*|(?<![\w*])\*(?![\s*])([^*\n]+?)\*(?![\w*])|(?<![\w_])_(?![\s_])([^_\n]+?)_(?![\w_])|\[([^\]\n]+)\]\(([^\s)]+)\)|https?:\/\/[^\s<>"'`)\]]*[^\s<>"'`)\].,:;!?]|\[\[([^[\]\n]+)\]\]/g

/** What `[[name]]` leads to. Only the notes of an agent have such names. */
export const Names = createContext<(name: string) => ReactNode>(() => undefined)
function Named({ name }: { name: string }) {
  return use(Names)(name) ?? `[[${name}]]`
}

function Address({ to }: { to: string }) {
  return /^https?:/i.test(to) ? (
    <a href={to} target="_blank" rel="noreferrer">
      {to}
    </a>
  ) : (
    <FileName text={to}>
      <u>{to}</u>
    </FileName>
  )
}
/** Text without marks. A client writes names of files there, too. */
function plain(text: string, from: number): ReactNode[] {
  const parts: ReactNode[] = []
  let done = 0
  for (const { name, at } of namesIn(text)) {
    parts.push(
      text.slice(done, at),
      <FileName key={'name' + (from + at)} text={name}>
        {name}
      </FileName>,
    )
    done = at + name.length
  }
  return [...parts, text.slice(done)]
}
/** Code, strong and slanted text, and links. A client shows the address of a link behind its name. */
function marks(text: string): ReactNode[] {
  const parts: ReactNode[] = []
  let at = 0
  for (const m of text.matchAll(inline)) {
    const [all, , code, strong, star, line, name, to, note] = m
    parts.push(...plain(text.slice(at, m.index), at))
    at = m.index + all.length
    const key = m.index
    if (code)
      parts.push(
        <FileName key={key} text={code}>
          <code>{code}</code>
        </FileName>,
      )
    else if (strong) parts.push(<b key={key}>{marks(strong)}</b>)
    else if (star ?? line) parts.push(<i key={key}>{marks((star ?? line)!)}</i>)
    else if (name)
      parts.push(
        <Fragment key={key}>
          {marks(name)} (<Address to={to!} />)
        </Fragment>,
      )
    else if (note) parts.push(<Named key={key} name={note} />)
    else parts.push(<Address key={key} to={all} />)
  }
  return [...parts, ...plain(text.slice(at), at)]
}

const fence = /^(\s*)(`{3,}|~{3,})\s*([\w+#.-]*)/
const item = /^(\s*)([-*+]|\d{1,4}[.)])\s+(.*)$/
/** Whether a line belongs to a list with points or to one with numbers. */
const sort = (line = '') => {
  const mark = item.exec(line)?.[2]
  return mark && (/\d/.test(mark) ? 'number' : 'point')
}
const heading = /^#{1,6}\s+(.+?)\s*#*$/
const rule = /^\s*([-*_])(?:\s*\1){2,}\s*$/
const underTable = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/
const isTable = (a = '', b = '') => a.includes('|') && b.includes('|') && underTable.test(b)
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replaceAll('\\|', '|'))

function Table({ head, under, rows }: { head: string[]; under: string[]; rows: string[][] }) {
  const side = under.map((c) => (/^:.*:$/.test(c) ? 'center' : c.endsWith(':') ? 'right' : undefined))
  return (
    <div className="tkTable">
      <table>
        <thead>
          <tr>
            {head.map((c, i) => (
              <th key={i}>{marks(c)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {head.map((_, j) => (
                <td key={j} align={side[j] as 'right' | 'center' | undefined}>
                  {marks(row[j] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function blocks(text: string): ReactNode[] {
  const lines = text.split('\n'),
    out: ReactNode[] = []
  let i = 0,
    // Without an empty line, a list stands right below its introduction.
    near = false
  /** The lines from here on that belong together. */
  const take = (belongs: (line: string, n: number) => boolean) => {
    const start = i
    while (i < lines.length && (i === start || belongs(lines[i]!, i))) i++
    return lines.slice(start, i)
  }
  const starts = (n: number) =>
    [fence, item, heading, rule, /^\s*>/].some((r) => r.test(lines[n]!)) ||
    isTable(lines[n], lines[n + 1])
  while (i < lines.length) {
    const line = lines[i]!,
      key = i
    if (!line.trim()) {
      i++
      near = false
      continue
    }
    const count = out.length
    const open = fence.exec(line)
    if (open) {
      const [, indent, mark, lang] = open
      i++
      const body: string[] = []
      while (i < lines.length && !lines[i]!.trim().startsWith(mark!)) body.push(lines[i++]!)
      i++
      const inner = body.map((l) => (l.startsWith(indent!) ? l.slice(indent!.length) : l))
      out.push(<Code key={key} text={inner.join('\n')} lang={lang!} />)
    } else if (heading.test(line)) {
      i++
      out.push(
        <p key={key}>
          <b>{marks(heading.exec(line)![1]!)}</b>
        </p>,
      )
    } else if (rule.test(line)) {
      i++
      out.push(<hr key={key} />)
    } else if (isTable(line, lines[i + 1])) {
      const [head, under, ...rows] = take((l) => l.includes('|')).map(cells)
      out.push(<Table key={key} head={head!} under={under!} rows={rows} />)
    } else if (/^\s*>/.test(line)) {
      const inner = take((l) => /^\s*>/.test(l)).map((l) => l.replace(/^\s*> ?/, ''))
      out.push(<blockquote key={key}>{blocks(inner.join('\n'))}</blockquote>)
    } else if (item.test(line)) {
      // Items can have empty lines between them, and lines of their own below them.
      const list = take((l, n) => {
        if (item.test(l)) return true
        if (!l.trim()) return sort(lines[n + 1]) === sort(line)
        return !starts(n) && (/^\s/.test(l) || !!lines[n - 1]?.trim())
      })
      const rows: { depth: number; mark: string; text: string }[] = [],
        indents: number[] = []
      for (const l of list) {
        const m = item.exec(l)
        if (m) {
          const indent = m[1]!.length
          while (indents.length && indents.at(-1)! > indent) indents.pop()
          if (indents.at(-1) !== indent) indents.push(indent)
          const mark = /\d/.test(m[2]!) ? m[2]! : '-'
          rows.push({ depth: indents.length - 1, mark, text: m[3]! })
        } else if (l.trim()) rows.at(-1)!.text += '\n' + l.trim()
      }
      out.push(
        <div key={key}>
          {rows.map((r, n) => (
            <p key={n} className="tkItem" style={{ paddingLeft: r.depth * 2 + 'ch' }}>
              <span>{r.mark} </span>
              <span>{marks(r.text)}</span>
            </p>
          ))}
        </div>,
      )
    } else out.push(<p key={key}>{marks(take((l, n) => !!l.trim() && !starts(n)).join('\n'))}</p>)
    if (near)
      out[count] = (
        <div className="tkNear" key={key}>
          {out[count]}
        </div>
      )
    near = !heading.test(line)
  }
  return out
}

/** What an agent or its user wrote, the way a client shows it in its terminal. */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return <div className="tkText">{blocks(text)}</div>
})
