import type { View } from '@fledgent/contracts'
import { hasWords, wordsOf } from '@fledgent/contracts'
import { ChevronDown } from 'lucide-react'
import { useRef, useState } from 'react'
import { Popover } from '../../components/Popover'
import { SearchBox } from '../../components/shelf/SearchBox'
import { Tick } from '../../components/Tick'
import { useI18n } from '../../i18n/I18nProvider'
import { OwnerFace, OwnerMark } from './MemberMemory'
import { everyone } from './model'
import type { Owners } from './useOwners'

/**
 * Whose memories are shown: those of everyone, or of some of the team. It is the last of the choices for
 * the groups on the map, so a click groups them by member, too.
 */
export function MemberSelect({
  project,
  owners,
  counts,
  chosen,
  choose,
  grouped,
  group,
}: {
  project: View
  owners: Owners
  /** How many notes each of them has. */
  counts: ReadonlyMap<string, number>
  /** Empty while all of them are shown. */
  chosen: readonly string[]
  choose: (ids: string[]) => void
  /** The map is grouped by member. */
  grouped: boolean
  group?: () => void
}) {
  const { t, fmt } = useI18n()
  const at = useRef<HTMLButtonElement>(null),
    [open, show] = useState(false),
    [text, write] = useState('')
  const ids = [...owners.names.keys()],
    words = wordsOf(text),
    found = words.length ? ids.filter((id) => hasWords(owners.names.get(id)!, words)) : ids
  const [first] = chosen
  function flip(id: string) {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]
    choose(next.length === ids.length ? [] : ids.filter((x) => next.includes(x)))
  }
  const about = (id: string) => {
    if (id === everyone) return t('memory.ofProject')
    const mode = owners.modes.get(id)
    return mode && t(`team.memory_${mode}`)
  }
  const label = t('memory.by_member')
  return (
    <>
      <button
        ref={at}
        type="button"
        className="memSelect"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-pressed={grouped}
        aria-label={
          first ? label + ': ' + fmt.list(chosen.map((id) => owners.names.get(id)!)) : undefined
        }
        onClick={() => {
          write('')
          if (!grouped) group?.()
          show(!open)
        }}
      >
        {first && chosen.length === 1 && <OwnerMark id={first} project={project} size={24} />}
        <span className="cut">
          {!first
            ? label
            : chosen.length === 1
              ? owners.names.get(first)
              : t('memory.someMembers', { count: chosen.length })}
        </span>
        <ChevronDown />
      </button>
      {open && (
        <Popover at={at} close={() => show(false)} label={label} name="memMembers">
          <SearchBox
            label={t('memory.findMember')}
            placeholder={t('memory.findMember')}
            value={text}
            change={write}
            clear={() => write('')}
          />
          <div className="rowList">
            {!words.length && <Tick on={!first} set={() => choose([])} name={t('memory.allMembers')} />}
            {found.map((id) => (
              <Tick
                key={id}
                on={chosen.includes(id)}
                set={() => flip(id)}
                name={owners.names.get(id)}
                about={about(id)}
                mark={<OwnerFace id={id} project={project} />}
              >
                {fmt.number(counts.get(id) ?? 0)}
              </Tick>
            ))}
            {!found.length && <small>{t('common.filterNone')}</small>}
          </div>
        </Popover>
      )}
    </>
  )
}
