import { Ellipsis, type LucideIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { Popover } from '../../components/Popover'
import { ItemList, type Item } from './ItemList'

export type Action = {
  icon: LucideIcon
  name: string
  run?: () => void
  /** It leads to a list first, in the same place. */
  list?: { items: Item[]; pick: (id: string) => void }
  disabled?: boolean
  /** It takes something away and stands apart from the others. */
  danger?: boolean
}

/** What is seldom needed, behind three dots. */
export function Menu({ label, items, small }: { label: string; items: Action[]; small?: boolean }) {
  const at = useRef<HTMLButtonElement>(null)
  const [open, show] = useState(false),
    [page, turn] = useState<Action>()
  const list = page?.list
  const close = () => show(false)
  return (
    <>
      <button
        ref={at}
        type="button"
        className={'iconBtn' + (small ? ' small' : '')}
        aria-label={label}
        data-tip={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          turn(undefined)
          show(!open)
        }}
      >
        <Ellipsis />
      </button>
      {open && (
        <Popover at={at} close={close} label={page?.name ?? label} align="right" role="menu">
          {list && page ? (
            <ItemList
              label={page.name}
              items={list.items}
              pick={(id) => {
                close()
                list.pick(id)
              }}
            />
          ) : (
            items.map((x) => (
              <MenuRow
                key={x.name}
                action={x}
                act={() => {
                  if (x.list) return turn(x)
                  close()
                  x.run?.()
                }}
              />
            ))
          )}
        </Popover>
      )}
    </>
  )
}

function MenuRow({
  action: { icon: Icon, name, disabled, danger },
  act,
}: {
  action: Action
  act: () => void
}) {
  return (
    <>
      {danger && <hr />}
      <button
        type="button"
        role="menuitem"
        className={danger ? 'danger' : undefined}
        disabled={disabled}
        onClick={act}
      >
        <Icon />
        {name}
      </button>
    </>
  )
}
