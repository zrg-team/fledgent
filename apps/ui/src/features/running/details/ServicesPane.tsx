import { clients, type LiveService, type LiveServiceUser } from '@fledgent/contracts'
import { Plug, ChevronRight, Terminal } from 'lucide-react'
import { Logo } from '../../../components/Logo'
import { useI18n } from '../../../i18n/I18nProvider'
import { elapsed } from '../../../lib/elapsed'
import { names } from '../../../lib/clients'
import { useMoment } from '../../../lib/useSecond'
import type { Session } from '../model'
import type { Open } from '../nodes'
import { isOpen, lastOf, userOf } from '../services'
import { Part } from './parts'

/** What the project uses and does not own. There is no way to stop it, because others can need it. */
export function ServicesPane({
  list,
  sessions,
  open,
}: {
  list: LiveService[]
  sessions: Session[]
  open: Open
}) {
  const { t } = useI18n()
  return (
    <>
      <div className="eyeline">{t('services.count', { count: list.length })}</div>
      <h2>{t('services.title')}</h2>
      <p>{t('services.body')}</p>
      {list.map((s) => (
        <section key={s.id}>
          <div className="rnService rnBox" data-mood={isOpen(s) ? 'on' : 'off'}>
            <span className="tile">
              <Plug />
            </span>
            <span>
              <b className="cut">{s.name ?? s.program ?? t('services.noName')}</b>
              <small>
                <em>{isOpen(s) ? t('services.now') : <Before at={lastOf(s)} />}</em>
                {' · '}
                <code>{s.id}</code>
                {s.name && s.program && ' · ' + s.program}
                {s.host && ' · ' + t('services.elsewhere')}
              </small>
            </span>
          </div>
          <Part name={t('services.usedBy')}>
            <ul className="rowList">
              {s.by.map((user) => (
                <User
                  key={[user.session, user.task, user.program, user.label].join()}
                  user={user}
                  sessions={sessions}
                  open={open}
                />
              ))}
            </ul>
          </Part>
        </section>
      ))}
    </>
  )
}
function Before({ at }: { at: number }) {
  const { t } = useI18n()
  return t('services.before', { time: useMoment((now) => elapsed(t, now - at)) })
}
function User({ user, sessions, open }: { user: LiveServiceUser; sessions: Session[]; open: Open }) {
  const { t } = useI18n()
  const { s, title, about, to } = userOf(user, sessions)
  return (
    <li>
      <button onClick={() => open(to)} title={about || undefined}>
        {s ? <Logo index={clients.indexOf(s.client)} /> : <Terminal />}
        <span className="rnUser">
          <b className="cut">{title ?? (s ? names[s.client] : t('running.outside'))}</b>
          {about && <code className="cut">{about}</code>}
        </span>
        <ChevronRight />
      </button>
    </li>
  )
}
