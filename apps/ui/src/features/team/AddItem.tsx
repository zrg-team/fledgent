import { Compass, PenLine, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { ItemList, type Item } from './ItemList'

/** Everything that a member can get for itself, in a list at the button. */
export function AddItem({
  name,
  items,
  none,
  add,
  write,
  discover,
}: {
  name: string
  items: Item[]
  none?: string
  add: (id: string) => void
  /** Makes one that is nowhere yet. */
  write?: () => void
  discover?: () => void
}) {
  const { t } = useI18n()
  const at = useRef<HTMLButtonElement>(null)
  const [open, show] = useState(false)
  const act = (run: () => void) => () => {
    show(false)
    run()
  }
  return (
    <>
      <button
        ref={at}
        type="button"
        className="kitAdd"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => show(!open)}
      >
        <Plus />
        {name}
      </button>
      {open && (
        <Popover at={at} close={() => show(false)} label={name} role="menu" name="pickMenu">
          <ItemList label={name} items={items} none={none} pick={(id) => act(() => add(id))()} />
          {(write || discover) && <hr />}
          {write && (
            <button type="button" role="menuitem" onClick={act(write)}>
              <PenLine />
              {t('team.customSkill')}
            </button>
          )}
          {discover && (
            <button type="button" role="menuitem" onClick={act(discover)}>
              <Compass />
              {t('team.discover')}
            </button>
          )}
        </Popover>
      )}
    </>
  )
}
