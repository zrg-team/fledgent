import { clients, type Guides, type SyncLook } from '@fledgent/contracts'
import { Plug, Plus, Users } from 'lucide-react'
import { memo } from 'react'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { Alike } from './Alike'
import type { Shared } from './Board'
import { ClientFacts, ClientRow } from './Client'
import { addable, connected } from './model'
import { Quick } from './parts'

/** The clients that work with what the project knows. The others only show up to be added. */
export const Clients = memo(function Clients({
  look,
  ...shared
}: Shared & { guides?: Guides; look?: SyncLook }) {
  const { t } = useI18n()
  const { ctx, folds, port } = shared,
    { a } = ctx
  const own = connected(a),
    others = addable(a),
    adding = others.length > 0 && folds.isOpen('in-clients')
  const turn = () => folds.toggle('in-clients')
  return (
    <div className="node" data-move="clients">
      <div className="nodeHead isQuiet whHead">
        <Users />
        <strong>{t('overview.clients')}</strong>
        {others.length > 0 && own.length > 0 && (
          <Quick icon={Plus} name={t('way.add')} tip={t('overview.addClient')} act={turn} />
        )}
      </div>
      {own.map((c) => (
        <div key={c} className="nodePart" {...port('dest-' + c)}>
          <ClientRow {...shared} c={c} />
          {folds.isOpen('client-' + c) && <ClientFacts {...shared} c={c} />}
        </div>
      ))}
      <Alike ctx={ctx} folds={folds} look={look} auto={shared.alone.on.sync} />
      {!own.length && (
        <div className="nodePart whNone" {...port('clients')}>
          <small>{t('overview.noClient')}</small>
          {!adding && others.length > 0 && (
            <div className="whActs">
              <Quick icon={Plus} as="main" name={t('overview.addClient')} act={turn} />
            </div>
          )}
        </div>
      )}
      {adding && (
        <div className="nodePart whOthers">
          {others.map((c) => (
            <div key={c} className="nodeLine isFact">
              <Logo index={clients.indexOf(c)} />
              <span className="cut">{names[c]}</span>
              {a.scan.totals[c] > 0 && <em>{t('common.sessions', { count: a.scan.totals[c] })}</em>}
              <Quick
                icon={Plug}
                name={t('overview.connect')}
                disabled={ctx.working}
                act={() => ctx.send({ op: 'install', client: c })}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
})
