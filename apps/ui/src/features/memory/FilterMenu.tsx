import { ListFilter } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'

export type FilterGroup = {
  id: string
  name: string
  items: { id: string; name: string; mark: ReactNode; count: string }[]
  chosen: string
  choose: (id: string) => void
}

/** All that a list can be narrowed to, behind one button. A second click on a choice takes it back. */
export function FilterMenu({ groups }: { groups: FilterGroup[] }) {
  const { t } = useI18n()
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
        aria-label={t('memory.filter')}
        data-tip={t('memory.filter')}
        // It keeps its place where nothing is left to choose from.
        disabled={!groups.length}
        onClick={() => show(!open)}
      >
        <ListFilter />
        {active > 0 && <em>{active}</em>}
      </button>
      {open && groups.length > 0 && (
        <Popover
          at={button}
          close={() => show(false)}
          label={t('memory.filter')}
          align="right"
          name="memFilter"
        >
          {groups.map((g) => (
            <section key={g.id}>
              <h3>{g.name}</h3>
              <div className="memPicks" role="group" aria-label={g.name}>
                {g.items.map(({ id, name, mark, count }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={id === g.chosen}
                    onClick={() => g.choose(id === g.chosen ? '' : id)}
                  >
                    {mark}
                    <span className="cut">{name}</span>
                    <em>{count}</em>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </Popover>
      )}
    </>
  )
}
