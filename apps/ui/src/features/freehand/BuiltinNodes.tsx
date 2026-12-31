import { clientFacts, type Client } from '@fledgent/contracts'
import { Wrench } from 'lucide-react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { countTools, type Session } from './counts'
import { taskIcons, type Open } from './nodes'

/** The client's own tools that Bash can replace, one row for each kind of work. */
export function BuiltinNodes({
  client,
  now: { bash },
  port,
  open,
}: {
  client: Client
  now: Session
  port: Port
  open: Open
}) {
  const { t } = useI18n()
  const { replaced } = clientFacts[client].freehand,
    count = countTools(client).replaced
  return (
    <section className="node" data-move="builtin">
      <h2
        className={bash ? 'nodeHead' : 'nodeHead isQuiet'}
        {...port('builtin', '', replaced.map((x) => 'task-' + x.task).join('\n'))}
        data-group
      >
        <Wrench />
        <strong className="cut">{t('freehand.builtin')}</strong>
        <em>{t(bash ? 'freehand.builtinCount' : 'freehand.keptCount', { count })}</em>
      </h2>
      {replaced.map(({ task, names }) => {
        const Icon = taskIcons[task]
        return (
          <button
            key={task}
            className="nodeRow"
            {...port('task-' + task, bash ? 'shell' : 'own-builtin')}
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
