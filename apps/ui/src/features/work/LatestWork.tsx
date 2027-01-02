import { CornerUpLeft } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { modeFor, type WorkArea } from '../../app/modes'
import { useI18n } from '../../i18n/I18nProvider'
import { newest, titleOf, versionOf } from './model'
import { openWork, useDesk } from './store'
import { useWork } from './useWork'

/** From the Overview back to what somebody has worked on last, or else to what was made last. */
export function LatestWork({ ctx }: { ctx: Ctx }) {
  const area = modeFor(ctx.a).work
  return area ? <Latest ctx={ctx} area={area} /> : null
}
function Latest({ ctx, area }: { ctx: Ctx; area: WorkArea }) {
  const { t } = useI18n()
  const desk = useDesk(ctx.a.id)
  const { list } = useWork(ctx.a.id, area.kind, false)
  const item = list?.items.find((x) => x.key === desk.item) ?? list?.items[0]
  if (!item) return null
  const version = versionOf(item, desk.looks[item.key]?.file) ?? newest(item)
  return (
    <button
      className="btn"
      aria-label={t('work.latest') + ' · ' + titleOf(item, list!.items)}
      data-tip={t('work.latest')}
      onClick={() => {
        openWork(ctx.a.id, item.key)
        ctx.go(area.one)
      }}
    >
      <CornerUpLeft />
      <span className="cut">{titleOf(item, list!.items)}</span>
      <small>v{version.n}</small>
    </button>
  )
}
