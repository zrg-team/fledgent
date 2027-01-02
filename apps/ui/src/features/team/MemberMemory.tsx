import { ArrowRight, Brain } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { askFor, usePlace } from '../memory/store'
import { keepsOwn, MemoryChoice } from './MemoryMode'
import type { SectionProps } from './Part'

/** Where a member keeps what it learns, and the way to its notes on the Memory page. */
export function MemberMemory({ ctx, m, update }: SectionProps) {
  const { t } = useI18n()
  const { value: page } = usePlace(ctx.a.id)
  const own = page?.list.filter((n) => n.member === m.id).length
  return (
    <div className="memberMemory">
      <MemoryChoice
        {...{ ctx, m, update }}
        icon={Brain}
        name={t('team.memory')}
        more={own && keepsOwn(m.memory.mode) ? t('team.notes', { count: own }) : undefined}
      />
      <button
        type="button"
        className="link"
        onClick={() => {
          askFor({ member: m.id })
          ctx.go('memory')
        }}
      >
        {t('team.openMemory')}
        <ArrowRight />
      </button>
    </div>
  )
}
