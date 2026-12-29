import type { Check } from '@fledgent/contracts'
import { ClipboardCheck } from 'lucide-react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { Section } from './Section'

/** The commands that check a change, with how often they passed in the sessions. */
export function CommandSection({
  commands,
  expanded,
  reading,
  open,
  toggle,
  port,
  show,
}: {
  commands: Check[]
  expanded: boolean
  /** The sessions are being read for the first time. */
  reading: boolean
  open: boolean
  toggle: () => void
  port: Port
  show: (key: string) => void
}) {
  const { t } = useI18n()
  const none = t(reading ? 'common.reading' : 'map.noCommands')
  return (
    <Section
      icon={ClipboardCheck}
      title={t('map.checkCommands')}
      count={!reading && commands.length}
      state={commands.map((c) => c.command).join(' · ') || none}
      open={open}
      toggle={toggle}
      port={port('commands', commands.length ? 'agent' : 'agent~')}
    >
      {commands.length ? (
        <div className="nodeLines">
          {commands.map((c) => (
            <button key={c.id} className="nodeLine" onClick={() => show(c.id)}>
              <span>
                <code className="cut">{c.command}</code>
                {expanded && <small>{c.sessions.join(' · ')}</small>}
              </span>
              <em>{t('map.passFail', { passes: c.passes, fails: c.fails })}</em>
            </button>
          ))}
        </div>
      ) : (
        <small>{none}</small>
      )}
    </Section>
  )
}
