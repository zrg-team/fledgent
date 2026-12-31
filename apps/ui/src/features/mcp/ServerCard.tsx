import type { Route } from '@fledgent/contracts'
import { BadgeCheck, CirclePlus, Download, Globe, Monitor, PencilLine, Plug, Unplug } from 'lucide-react'
import { Chip } from '../../components/Chip'
import { ShelfCard } from '../../components/shelf/ShelfCard'
import { ShelfMark } from '../../components/shelf/ShelfMark'
import { useI18n } from '../../i18n/I18nProvider'
import { groupIcons, serverIcon } from '../../lib/servers'
import { toolCount } from '../../lib/toolCount'
import { isOnline, itemAbout, itemTitle, type Item } from './items'

/** The name opens details. The action chooses who gets the server. */
export function ServerCard({
  item,
  on,
  open,
  toggle,
  install,
}: {
  item: Item
  /** Its details are open. */
  on: boolean
  open: () => void
  toggle: (r: Route) => void
  install?: (button: HTMLButtonElement) => void
}) {
  const { t } = useI18n()
  const { route: r, preset: p } = item
  const title = itemTitle(item, t),
    online = isOnline(item),
    count = r && toolCount(r)
  const start = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (r?.enabled) toggle(r)
    else if (install) install(e.currentTarget)
    else open()
  }
  return (
    <ShelfCard
      mark={
        <ShelfMark
          icon={r && !p ? serverIcon(r) : groupIcons[item.group]}
          tone={r?.enabled ? 'good' : undefined}
        />
      }
      name={title}
      by={p?.by ?? r?.name}
      about={itemAbout(item, t)}
      chips={
        <>
          <Chip>{t(`toolGroup.${item.group}`)}</Chip>
          {!p && (
            <Chip tone="good">
              <BadgeCheck />
              {t('mcp.readOnly')}
            </Chip>
          )}
          {p?.writes && (
            <Chip tone="warn">
              <PencilLine />
              {t('mcp.canWrite')}
            </Chip>
          )}
        </>
      }
      facts={
        <>
          <span>
            {online ? <Globe /> : <Monitor />}
            {t(online ? 'mcp.place_online' : p ? 'mcp.place_here' : 'common.source_builtin')}
          </span>
          {p && 'command' in p && (
            <span title={t('mcp.place_listed', { runner: p.command })}>
              <Download />
              {p.command}
            </span>
          )}
          {count !== undefined && <span>{t('mcp.toolCount', { count })}</span>}
        </>
      }
      action={
        <button
          className="btn small"
          aria-label={t(r ? (r.enabled ? 'mcp.turnOffNamed' : 'mcp.turnOnNamed') : 'mcp.addNamed', {
            name: title,
          })}
          aria-haspopup={install ? 'menu' : undefined}
          onClick={start}
        >
          {r ? r.enabled ? <Unplug /> : <Plug /> : <CirclePlus />}
          {t(r ? (r.enabled ? 'mcp.turnOff' : 'mcp.turnOn') : 'mcp.add')}
        </button>
      }
      on={on}
      open={open}
    />
  )
}
