import { Check, ChevronDown } from 'lucide-react'
import { type ReactNode, useRef, useState } from 'react'
import { Popover } from './Popover'
import { SwitchList } from './SwitchList'

export type PickItem<Id extends string> = {
  id: Id
  name: string
  disabled?: boolean
  /** A picture before the name, in the list and on the button. */
  mark?: ReactNode
  /** A few words about it, only in the list. */
  about?: string
  /** How many there are of it, only in the list. */
  count?: string
}

/**
 * One choice out of a list, as a button that says what is chosen. It is for choices that need a
 * picture or a word about each of them. Any other one is a plain `<select>`, which looks the same.
 */
export function Pick<Id extends string>({
  label,
  items,
  chosen,
  disabled,
  choose,
  align,
  name = '',
  search,
  children,
}: {
  label: string
  items: PickItem<Id>[]
  chosen: Id
  disabled?: boolean
  choose: (id: Id) => void
  /** The side of the button that the list lines up with. */
  align?: 'left' | 'right'
  name?: string
  /** For a long list, search the displayed name and description. */
  search?: { placeholder: string; empty: string }
  /** What stands on the button, where the name of the choice alone is not enough. */
  children?: ReactNode
}) {
  const button = useRef<HTMLButtonElement>(null)
  const [open, show] = useState(false)
  const now = items.find((x) => x.id === chosen)
  return (
    <>
      <button
        ref={button}
        disabled={disabled}
        type="button"
        className={'pick ' + name}
        aria-haspopup={search ? 'dialog' : 'menu'}
        aria-expanded={open}
        aria-label={now ? label + ': ' + now.name : label}
        onClick={() => show(!open)}
      >
        {children ?? (
          <>
            {now?.mark}
            <span className="cut">{now?.name ?? label}</span>
          </>
        )}
        <ChevronDown />
      </button>
      {open && search && (
        <Popover at={button} close={() => show(false)} label={label} align={align} name="switcher">
          <SwitchList
            {...search}
            label={label}
            items={items}
            current={chosen}
            choose={(id) => {
              show(false)
              choose(id)
            }}
          />
        </Popover>
      )}
      {open && !search && (
        <Popover
          at={button}
          close={() => show(false)}
          label={label}
          align={align}
          role="menu"
          name={now ? 'pickMenu hasPick' : 'pickMenu'}
        >
          {items.map(({ id, name, mark, about, count, disabled: unavailable }) => (
            <button
              key={id}
              type="button"
              role="menuitemradio"
              disabled={unavailable}
              aria-checked={id === chosen}
              autoFocus={id === chosen}
              onClick={() => {
                show(false)
                choose(id)
              }}
            >
              {mark}
              <span className="pickName">
                <span className="cut">{name}</span>
                {about && <small>{about}</small>}
              </span>
              {count && <em>{count}</em>}
              {id === chosen && <Check />}
            </button>
          ))}
        </Popover>
      )}
    </>
  )
}
