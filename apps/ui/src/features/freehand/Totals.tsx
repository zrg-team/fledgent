import type { Client, View } from '@fledgent/contracts'
import { Fact } from '../../components/PageBar'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { amount, nativeSession, unknown, type Session } from './counts'

/** The point of the page in one line: this many tools become that many, and where they come from. */
export function Totals({ a, client, now }: { a: View; client: Client; now: Session }) {
  const { t, fmt } = useI18n()
  const all = nativeSession(a, client),
    before = amount(fmt, all.total)
  const same = !now.bash && now.mode === 'off'
  return (
    <>
      <Fact>
        {same
          ? t('freehand.each', { count: before })
          : t('freehand.becomes', { before, after: amount(fmt, now.total) })}
      </Fact>
      <Fact>
        {t(unknown(all.direct) ? 'freehand.fromSome' : 'freehand.from', {
          client: names[client],
          own: all.own,
          servers: amount(fmt, all.direct),
        })}
      </Fact>
    </>
  )
}
