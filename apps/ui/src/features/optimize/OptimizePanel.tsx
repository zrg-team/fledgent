import { clients } from '@fledgent/contracts'
import { Maximize2, Plus, Sparkles, X } from 'lucide-react'
import type { CSSProperties } from 'react'
import type { Ctx } from '../../app/context'
import { Choices } from '../../components/Choices'
import { Beside } from '../../components/details/Beside'
import { Logo } from '../../components/Logo'
import { Splitter } from '../../components/Splitter'
import { useI18n } from '../../i18n/I18nProvider'
import { onComputer } from '../../lib/agent'
import { names } from '../../lib/clients'
import { Pane } from '../terminals/Pane'
import { Begin } from './Begin'
import { NextRequests } from './NextRequests'
import type { Optimize } from './useOptimize'

/** The terminal of the session that improves this agent. The overview stays in view beside it. */
export function OptimizePanel({ ctx, now }: { ctx: Ctx; now: Optimize }) {
  const { t } = useI18n()
  const { a } = ctx
  const { client, session, width } = now
  const here = onComputer(a),
    shown = now.starting || now.problem ? undefined : session
  return (
    <Beside
      name="optimizePanel"
      label={t('optimize.title')}
      style={width ? ({ '--optimize': width + 'px' } as CSSProperties) : undefined}
      // Escape is meant for the agent in the terminal and must not change the page.
      onKeyDown={(e) => e.key === 'Escape' && e.stopPropagation()}
    >
      <Splitter resize={now.setWidth} />
      <header>
        <span className="tile" data-tone="good">
          <Sparkles />
        </span>
        <span className="optimizeTitle">
          <b className="cut">{t('optimize.title')}</b>
          <small className="cut" title={t('optimize.about')}>
            {t('optimize.asks')}
          </small>
        </span>
        {here.length > 1 && (
          <Choices
            label={t('common.client')}
            items={here.map((c) => ({
              id: c,
              name: <Logo index={clients.indexOf(c)} />,
              tip: names[c],
              disabled: now.starting,
            }))}
            chosen={client}
            choose={now.choose}
          />
        )}
        {session?.ended && (
          <button
            className="iconBtn small"
            data-tip={t('optimize.again')}
            aria-label={t('optimize.again')}
            disabled={now.starting}
            onClick={now.fresh}
          >
            <Plus />
          </button>
        )}
        {session && (
          <button
            className="iconBtn small"
            data-tip={t('optimize.enlarge')}
            aria-label={t('optimize.enlarge')}
            onClick={() => ctx.openTerminal(session.id)}
          >
            <Maximize2 />
          </button>
        )}
        <button
          className="iconBtn small"
          data-tip={t('common.close')}
          aria-label={t('common.close')}
          onClick={() => now.show(false)}
        >
          <X />
        </button>
      </header>
      <div className="optimizeRoom" ref={now.place}>
        {shown ? (
          <Pane key={shown.id} ctx={ctx} x={shown} active agent={a.id} />
        ) : (
          <Begin ctx={ctx} now={now} />
        )}
      </div>
      {shown && !shown.ended && <NextRequests key={shown.id} ctx={ctx} x={shown} />}
    </Beside>
  )
}
