import {
  clientFacts,
  loadsOnDemand,
  type MemoryMode,
  memoryModes,
  usesFreehand,
} from '@fledgent/contracts'
import { BookUser, type LucideIcon, NotebookPen, Users, X } from 'lucide-react'
import { Pick } from '../../components/Pick'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { clientsHere } from '../../lib/here'
import { useSharing } from '../memory/useSharing'
import type { SectionProps } from './Part'

const marks: Record<MemoryMode, LucideIcon> = {
  off: X,
  private: NotebookPen,
  reads: BookUser,
  project: Users,
}
/** It has notes of its own, which no other member reads. */
export const keepsOwn = (mode: MemoryMode) => mode === 'private' || mode === 'reads'
/** It knows what the project remembers. */
export const knowsProject = (mode: MemoryMode) => mode === 'reads' || mode === 'project'

/** Where a member keeps what it learns, and what still stands in the way of that. */
export function MemoryChoice({
  ctx,
  m,
  update,
  icon,
  name,
  more,
}: SectionProps & {
  /** What it is about, where no title above it says so. Then only the list explains each choice. */
  name?: string
  icon?: LucideIcon
  more?: string
}) {
  const { t } = useI18n()
  const { mode } = m.memory
  const Icon = icon ?? marks[mode],
    now = t(`team.memory_${mode}`)
  return (
    <>
      <Pick
        name="memberLine"
        label={t('team.memoryMode')}
        chosen={mode}
        choose={(next) => void update({ memory: { mode: next } })}
        items={memoryModes.map((id) => {
          const Mark = marks[id]
          return {
            ...{ id, name: t(`team.memory_${id}`), about: t(`team.memoryAbout_${id}`) },
            mark: <Mark />,
          }
        })}
      >
        <Icon />
        <span className="col">
          {name ? <b>{name}</b> : <span>{now}</span>}
          <small>{name ? [now, more].filter(Boolean).join(' · ') : t(`team.memoryAbout_${mode}`)}</small>
        </span>
      </Pick>
      <Missing ctx={ctx} m={m} />
    </>
  )
}

/** What the chosen memory needs and this project has turned off. */
function Missing({ ctx, m }: Omit<SectionProps, 'update'>) {
  const { t, fmt } = useI18n()
  const { a, send } = ctx
  const sharing = useSharing(ctx)
  const { mode } = m.memory
  if (mode === 'off') return null
  const unshared = knowsProject(mode) && !sharing.on
  // With both optimizations off Fledgent adds nothing to a session, so there is only what the client does.
  const plain = !usesFreehand(a) && !loadsOnDemand(a)
  const works = m.client ? [m.client] : clientsHere(a)
  const nothing = plain ? works.filter((c) => !clientFacts[c].memory.folder) : []
  const half = plain && mode === 'reads' ? works.filter((c) => clientFacts[c].memory.folder) : []
  const list = (of: typeof works) => fmt.list(of.map((c) => names[c]))
  return (
    <>
      {unshared && (
        <p className="need">
          {t(mode === 'project' ? 'team.needShare' : 'team.needShareToRead')}{' '}
          <button
            type="button"
            className="link"
            disabled={sharing.busy}
            onClick={() => void sharing.set(true)}
          >
            {t('team.turnOnShare')}
          </button>
        </p>
      )}
      {(!!nothing.length || !!half.length) && (
        <p className="need">
          {!!nothing.length && t('team.needWays', { clients: list(nothing) })}{' '}
          {!!half.length && t('team.needWaysToRead', { clients: list(half) })}{' '}
          <button
            type="button"
            className="link"
            onClick={() => void send({ op: 'onDemand', enabled: true })}
          >
            {t('team.turnOnWays')}
          </button>
        </p>
      )}
    </>
  )
}
