import type { Skill } from '@fledgent/contracts'
import { ArrowRight, CircleCheck, CircleX } from 'lucide-react'
import { More } from '../../components/More'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { measured } from './model'

/** Each session that was held back, with the answer before and after. */
export function SessionResults({ s }: { s: Skill }) {
  const { t } = useI18n()
  const sessions = measured(s)
  if (!sessions.length) return null
  return (
    <More title={t('grown.testSessions', { count: sessions.length })}>
      <ul className="grownTests">
        {sessions.map((e) => (
          <li key={e.id} title={e.id}>
            <span>
              {names[e.client]}
              <small>{t('grown.expected', { command: e.expected })}</small>
            </span>
            <Mark right={e.before > 0} />
            <ArrowRight />
            <Mark right={e.after > 0} />
          </li>
        ))}
      </ul>
    </More>
  )
}

function Mark({ right }: { right: boolean }) {
  const { t } = useI18n()
  const Icon = right ? CircleCheck : CircleX
  return (
    <span className={right ? 'markRight' : 'markWrong'}>
      <Icon aria-hidden="true" />
      {t(right ? 'grown.right' : 'grown.wrong')}
    </span>
  )
}
