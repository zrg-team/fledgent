import { translateText } from '@fledgent/i18n'
import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import type { Ctx } from '../../app/context'
import { ClientPicker } from '../../components/ClientPicker'
import { FlowMap } from '../../components/flow/FlowMap'
import { Notice } from '../../components/Notice'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { onComputer } from '../../lib/agent'
import { names } from '../../lib/clients'
import { refuses } from '../../lib/ways'
import { suppliesOf } from '../demand/rows'
import { useFeatures, type Feature } from '../features/useFeatures'
import { BuiltinNodes } from './BuiltinNodes'
import { ClientNode } from './ClientNode'
import { sessionOf, withSwitches } from './counts'
import { Details } from './Details'
import { KeptNodes } from './KeptNodes'
import { isHalf, portOf, type Selection } from './nodes'
import { OwnNodes } from './OwnNodes'
import { ShellNode } from './ShellNode'
import { SupplyNodes } from './SupplyNodes'
import { Totals } from './Totals'
import { useToolLists } from './useToolLists'

/**
 * One map for the two features that make requests smaller. It reads from left to right: what the project
 * has, how a session gets it, and what the client starts with. Every line follows what the engine does with
 * the switches as they are, see `clients/ways.rs` and `clients/supply.rs`.
 */
export const Freehand = memo(function Freehand({ ctx: app }: { ctx: Ctx }) {
  const { t } = useI18n()
  const features = useFeatures(app),
    demand = features.find((f) => f.id === 'onDemand')!,
    bash = features.find((f) => f.id === 'freehand')!
  // The map answers at once, and does not wait until a switch is saved.
  const a = useMemo(() => withSwitches(app.a, !!demand.on, !!bash.on), [app.a, demand.on, bash.on])
  // The agent can name a client that is not on this computer. Show one that is.
  const mine = onComputer(a),
    client = mine.includes(app.client) ? app.client : (mine[0] ?? app.client),
    ctx = { ...app, a, client }
  const { lists, ask } = useToolLists(app)
  const now = useMemo(() => sessionOf(a, client), [a, client]),
    supplies = useMemo(() => suppliesOf(a, client, t), [a, client, t])

  /** The half that somebody came for. It is marked until they look at something else. */
  const [half, mark] = useState(app.tab),
    [sel, choose] = useState<Selection>()
  useEffect(() => mark(app.tab), [app.tab])
  const open = useCallback((sel: Selection) => {
    mark('')
    choose(sel)
  }, [])
  const close = useCallback(() => choose(undefined), [])
  const shared = { client, now, open }
  return (
    <FlowMap
      name="handBoard"
      place={a.id + '/freehand/' + client}
      label={t('freehand.region')}
      facts={<Totals a={a} client={client} now={now} />}
      tools={
        <>
          <ClientPicker list={mine} client={client} choose={ctx.choose} />
          <Switch text={t('freehand.supplies')} feature={demand} />
          <Switch text={t('freehand.builtin')} feature={bash} />
        </>
      }
      notes={
        <>
          {demand.on && refuses(a, client) && (
            <Notice kind="warn">{t('demand.refuses', { client: names[client] })}</Notice>
          )}
          {bash.on && a.freehand?.issue && (
            <Notice kind="warn">{translateText(a.freehand.issue, t)}</Notice>
          )}
        </>
      }
      content={[supplies, now]}
      columns={(port, board) => [
        <>
          <BuiltinNodes {...shared} port={port} />
          <SupplyNodes {...shared} ctx={ctx} supplies={supplies} lists={lists} port={port} />
        </>,
        <>
          <ShellNode {...shared} ctx={ctx} supplies={supplies} board={board} port={port} />
          <OwnNodes {...shared} supplies={supplies} port={port} />
          <KeptNodes {...shared} port={port} />
        </>,
        <ClientNode {...shared} ctx={ctx} port={port} />,
      ]}
      chosen={sel ? portOf(sel) : isHalf(half) ? half : undefined}
      details={
        sel && (
          <Details
            {...shared}
            ctx={ctx}
            supplies={supplies}
            lists={lists}
            ask={(key) => void ask(key)}
            sel={sel}
            close={close}
          />
        )
      }
    />
  )
})

/** The switch of one feature. Its short name says which half of the map it is about. */
const Switch = ({ text, feature: { name, on, busy, set } }: { text: string; feature: Feature }) => (
  <label className="barSwitch">
    {text}
    <Toggle label={name} on={!!on} disabled={busy} flip={() => set(!on)} />
  </label>
)
