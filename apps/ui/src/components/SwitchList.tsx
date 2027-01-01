import { hasWords, wordsOf } from '@fledgent/contracts'
import { Check, Search } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { PickItem } from './Pick'

/** Keep focus in the search box as the user moves through the matching rows. */
export function SwitchList<Id extends string>({
  items,
  current,
  choose,
  label,
  placeholder,
  empty,
  action,
}: {
  items: PickItem<Id>[]
  current: Id
  choose: (id: Id) => void
  label: string
  placeholder: string
  empty: string
  action?: (item: PickItem<Id>, active: boolean) => ReactNode
}) {
  const [query, search] = useState('')
  const [index, move] = useState(() =>
    Math.max(
      0,
      items.findIndex((item) => item.id === current),
    ),
  )
  const box = useRef<HTMLUListElement>(null)
  const list = useId()
  const found = useMemo(() => {
    const words = wordsOf(query)
    return words.length
      ? items.filter((item) => hasWords(item.name + ' ' + (item.about ?? ''), words))
      : items
  }, [items, query])
  const at = Math.min(index, found.length - 1)
  useEffect(() => {
    box.current?.children[at]?.scrollIntoView({ block: 'nearest' })
  }, [at, query])
  function key(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing || !found.length) return
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step) move((at + step + found.length) % found.length)
    else if (e.key === 'Enter' && found[at] && !found[at].disabled) choose(found[at].id)
    else return
    e.preventDefault()
  }
  return (
    <>
      <label className="popSearch">
        <Search />
        <input
          autoFocus
          role="combobox"
          aria-autocomplete="list"
          aria-haspopup="grid"
          aria-expanded="true"
          aria-controls={list}
          aria-activedescendant={found[at] && list + '-' + at}
          aria-label={placeholder}
          placeholder={placeholder}
          value={query}
          onKeyDown={key}
          onChange={(e) => {
            search(e.target.value)
            move(0)
          }}
        />
      </label>
      <ul id={list} ref={box} role="grid" aria-label={label}>
        {found.map((item, i) => {
          const { id, name, mark, about, disabled } = item
          return (
            <li
              key={id}
              role="row"
              aria-selected={i === at}
              onPointerMove={() => move(i)}
              onFocus={() => move(i)}
            >
              <div role="gridcell" id={list + '-' + i}>
                <button
                  className="switchAgent"
                  type="button"
                  tabIndex={-1}
                  disabled={disabled}
                  onClick={() => choose(id)}
                >
                  {mark}
                  <span className="pickName">
                    <b className="cut">{name}</b>
                    {about && (
                      <small className="cut" title={about}>
                        {about}
                      </small>
                    )}
                  </span>
                  {id === current && <Check />}
                </button>
              </div>
              {action && <div role="gridcell">{action(item, i === at)}</div>}
            </li>
          )
        })}
      </ul>
      {!found.length && <p role="status">{empty}</p>}
    </>
  )
}
