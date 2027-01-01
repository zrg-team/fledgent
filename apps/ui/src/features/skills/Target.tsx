import { clients, type Client, type View } from '@fledgent/contracts'
import { Check, ChevronDown } from 'lucide-react'
import { useRef, useState } from 'react'
import { ClientLogo } from '../../components/ClientLogo'
import { Logo } from '../../components/Logo'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { clientsHere } from '../../lib/here'

export type Place = { clients: Client[]; scope: 'repo' | 'user' }

/** Which clients get a new skill, and in how many folders it works. */
export function Target({
  a,
  place,
  change,
  align = 'right',
}: {
  a: View
  place: Place
  change: (next: Place) => void
  align?: 'left' | 'right'
}) {
  const { t } = useI18n()
  const button = useRef<HTMLButtonElement>(null)
  const [open, show] = useState(false)
  const here = clientsHere(a, place.clients)
  function flip(c: Client) {
    const next = here.filter((x) => place.clients.includes(x) !== (x === c))
    // At least one client has to be left.
    if (next.length) change({ ...place, clients: next })
  }
  const scope = t(`skills.scope_${place.scope}`),
    all = `${t('skills.installFor')}: ${place.clients.map((c) => names[c]).join(', ')} · ${scope}`
  return (
    <>
      <button
        ref={button}
        type="button"
        className="btn target"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={all}
        data-tip={all}
        onClick={() => show(!open)}
      >
        {place.clients.map((c) => (
          <Logo key={c} index={clients.indexOf(c)} />
        ))}
        <b>{scope}</b>
        <ChevronDown />
      </button>
      {open && (
        <Popover
          at={button}
          close={() => show(false)}
          label={t('skills.installFor')}
          align={align}
          role="menu"
          name="targetMenu"
        >
          <h3>{t('skills.installFor')}</h3>
          {here.map((c) => {
            const on = place.clients.includes(c)
            return (
              <button key={c} role="menuitemcheckbox" aria-checked={on} onClick={() => flip(c)}>
                <ClientLogo c={c} />
                {on && <Check />}
              </button>
            )
          })}
          <hr />
          <h3>{t('skills.installIn')}</h3>
          {(['repo', 'user'] as const).map((id) => {
            const on = place.scope === id
            return (
              <button
                key={id}
                role="menuitemradio"
                aria-checked={on}
                onClick={() => change({ ...place, scope: id })}
              >
                <span>
                  {t(`skills.scope_${id}`)}
                  <small>{t(`skills.scopeNote_${id}`)}</small>
                </span>
                {on && <Check />}
              </button>
            )
          })}
        </Popover>
      )}
    </>
  )
}
