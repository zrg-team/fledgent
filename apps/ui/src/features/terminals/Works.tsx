import { ChevronDown } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { serversOf, worksOf, type Owner, type Work } from './model'
import { WorkRow } from './WorkRow'

/** This many are always shown. The others wait behind one line. */
const few = 6

/** What a session runs beside itself, and behind one more line what has ended and its servers. */
export function Works({
  owner,
  at,
  open,
  toggle,
}: {
  owner: Owner
  /** The one on the page. */
  at?: string
  /** Those behind the line are shown, too. */
  open: boolean
  toggle: () => void
}) {
  const { t } = useI18n()
  const now = worksOf(owner),
    servers = serversOf(owner),
    past = owner.look?.past ?? []
  /** One row, and below it what it has started itself. */
  const branch = ({ work, below }: Branch) => (
    <li key={work.id} data-runs={!('ended' in work)}>
      <WorkRow work={work} current={work.id === at} choose={() => owner.show(work.id)} />
      {below.length > 0 && <ul>{below.map(branch)}</ul>}
    </li>
  )
  const hidden = now.length - few
  const words = [
    hidden > 0 && t('running.more', { count: hidden }),
    past.length > 0 && t('terminals.finished', { count: past.length }),
    servers.length > 0 && t('terminals.servers', { count: servers.length }),
  ].filter(Boolean)
  // The one that is shown stays in the list, also when its session is closed up.
  const rest = [...now.slice(few), ...servers, ...past]
  const shown = [...now.slice(0, few), ...(open ? rest : rest.filter((w) => w.id === at))]
  if (!shown.length && !words.length) return null
  return (
    <ul className="tmWorks" aria-label={t('terminals.startedBy', { name: owner.name })}>
      {branches(shown).map(branch)}
      {words.length > 0 && (
        <li>
          <button className="tmMore" aria-expanded={open} onClick={toggle}>
            <ChevronDown />
            {open ? t('terminals.less') : words.join(' · ')}
          </button>
        </li>
      )}
    </ul>
  )
}
type Branch = { work: Work; below: Branch[] }
/** Puts everything below what has started it. */
function branches(list: Work[]): Branch[] {
  const all = new Map(list.map((work) => [work.id, { work, below: [] as Branch[] }]))
  const top: Branch[] = []
  for (const x of all.values()) (all.get(x.work.parent ?? '')?.below ?? top).push(x)
  return top
}
