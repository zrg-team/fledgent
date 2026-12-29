import type { Route } from '@fledgent/contracts'
import { ArrowRight, CirclePlus, ExternalLink, Plug, Unplug } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Facts } from '../../components/details/Facts'
import { Notice } from '../../components/Notice'
import { CheckList, worstFirst } from '../../components/shelf/CheckList'
import { ShelfMark } from '../../components/shelf/ShelfMark'
import { useI18n } from '../../i18n/I18nProvider'
import { commandLine } from '../../lib/commands'
import { groupIcons, serverIcon } from '../../lib/servers'
import { presetChecks, routeChecks } from './checks'
import { Command } from './Command'
import { isOnline, itemAbout, itemTitle, versionOf, type Item } from './items'
import { ServerCommands } from './ServerCommands'
import { standingOf } from './standing'
import { useAdd } from './useAdd'

/** Everything there is to know before a server is added or turned on. */
export function ServerDetails({
  ctx,
  item,
  close,
  toggle,
  reveal,
  added,
}: {
  ctx: Ctx
  item: Item
  close: () => void
  toggle: (r: Route) => void
  reveal: (key: string) => void
  added: (id: string) => void
}) {
  const { t } = useI18n()
  const { route: r, preset: p } = item
  const add = useAdd(ctx, p, added)
  return (
    <DetailsPanel of={item.id} close={close}>
      <DetailsTitle
        mark={
          <ShelfMark
            icon={r && !p ? serverIcon(r) : groupIcons[item.group]}
            tone={r?.enabled ? 'good' : undefined}
          />
        }
        kind={p ? t('mcp.by', { by: p.by }) : t('common.source_builtin')}
      >
        {itemTitle(item, t)}
      </DetailsTitle>
      <p>{itemAbout(item, t)}</p>
      {p && (
        <a className="link" href={'https://' + p.site} target="_blank" rel="noreferrer">
          {t('mcp.openSource')} <ExternalLink />
        </a>
      )}
      <Facts
        rows={[
          [t('mcp.task'), t(`toolGroup.${item.group}`)],
          [t('mcp.colPlace'), t(isOnline(item) ? 'mcp.place_online' : 'mcp.place_here')],
          [t('mcp.license'), p && 'license' in p && p.license],
          [t('mcp.version'), p && !r && versionOf(p)],
          [t('mcp.tool'), r?.tool && <code>{r.tool}</code>],
        ]}
      />
      <section>
        <h3>{t('mcp.checksTitle')}</h3>
        <CheckList
          items={worstFirst(
            r ? routeChecks(t, r, standingOf(r, undefined, ctx)) : p ? presetChecks(t, p) : [],
          )}
        />
      </section>
      {r ? (
        <ServerCommands ctx={ctx} r={r} />
      ) : p && 'url' in p ? (
        <Command ctx={ctx} label={t('mcp.address')} text={p.url} />
      ) : (
        p && (
          <Command
            ctx={ctx}
            label={t('mcp.startCommand')}
            text={commandLine([p.command, ...p.args]) + (add.asks ? ' …' : '')}
          />
        )
      )}
      <form
        className="installBar"
        onSubmit={(e) => {
          e.preventDefault()
          if (r) toggle(r)
          else void add.start()
        }}
      >
        {!r && add.asks && (
          <label>
            {t('mcp.folder')}
            <input
              required
              maxLength={512}
              placeholder={ctx.a.root}
              value={add.folder}
              onChange={(e) => add.setFolder(e.target.value)}
            />
          </label>
        )}
        {!r && add.missing && <Notice kind="warn">{t('mcp.missingRunner', add.missing)}</Notice>}
        {add.error && <Notice kind="warn">{add.error}</Notice>}
        {p && !r?.enabled && <small>{t('mcp.trustNote')}</small>}
        {r?.enabled && (
          <button className="btn" type="button" onClick={() => reveal(r.key)}>
            {t('mcp.openRow')}
            <ArrowRight />
          </button>
        )}
        {r ? (
          <button className={r.enabled ? 'btn' : 'btn primary'} disabled={!!r.issue}>
            {r.enabled ? <Unplug /> : <Plug />}
            {t(r.enabled ? 'mcp.turnOffFor' : 'mcp.turnOnFor', { name: ctx.a.name })}
          </button>
        ) : (
          <button className="btn primary" disabled={!!add.missing || add.pending}>
            <CirclePlus />
            {t(add.pending ? 'mcp.adding' : 'mcp.addOn')}
          </button>
        )}
      </form>
    </DetailsPanel>
  )
}
