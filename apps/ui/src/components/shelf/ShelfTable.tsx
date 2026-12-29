import type { ReactNode } from 'react'

export type ShelfColumn<Item> = {
  name: string
  value: (item: Item) => ReactNode
  /** Words start at the left. Numbers line up at the right. */
  side?: 'left'
  /** With less room, the columns with `l` go first and then those with `m`. */
  from?: 'm' | 'l'
  /** The name is only for screen readers, because the cells say it themselves. */
  quiet?: boolean
}

/** A list of installed things. A click on a line opens what is known about it, beside the page. */
export function ShelfTable<Item>({
  label,
  name,
  items,
  id,
  lead,
  columns,
  chosen,
  open,
}: {
  label: string
  /** The head of the first column. */
  name: string
  items: Item[]
  id: (item: Item) => string
  /** The mark, the name and a line about it. */
  lead: (item: Item) => { mark: ReactNode; name: string; about: string }
  columns: ShelfColumn<Item>[]
  chosen?: string
  open: (id?: string) => void
}) {
  return (
    <div className="card table shelfTable">
      <table aria-label={label}>
        <thead>
          <tr>
            <th scope="col">{name}</th>
            {columns.map(({ name, side, from, quiet }) => (
              <th scope="col" key={name} data-side={side} data-from={from}>
                {quiet ? <span className="hide">{name}</span> : name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const key = id(item),
              on = chosen === key,
              { mark, name, about } = lead(item)
            return (
              <tr
                key={key}
                data-on={on}
                data-key={key}
                onClick={(e) => {
                  if (!(e.target as Element).closest('.switch')) open(on ? undefined : key)
                }}
              >
                <td>
                  {/* Its click reaches the line, like one anywhere else on it. */}
                  <button aria-expanded={on}>
                    {mark}
                    <span className="shelfName">
                      <b className="cut">{name}</b>
                      <small className="cut">{about}</small>
                    </span>
                  </button>
                </td>
                {columns.map(({ name, value, side, from }) => (
                  <td key={name} data-side={side} data-from={from}>
                    {value(item)}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
