import { ownDraftTests, testsLeft, type View } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import type { ComponentType, ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { running, untested } from '../../lib/evaluation'

/** Why new skills are not tested right now, and when that goes on. Mostly there is nothing to say. */
export function TestNote({
  a,
  as: Box,
}: {
  a: View
  as: ComponentType<{ children: ReactNode; kind?: string }>
}) {
  const { t } = useI18n()
  const auto = !!a.grow?.documents,
    { halted } = a.documents ?? {}
  if (running(a, 'documents') || a.documents?.queue) return null
  if (halted)
    return (
      <Box kind="warn">
        {translateText(halted.problem, t)} {t(auto ? 'review.halted' : 'review.haltedByHand')}
      </Box>
    )
  const count = untested(a).length
  if (!auto || !count || testsLeft(a.grow)) return null
  return <Box>{t('review.tomorrow', { count, most: ownDraftTests })}</Box>
}
