import { translateText } from '@fledgent/i18n'
import { memo, useCallback, useState } from 'react'
import type { Ctx } from '../../app/context'
import { FlowMap } from '../../components/flow/FlowMap'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { onComputer } from '../../lib/agent'
import { names } from '../../lib/clients'
import { BuiltinNodes } from './BuiltinNodes'
import { ClientNode } from './ClientNode'
import { ClientPicker } from './ClientPicker'
import { Details } from './Details'
import { FreehandOff } from './FreehandOff'
import { KeptNodes } from './KeptNodes'
import { portOf, type Selection } from './nodes'
import { ServerNodes } from './ServerNodes'
import { ShellNode } from './ShellNode'
import { Totals } from './Totals'
import { useToolLists } from './useToolLists'

/** A map of what Freehand does: many tools go in, Bash and the few it cannot replace come out. */
export const Freehand = memo(function Freehand({ ctx: app }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a } = app
  // The agent can name a client that is not on this computer. Show one that is.
  const mine = onComputer(a),
    client = mine.includes(app.client) ? app.client : (mine[0] ?? app.client),
    ctx = { ...app, client }
  const [sel, open] = useState<Selection>()
  const close = useCallback(() => open(undefined), [])
  const { lists, ask } = useToolLists(ctx)
  const problems = [a.freehand?.issue, ...(a.freehand?.warnings ?? [])].filter((x) => !!x)
  return (
    <FlowMap
      name="handBoard"
      place={a.id + '/freehand/' + client}
      label={t('freehand.region')}
      facts={<Totals ctx={ctx} />}
      tools={<ClientPicker list={mine} client={client} choose={ctx.choose} />}
      notes={
        <>
          <FreehandOff ctx={ctx}>{t('freehand.off', { client: names[client] })}</FreehandOff>
          {problems.map((x, i) => (
            <Notice kind="warn" key={i}>
              {translateText(x, t)}
            </Notice>
          ))}
        </>
      }
      content={[a, client]}
      columns={(port, board) => [
        <>
          <BuiltinNodes client={client} port={port} open={open} />
          <ServerNodes ctx={ctx} lists={lists} port={port} open={open} />
        </>,
        <>
          <ShellNode ctx={ctx} lists={lists} board={board} port={port} open={open} />
          <KeptNodes client={client} port={port} open={open} />
        </>,
        <ClientNode ctx={ctx} port={port} open={open} />,
      ]}
      chosen={sel && portOf(sel)}
      details={sel && <Details ctx={ctx} sel={sel} lists={lists} ask={ask} close={close} />}
    />
  )
})
