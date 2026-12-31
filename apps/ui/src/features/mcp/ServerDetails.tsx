import type { Route } from '@fledgent/contracts'
import { ArrowRight, ExternalLink, Unplug } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Facts } from '../../components/details/Facts'
import { CheckList, worstFirst } from '../../components/shelf/CheckList'
import { ShelfMark } from '../../components/shelf/ShelfMark'
import { useI18n } from '../../i18n/I18nProvider'
import { commandLine } from '../../lib/commands'
import { groupIcons, serverIcon } from '../../lib/servers'
import { AddToMember } from '../team/AddToMember'
import { presetChecks, routeChecks } from './checks'
import { Command } from './Command'
import { isOnline, itemAbout, itemTitle, versionOf, type Item } from './items'
import { AddPreset, EnableServer } from './EnableServer'
import { ServerCommands } from './ServerCommands'
import { standingOf } from './standing'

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
      {r &&
        !r.issue &&
        (r.enabled ? (
          <AddToMember ctx={ctx} kind="servers" name={r.name} />
        ) : (
          <EnableServer ctx={ctx} r={r} />
        ))}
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
            text={commandLine([p.command, ...p.args]) + ('folder' in p && p.folder ? ' …' : '')}
          />
        )
      )}
      {r?.enabled && (
        <div className="installBar">
          <button className="btn" type="button" onClick={() => reveal(r.key)}>
            {t('mcp.openRow')}
            <ArrowRight />
          </button>
          <button className="btn" disabled={!!r.issue} onClick={() => toggle(r)}>
            <Unplug />
            {t('mcp.turnOffFor', { name: ctx.a.name })}
          </button>
        </div>
      )}
      {!r && p && <AddPreset ctx={ctx} preset={p} added={added} />}
    </DetailsPanel>
  )
}
