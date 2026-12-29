import type { Route } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import type { ShelfPart } from '../../components/shelf/ShelfHead'
import { useI18n } from '../../i18n/I18nProvider'
import { useAsk } from '../../lib/useAsk'
import { useWanted } from '../../lib/wanted'
import { FreehandOff } from '../freehand/FreehandOff'
import type { Dialog } from './catalog'
import { Discover } from './Discover'
import { ForgetKey } from './ForgetKey'
import { Installed } from './Installed'
import { RemoveServer } from './RemoveServer'
import { ServerForm } from './ServerForm'

/** Look after the MCP servers of this agent, and find and add more. The Skills page works the same way. */
export function Mcp({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a } = ctx
  const rows = a.freehand?.routes ?? []
  const [part, show] = useState<ShelfPart>(ctx.tab === 'discover' ? 'discover' : 'installed'),
    /** The server whose details are open, by its key. */
    [opened, open] = useState<string>(),
    /** A question about one server. */
    [asked, askFor] = useState<{ dialog: Dialog; key?: string }>(),
    [added, mark] = useState('')
  const { lists, ask, askAll } = useAsk(ctx)
  const chosen = rows.find((r) => r.key === asked?.key)

  const close = () => askFor(undefined)
  /** Shows one server in the list of this agent, with everything known about it. */
  function reveal(key: string) {
    show('installed')
    open(key)
  }
  useWanted('server', reveal)
  // A server from the list is started right after it is added, to download and check it.
  useEffect(() => {
    const r = rows.find((x) => x.preset === added && x.localId && x.enabled)
    if (!r) return
    mark('')
    reveal(r.key)
    void ask(r.key)
  }, [added, rows])

  async function toggle(r: Route, confirmed = false) {
    // A file of the repo can start any program, so it has to be read first.
    if (r.projectFile && !r.enabled && !confirmed) return reveal(r.key)
    await ctx.send({ op: 'route', key: r.key, enabled: !r.enabled })
  }
  const addOwn = () => askFor({ dialog: 'add' })
  return (
    <div className="page">
      <FreehandOff ctx={ctx}>{t('mcp.freehandOff')}</FreehandOff>
      {a.freehand?.warnings?.map((x, i) => (
        <Notice kind="warn" key={i}>
          {translateText(x, t)}
        </Notice>
      ))}
      {part === 'discover' ? (
        <Discover
          ctx={ctx}
          rows={rows}
          show={show}
          toggle={toggle}
          addOwn={addOwn}
          reveal={reveal}
          added={mark}
        />
      ) : (
        <Installed
          ctx={ctx}
          show={show}
          lists={lists}
          ask={ask}
          askAll={askAll}
          opened={opened}
          open={open}
          toggle={toggle}
          addOwn={addOwn}
          choose={(dialog, key) => askFor({ dialog, key })}
        />
      )}
      {asked?.dialog === 'add' && <ServerForm ctx={ctx} close={close} />}
      {asked?.dialog === 'edit' && chosen && <ServerForm ctx={ctx} close={close} edit={chosen} />}
      {asked?.dialog === 'forget' && chosen?.localId && chosen.locked && (
        <ForgetKey ctx={ctx} chosen={chosen} close={close} />
      )}
      {asked?.dialog === 'remove' && chosen?.localId && (
        <RemoveServer ctx={ctx} chosen={chosen} close={close} />
      )}
    </div>
  )
}
