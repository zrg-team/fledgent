import { clientFacts, type Client } from '@fledgent/contracts'
import { Wrench } from 'lucide-react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { taskIcons, type Open } from './nodes'

/** The client's own tools that Bash replaces, one row for each kind of work. */
export function BuiltinNodes({ client, port, open }: { client: Client; port: Port; open: Open }) {
  const { t } = useI18n()
  const { replaced } = clientFacts[client].freehand
  return (
    <section className="node" data-move="builtin">
      <h2 className="nodeHead">
        <Wrench />
        <strong className="cut">{t('freehand.builtin')}</strong>
        <em>
          {t('freehand.builtinCount', { count: replaced.reduce((n, x) => n + x.names.length, 0) })}
        </em>
      </h2>
      {replaced.map(({ task, names }) => {
        const Icon = taskIcons[task]
        return (
          <button
            key={task}
            className="nodeRow"
            {...port('task-' + task, 'shell')}
            onClick={() => open({ pane: 'task', key: task })}
          >
            <Icon />
            <span>
              <b className="cut">{t(`freehand.task_${task}`)}</b>
              <small className="cut" title={names.join(', ')}>
                {names.join(' · ')}
              </small>
            </span>
            <em>{names.length}</em>
          </button>
        )
      })}
    </section>
  )
}
