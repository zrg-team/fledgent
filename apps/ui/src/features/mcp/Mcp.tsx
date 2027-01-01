import type { Route } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import type { ShelfPart } from '../../components/shelf/ShelfHead'
import { useI18n } from '../../i18n/I18nProvider'
import { part } from '../../lib/part'
import { useAsk } from '../../lib/useAsk'
import { useWanted } from '../../lib/wanted'
import { inUse } from '../../lib/ways'
import { WithoutDemand } from '../demand/WithoutDemand'
import type { Dialog } from './catalog'
import { Discover } from './Discover'
import { ForgetKey } from './ForgetKey'
import { Installed } from './Installed'
import { RemoveServer } from './RemoveServer'
import { ServerMenu, type ServerChoice } from './ServerMenu'
import { isOwn } from './standing'

const ServerForm = part(() => import('./ServerForm').then((m) => m.ServerForm))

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
    [menu, chooseServer] = useState<ServerChoice>(),
    [added, mark] = useState<{ id: string; reveal: boolean }>(),
    [receipt, confirmInstall] = useState('')
  useEffect(() => {
    if (!receipt) return
    const timer = setTimeout(() => confirmInstall(''), 5000)
    return () => clearTimeout(timer)
  }, [receipt])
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
    if (!added) return
    const r = rows.find((x) => x.preset === added.id && x.localId && x.enabled)
    if (!r) return
    mark(undefined)
    if (added.reveal) reveal(r.key)
    void ask(r.key)
  }, [added, rows])

  function install(choice: ServerChoice) {
    chooseServer((now) => (now?.button === choice.button ? undefined : choice))
  }
  async function toggle(r: Route) {
    // Its client keeps it. Only the sessions of this project go without it.
    if (isOwn(a, r)) return void (await ctx.send({ op: 'serverUse', key: r.key, used: !inUse(a, r) }))
    // A repo file can run an arbitrary command. Only the review panel can approve it.
    if (!r.enabled) return reveal(r.key)
    await ctx.send({ op: 'route', key: r.key, enabled: false })
  }
  const addOwn = () => askFor({ dialog: 'add' })
  return (
    <div className="page">
      <WithoutDemand ctx={ctx} />
      {receipt && (
        <div role="status">
          <Notice>{receipt}</Notice>
        </div>
      )}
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
          install={install}
          added={(id) => mark({ id, reveal: true })}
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
          install={install}
          choose={(dialog, key) => askFor({ dialog, key })}
        />
      )}
      {menu && (
        <ServerMenu
          ctx={ctx}
          choice={menu}
          close={() => chooseServer((now) => (now === menu ? undefined : now))}
          added={(id) => mark({ id, reveal: false })}
        />
      )}
      {asked?.dialog === 'add' && <ServerForm ctx={ctx} close={close} installed={confirmInstall} />}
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
