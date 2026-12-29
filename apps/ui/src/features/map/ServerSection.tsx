import { Cable } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { inLine, ResourceRows } from './ResourceRows'
import { Section } from './Section'
import type { SupplyProps } from './Supplies'

/** The MCP servers that this agent may use. */
export function ServerSection({ ctx, open, toggle, port }: SupplyProps) {
  const { t } = useI18n()
  const { a, go } = ctx
  const routes = a.freehand?.routes ?? [],
    servers = routes.filter((r) => r.enabled)
  return (
    <Section
      node="mcp"
      icon={Cable}
      title={t('map.servers')}
      count={servers.length + '/' + routes.length}
      state={inLine(servers.map((r) => r.name)) || t('map.chooseServers')}
      open={open}
      toggle={toggle}
      port={port('mcp', servers.length ? 'agent' : 'agent~')}
    >
      <ResourceRows
        rows={servers.map((r) => ({
          key: r.key,
          name: r.name,
          title: r.description,
          note: <code>{r.transport === 'http' ? 'HTTP' : 'stdio'}</code>,
        }))}
        hint={t('map.chooseServers')}
        open={() => go('mcp')}
      />
    </Section>
  )
}
