import type { ReactNode } from 'react'

export type NumberItem = { name: string; value: ReactNode; note?: ReactNode }

/** The few numbers at the top of a page. */
export function Numbers({ items, name = 'card' }: { items: NumberItem[]; name?: string }) {
  return (
    <div className={'figures ' + name}>
      {items.map(({ name, value, note }) => (
        <div key={name}>
          <span>{name}</span>
          <strong>{value}</strong>
          {note && <small>{note}</small>}
        </div>
      ))}
    </div>
  )
}
