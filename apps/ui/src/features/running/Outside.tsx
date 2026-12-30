import type { Live } from '@fledgent/contracts'
import { AppWindow, CodeXml, Unplug } from 'lucide-react'
import { memo } from 'react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { Elapsed } from './Elapsed'
import type { Open } from './nodes'

const shown = 4

/** What runs in the folder without an agent: a server in a terminal, the helpers of an editor. */
export const Outside = memo(function Outside({
  live,
  port,
  open,
}: {
  live: Live
  port: Port
  open: Open
}) {
  const { t } = useI18n()
  const editor = live.programs.filter((p) => p.editor)
  const rest = live.programs.filter((p) => !p.editor)
  // Those that an agent left behind come first: nobody else will notice them.
  rest.sort((a, b) => Number(b.left) - Number(a.left) || b.load.memory - a.load.memory)
  return (
    <button
      className="node rnOutside"
      {...port('outside')}
      data-move="outside"
      onClick={() => open({ pane: 'outside' })}
    >
      <span className="rnOutsideHead">
        <AppWindow />
        <b>{t('running.outside')}</b>
      </span>
      {rest.slice(0, shown).map((p) => (
        <span
          className="rnPill"
          data-left={p.left}
          data-glide={'program ' + p.pid}
          key={p.pid}
          title={p.label}
        >
          {p.left && <Unplug />}
          <code className="cut">{p.label}</code>
          <Elapsed since={p.since} />
        </span>
      ))}
      {rest.length > shown && (
        <span className="rnPill">{t('running.more', { count: rest.length - shown })}</span>
      )}
      {editor.length > 0 && (
        <span className="rnPill">
          <CodeXml />
          {t('running.editorHelpers', { count: editor.length })}
        </span>
      )}
    </button>
  )
})
