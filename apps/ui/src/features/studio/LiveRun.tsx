import { clients, type TerminalState, type Trial } from '@fledgent/contracts'
import { Square } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Logo } from '../../components/Logo'
import { More } from '../../components/More'
import { Terminal } from '../../components/Terminal'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { terminal } from '../../services/api'
import { ReviewBar, ReviewCard } from '../grow/ReviewCard'
import { Elapsed } from '../running/Elapsed'
import { SessionSet } from './SessionSet'

/** The client answers in a terminal on this page. Nothing has to be opened or typed. */
export function LiveRun({ ctx, trial, run }: { ctx: Ctx; trial: Trial; run: TerminalState }) {
  const { t } = useI18n()
  const [stopping, setStopping] = useState(false)
  function stop() {
    setStopping(true)
    // The answer of the terminal itself then ends this view.
    terminal.stop(run.id).catch(ctx.refresh)
  }
  return (
    <ReviewCard
      title={t('studio.checkWithClient')}
      about={t('studio.runningHint')}
      path={{ drafted: 1, tested: 0, added: 0 }}
    >
      <div className="draftBody">
        <Terminal key={run.id} id={run.id} label={t('studio.terminal')} ended={ctx.refresh} />
        <More title={t('studio.split')}>
          <SessionSet trial={trial} />
        </More>
      </div>
      <ReviewBar>
        <span className="reviewClient">
          <Logo index={clients.indexOf(run.client)} />
          <b>{names[run.client]}</b>
          <Elapsed since={run.since} />
        </span>
        <div className="reviewActs">
          <button className="btn" disabled={stopping} onClick={stop}>
            <Square />
            {t('studio.stop')}
          </button>
        </div>
      </ReviewBar>
    </ReviewCard>
  )
}
