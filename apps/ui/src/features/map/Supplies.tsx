import { Wrench } from 'lucide-react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { AppsSection } from './AppsSection'
import { FolderCard } from './FolderCard'
import { KitSection } from './KitSection'
import { inLine } from './ResourceRows'
import type { Opened, SectionId } from './sections'
import { ServerSection } from './ServerSection'

export type SupplyProps = { ctx: Ctx; open: boolean; toggle: () => void; port: Port }

/**
 * What the agent was given: servers, installed skills, apps, the programs here and its folder. They
 * have nothing in common but the agent, so each is a node of its own.
 */
export function Supplies({
  ctx,
  expanded,
  opened,
  toggle,
  port,
  clean,
}: {
  ctx: Ctx
  expanded: boolean
  opened: Opened
  toggle: (id: SectionId) => void
  port: Port
  clean: (ids: string[]) => void
}) {
  const { t } = useI18n()
  const { a, go } = ctx
  const part = (id: SectionId) => ({ ctx, port, open: opened.has(id), toggle: () => toggle(id) })
  const programs = a.freehand?.commands ?? []
  return (
    <>
      <ServerSection {...part('servers')} />
      <KitSection {...part('kit')} expanded={expanded} clean={clean} />
      {!!a.policy.apps?.length && <AppsSection {...part('apps')} />}
      <button
        className="node nodeRow"
        {...port('tools', 'agent')}
        data-move="tools"
        title={programs.join(' · ')}
        onClick={() => go('free')}
      >
        <Wrench />
        <span>
          <b className="cut">{t('map.cliTools')}</b>
          <small className={expanded ? '' : 'cut'}>
            {inLine(programs, expanded ? programs.length : 4) || t('map.viewPathTools')}
          </small>
        </span>
      </button>
      <FolderCard ctx={ctx} full={expanded} port={port} />
    </>
  )
}
