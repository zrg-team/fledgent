import type { ReactNode } from 'react'

export type FactRow = [label: string, value: ReactNode]

/** What is known about something, one line for each. A line without a value is left out. */
export function Facts({ rows }: { rows: FactRow[] }) {
  const known = rows.filter(([, value]) => value)
  if (!known.length) return null
  return (
    <dl className="factRows">
      {known.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
