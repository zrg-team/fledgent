import { Cable } from 'lucide-react'
import { useI18n } from '../../../i18n/I18nProvider'
import type { DetailsProps } from '../Details'
import { servers, type Session } from '../model'
import { ofTask, sumOf } from '../resources'
import { StopTask } from '../StopTask'
import { OfSession } from './parts'

/** The MCP servers of a session, and what each of them takes. */
export function ServersPane({ ctx, s, open }: DetailsProps & { s: Session }) {
  const { t, fmt } = useI18n()
  const list = servers(s)
  return (
    <>
      <OfSession s={s} open={open} />
      <h2>{t('running.kind_server', { count: list.length })}</h2>
      <p>{t('running.serversBody')}</p>
      <ul className="rowList">
        {list.map((x) => {
          const sum = sumOf(ofTask(s, x.id))
          return (
            <li key={x.id} className="row openRow">
              <span className="tile">
                <Cable />
              </span>
              <button
                className="rowOpen"
                onClick={() => open({ pane: 'task', session: s.id, id: x.id })}
              >
                <b>{x.title}</b>
                <small>
                  {fmt.bytes(sum.memory)} · {fmt.percent(sum.cpu / 100)} ·{' '}
                  {t('running.processes', { count: sum.count })}
                </small>
              </button>
              <StopTask session={s.id} task={x} sum={sum} />
            </li>
          )
        })}
      </ul>
      <button className="link" onClick={() => ctx.go('mcp')}>
        {t('running.toServers')}
      </button>
    </>
  )
}
