import type { Check, Note, Skill } from '@fledgent/contracts'
import { ArrowUpRight, Sprout } from 'lucide-react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { type Grown, grownOf } from '../grown/model'
import { CommandSection } from './CommandSection'
import { DocumentSection } from './DocumentSection'
import type { Opened, SectionId } from './sections'
import { SessionSection } from './SessionSection'

export type SectionProps = {
  ctx: Ctx
  /** The skills that have grown from here. */
  list: Grown[]
  expanded: boolean
  open: boolean
  toggle: () => void
  port: Port
  lineage: (s: Skill) => void
}

/** All that has grown in one node, with a part for each source. The parts are closed at first. */
export function GrowCard({
  ctx,
  commands,
  expanded,
  opened,
  toggle,
  port,
  lineage,
  inspect,
  command,
}: {
  ctx: Ctx
  commands: Check[]
  expanded: boolean
  opened: Opened
  toggle: (id: SectionId) => void
  port: Port
  lineage: (s: Skill) => void
  inspect: (n: Note) => void
  command: (key: string) => void
}) {
  const { t } = useI18n()
  const all = grownOf(ctx.a, t)
  const part = (id: SectionId) => ({ open: opened.has(id), toggle: () => toggle(id) })
  const shared = { ctx, expanded, port, lineage }
  return (
    <div className="node main" data-move="grown">
      <button className="nodeHead" onClick={() => ctx.go('grown')}>
        <Sprout />
        <strong>{t('app.page_grown')}</strong>
        <em>{t('map.skillCount', { count: all.length })}</em>
        <ArrowUpRight />
      </button>
      <SessionSection
        {...shared}
        {...part('sessions')}
        list={all.filter((g) => !g.fromDocument)}
        inspect={inspect}
      />
      <DocumentSection {...shared} {...part('documents')} list={all.filter((g) => g.fromDocument)} />
      <CommandSection
        {...part('commands')}
        commands={commands}
        expanded={expanded}
        reading={ctx.firstRead}
        port={port}
        show={command}
      />
    </div>
  )
}
