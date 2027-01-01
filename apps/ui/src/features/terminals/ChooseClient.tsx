import type { Client, View } from '@fledgent/contracts'
import type { ReactNode } from 'react'
import { Choices } from '../../components/Choices'
import { ClientLogo } from '../../components/ClientLogo'
import { Pick } from '../../components/Pick'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { clientsHere, startState } from '../../lib/here'

/** The clients on this computer, and how each one is. The chosen one stays even when it is gone. */
export function ChooseClient({
  a,
  chosen,
  choose,
  disabled,
  children,
}: {
  a: View
  chosen: Client
  choose: (c: Client) => void
  disabled?: boolean
  children?: ReactNode
}) {
  const { t } = useI18n()
  const list = clientsHere(a, [chosen])
  const label = t('common.client')
  const issue = (c: Client) => {
    const state = startState(a, c)
    return state === 'ready' ? undefined : t(`terminals.client_${state}`)
  }
  return (
    <div className="startClientLine">
      <span className="formName">{label}</span>
      {list.length === 1 ? (
        <span className="startSingle flex">
          <ClientLogo c={chosen} />
        </span>
      ) : list.length > 3 ? (
        <Pick
          label={label}
          chosen={chosen}
          choose={choose}
          disabled={disabled}
          items={list.map((id) => ({
            id,
            name: names[id],
            mark: <ClientLogo c={id} bare />,
            about: issue(id),
          }))}
        />
      ) : (
        <Choices
          label={label}
          name="startClients"
          chosen={chosen}
          choose={choose}
          items={list.map((c) => {
            const problem = issue(c)
            return {
              id: c,
              disabled,
              tip: problem ? names[c] + ' · ' + problem : names[c],
              name: (
                <>
                  <ClientLogo c={c} bare />
                  {c === chosen && <b className="cut">{names[c]}</b>}
                  {problem && <i className="startClientIssue" />}
                </>
              ),
            }
          })}
        />
      )}
      {children}
    </div>
  )
}
