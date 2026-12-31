import { hasWords, wordsOf } from '@fledgent/contracts'
import { ListFilter, X } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { Popover } from './Popover'
import { SearchBox } from './shelf/SearchBox'

export type FilterItem = { id: string; name: string; mark?: ReactNode; count?: string }

export type FilterGroup = {
  id: string
  name: string
  items: FilterItem[]
  /** Empty while all of them are shown. */
  chosen: string
  choose: (id: string) => void
}
/** More choices than this get a field to find one, and only the first ones are there. */
const many = 12

/** All that a list can be narrowed to, behind one button. A second click on a choice takes it back. */
export function FilterMenu({
  label,
  groups,
  align = 'right',
}: {
  label: string
  groups: FilterGroup[]
  align?: 'left' | 'right'
}) {
  const button = useRef<HTMLButtonElement>(null)
  const [open, show] = useState(false)
  const active = groups.filter((g) => g.chosen).length
  return (
    <>
      <button
        ref={button}
        type="button"
        className="iconBtn line"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        data-tip={label}
        // It keeps its place where nothing is left to choose from.
        disabled={!groups.length}
        onClick={() => show(!open)}
      >
        <ListFilter />
        {active > 0 && <em>{active}</em>}
      </button>
      {open && groups.length > 0 && (
        <Popover at={button} close={() => show(false)} label={label} align={align} name="filterMenu">
          {groups.map((g) => (
            <Group key={g.id} {...g} />
          ))}
        </Popover>
      )}
    </>
  )
}

function Group({ name, items, chosen, choose }: FilterGroup) {
  const { t } = useI18n()
  const [text, write] = useState('')
  const words = wordsOf(text)
  const found = words.length ? items.filter((x) => hasWords(x.name, words)) : items
  // What is chosen is always there, so that it can be taken back.
  const shown = found.filter((x, i) => i < many || x.id === chosen)
  return (
    <section>
      <h3>{name}</h3>
      {items.length > many && (
        <SearchBox
          label={name}
          placeholder={t('common.filterFind')}
          value={text}
          change={write}
          clear={() => write('')}
        />
      )}
      <div className="picks" role="group" aria-label={name}>
        {shown.map(({ id, name, mark, count }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === chosen}
            onClick={() => choose(id === chosen ? '' : id)}
          >
            {mark}
            <span className="cut">{name}</span>
            {count && <em>{count}</em>}
          </button>
        ))}
      </div>
      {found.length > shown.length && (
        <small>{t('common.filterMore', { count: found.length - shown.length })}</small>
      )}
      {!found.length && <small>{t('common.filterNone')}</small>}
    </section>
  )
}

/** What is chosen, so that nobody wonders where the others are. A click takes it back. */
export function Filtered({ groups }: { groups: FilterGroup[] }) {
  const { t } = useI18n()
  const chosen = groups.flatMap((g) => {
    const now = g.chosen && g.items.find((x) => x.id === g.chosen)
    return now ? [{ g, now }] : []
  })
  if (!chosen.length) return null
  return (
    <div className="picks filtered">
      {chosen.map(({ g, now }) => (
        <button
          key={g.id}
          type="button"
          aria-label={t('common.filterRemove') + ': ' + now.name}
          data-tip={t('common.filterRemove')}
          onClick={() => g.choose('')}
        >
          {now.mark}
          <span className="cut">{now.name}</span>
          <X />
        </button>
      ))}
    </div>
  )
}
