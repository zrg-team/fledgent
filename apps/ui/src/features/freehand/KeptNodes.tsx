import type { Client } from '@fledgent/contracts'
import { Lock } from 'lucide-react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { names as clientNames } from '../../lib/clients'
import { countTools, keptIn, type Session } from './counts'
import { keptIcons, type Open } from './nodes'

/** Tools that stay with the client, each with the reason Bash does not replace it. */
export function KeptNodes({
  client,
  now: { mode },
  port,
  open,
}: {
  client: Client
  now: Session
  port: Port
  open: Open
}) {
  const { t } = useI18n()
  const strict = mode === 'chosen',
    name = { client: clientNames[client] }
  return (
    <section className="node" data-move="kept">
      <h2 className="nodeHead isQuiet">
        <Lock />
        <strong className="cut">{t('freehand.kept')}</strong>
        <em>{t('freehand.keptCount', { count: countTools(client, strict).kept })}</em>
      </h2>
      {keptIn(client, strict).map(({ task, names }) => {
        const Icon = keptIcons[task],
          why = t(`freehand.kept_${task}Why`, name)
        return (
          <button
            key={task}
            className="nodeRow"
            title={names.join(', ')}
            {...port('kept-' + task, 'client')}
            onClick={() => open({ pane: 'kept', key: task })}
          >
            <Icon />
            <span>
              <b className="cut">{t(`freehand.kept_${task}`, name)}</b>
              <small className="cut" title={why}>
                {why}
              </small>
            </span>
            <em>{names.length}</em>
          </button>
        )
      })}
    </section>
  )
}
