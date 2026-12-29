import type { Client } from '@fledgent/contracts'
import { clients } from '@fledgent/contracts'
import { Logo } from '../Logo'
import { Meter } from '../Meter'

export type ShareLine = {
  key: string
  name: string
  /** More of the name than fits in a line, like the whole path. */
  full?: string
  client?: Client
  /** Its part of the whole, from 0 to 1. */
  share: number
  /** In the order of the columns between the name and the sum. */
  cells: string[]
  sum: string
  note?: string
  open?: () => void
}

/** What the whole is made of, the largest part first. A bar below each name shows its share. */
export function ShareTable({
  name,
  columns,
  sum,
  lines,
  tip,
}: {
  /** The heads of the first column, of those between, and of the last one. */
  name: string
  columns: string[]
  sum: string
  lines: ShareLine[]
  /** What a click on a name does. */
  tip?: string
}) {
  return (
    <div className="card table shareTable">
      <table>
        <thead>
          <tr>
            {[name, ...columns, sum].map((head) => (
              <th scope="col" key={head}>
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map(({ key, name, full, client, share, cells, sum, note, open }) => {
            const inside = (
              <>
                {client && <Logo index={clients.indexOf(client)} />}
                <b title={full}>{name}</b>
              </>
            )
            return (
              <tr key={key} data-opens={!!open} onClick={open}>
                <td>
                  {/* Its click reaches the line, like one anywhere else on it. */}
                  {open ? <button data-tip={tip}>{inside}</button> : <span>{inside}</span>}
                  <Meter value={share} client={client} />
                </td>
                {cells.map((text, i) => (
                  <td key={columns[i]} data-name={columns[i]}>
                    {text}
                  </td>
                ))}
                <td>
                  <b>{sum}</b>
                  {note && <small>{note}</small>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
