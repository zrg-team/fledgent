import type { Guides, SyncLook } from '@fledgent/contracts'
import { Users } from 'lucide-react'
import { memo } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { AddClient } from '../clients/AddClient'
import { Allowance, WorkCount } from '../clients/ClientHealth'
import { useClientWork } from '../clients/useClientWork'
import { Alike } from './Alike'
import type { Shared } from './Board'
import { ClientFacts, ClientRow } from './Client'
import { connected } from './model'

/** Keep current work and credit visible even when the profile details are folded. */
export const Clients = memo(function Clients({
  look,
  ...shared
}: Shared & { guides?: Guides; look?: SyncLook }) {
  const { t } = useI18n()
  const { ctx, folds, port, whole } = shared
  const own = connected(ctx.a)
  const { work } = useClientWork(ctx.a.id, whole.runs)
  return (
    <div className="node" data-move="clients">
      <div className="nodeHead isQuiet whHead">
        <Users />
        <strong>{t('overview.clients')}</strong>
        <em>{own.length}</em>
        <AddClient ctx={ctx} />
      </div>
      {own.map((c) => (
        <div key={c} className="nodePart" {...port('dest-' + c)}>
          <ClientRow {...shared} c={c} />
          <div className="whClientHealth">
            <WorkCount c={c} work={work} />
            <Allowance ctx={ctx} c={c} plans={whole.plans} asking={whole.asking} />
          </div>
          {folds.isOpen('client-' + c) && <ClientFacts {...shared} c={c} />}
        </div>
      ))}
      <Alike ctx={ctx} folds={folds} look={look} auto={shared.alone.on.sync} />
      {!own.length && (
        <div className="nodePart whNone" {...port('clients')}>
          <small>{t('overview.noClient')}</small>
        </div>
      )}
    </div>
  )
})
