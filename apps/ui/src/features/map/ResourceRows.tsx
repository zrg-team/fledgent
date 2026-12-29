import type { ReactNode } from 'react'

type ResourceRow = {
  key: string
  name: string
  title?: string
  mark?: ReactNode
  note?: ReactNode
}

/** What the agent has of one kind, such as its MCP servers. Every row opens the page for them. */
export function ResourceRows({
  rows,
  hint,
  open,
  children,
}: {
  rows: ResourceRow[]
  /** Stands below the rows, or in place of them. */
  hint?: string
  open: () => void
  children?: ReactNode
}) {
  return (
    <div className="nodeLines">
      {rows.map((r) => (
        <button key={r.key} className="nodeLine" title={r.title} onClick={open}>
          {r.mark}
          <span className="cut">{r.name}</span>
          {r.note && <em>{r.note}</em>}
        </button>
      ))}
      {hint && (
        <button className="nodeLine isHint" onClick={open}>
          {hint}
        </button>
      )}
      {children}
    </div>
  )
}

/** The names in one line, as far as they are of use there. */
export function inLine(names: string[], most = 3) {
  const more = names.length - most
  return names.slice(0, most).join(' · ') + (more > 0 ? ' +' + more : '')
}
