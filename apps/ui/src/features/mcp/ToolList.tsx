import type { Route } from '@fledgent/contracts'
import { useI18n } from '../../i18n/I18nProvider'
import { meta } from '../../lib/servers'

/** The tools of a server. Built-in ones are known, others are listed after a check. */
export function ToolList({ r, checking }: { r: Route; checking: boolean }) {
  const { t } = useI18n()
  const known = meta(r),
    tools = known ? [{ name: known.tool, description: t(`toolAbout.${known.tool}`) }] : r.tools
  return (
    <section>
      <h3>{tools ? t('freehand.serverTools', { count: tools.length }) : t('mcp.colTools')}</h3>
      {!tools ? (
        <small>{t(checking ? 'freehand.serverCounting' : 'mcp.toolsNever')}</small>
      ) : (
        tools.length > 0 && (
          <ul className="rowList serverTools">
            {tools.map((x) => (
              <li className="row" key={x.name}>
                <span>
                  <code>{x.name}</code>
                  <small>{x.description}</small>
                </span>
              </li>
            ))}
          </ul>
        )
      )}
    </section>
  )
}
