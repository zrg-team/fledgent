import { programs, type App, type Machine } from '@fledgent/contracts'
import { CircleCheck, CircleDashed, TriangleAlert } from 'lucide-react'
import { CopyLine } from '../../components/CopyLine'
import { ShelfMark } from '../../components/shelf/ShelfMark'
import { useI18n } from '../../i18n/I18nProvider'
import { SiteLink } from './SiteLink'

const marks = {
  found: { icon: CircleCheck, tone: 'good' },
  missing: { icon: TriangleAlert, tone: 'warn' },
  unknown: { icon: CircleDashed },
} as const

/** A program an app works with: whether it is here, and how to get it if not. */
export function ProgramRow({
  need,
  machine,
  looking,
  copy,
}: {
  need: App['programs'][number]
  machine?: Machine
  looking: boolean
  copy: (text: string) => void
}) {
  const { t } = useI18n()
  const p = programs[need.id],
    found = machine?.programs[need.id]
  const state = found ? 'found' : machine ? 'missing' : 'unknown'
  const command = machine && p.get[machine.platform]
  return (
    <li className="appRow">
      <ShelfMark {...marks[state]} />
      <span>
        <b>{p.title}</b>
        <small>
          {found
            ? found.version
              ? t('apps.programFound', { version: found.version })
              : t('apps.programThere')
            : t(looking || !machine ? 'apps.programLooking' : 'apps.programMissing')}
          {' · '}
          {t(need.need === 'must' ? 'apps.programMust' : 'apps.programNice')}
        </small>
      </span>
      <SiteLink site={p.site} />
      {state === 'missing' && command && (
        <div className="getProgram">
          <small>{t('apps.getProgram', { name: p.title })}</small>
          <CopyLine text={command} copy={copy} />
        </div>
      )}
    </li>
  )
}
