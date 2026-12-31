import { useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { matches } from '../../lib/matches'

export type Item = { id: string; about?: string }

/** Things to choose from inside a menu. A long list has a search. */
export function ItemList({
  label,
  items,
  none,
  pick,
}: {
  label: string
  items: Item[]
  /** Why there is nothing to choose from. */
  none?: string
  pick: (id: string) => void
}) {
  const { t } = useI18n()
  const [query, search] = useState('')
  const many = items.length > 8
  const found = query ? items.filter((x) => matches(query, x.id, x.about)) : items
  return (
    <>
      {many && (
        <input
          type="search"
          className="kitSearch"
          autoFocus
          aria-label={t('team.search')}
          placeholder={t('team.search')}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      <div className="kitItems" role="group" aria-label={label}>
        {found.map(({ id, about }, i) => (
          <button
            key={id}
            type="button"
            role="menuitem"
            autoFocus={!many && !i}
            onClick={() => pick(id)}
          >
            <span className="pickName">
              <span className="cut">{id}</span>
              {about && <small>{about}</small>}
            </span>
          </button>
        ))}
        {!found.length && <small>{query ? t('search.none', { text: query }) : none}</small>}
      </div>
    </>
  )
}
