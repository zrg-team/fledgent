import { Choices } from '../Choices'
import { FitRow } from '../FitRow'

export type FilterItem<Id extends string | number> = {
  id: Id
  name: string
  count?: number
  /** The number is about something that needs the user. */
  asks?: boolean
  /** The name in the list, where the other choices are not beside it. */
  long?: string
}

/** One choice out of a few that narrows the list below. Without room for all it is a select. */
export function Filters<Id extends string | number>({
  label,
  items,
  chosen,
  choose,
}: {
  label: string
  items: FilterItem<Id>[]
  /** Nothing is chosen while a search is shown instead. */
  chosen?: Id
  choose: (id: Id) => void
}) {
  return (
    <FitRow
      instead={
        <select
          aria-label={label}
          value={chosen ?? ''}
          onChange={(e) => {
            const item = items.find(({ id }) => String(id) === e.target.value)
            if (item) choose(item.id)
          }}
        >
          {chosen === undefined && (
            <option value="" disabled>
              {label}
            </option>
          )}
          {items.map(({ id, name, count, long = name }) => (
            <option key={id} value={id}>
              {long} {count !== undefined && `(${count})`}
            </option>
          ))}
        </select>
      }
    >
      <Choices label={label} items={items} chosen={chosen} choose={choose} />
    </FitRow>
  )
}
