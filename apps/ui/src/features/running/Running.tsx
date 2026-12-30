import { translateText } from '@fledgent/i18n'
import { memo, useCallback, useMemo, useState } from 'react'
import type { Ctx } from '../../app/context'
import { useBoard } from '../../components/canvas/useBoard'
import { Notice } from '../../components/Notice'
import { PageBar } from '../../components/PageBar'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import type { LiveState } from '../../lib/useLive'
import { useLocal } from '../../lib/useLocal'
import { Board } from './Board'
import { Details } from './Details'
import { Empty } from './Empty'
import { ActsContext, useMakeActs } from './acts'
import type { Selection } from './nodes'
import { Orb } from './Orb'
import { Totals } from './Totals'
import { useKept } from './useKept'
import { useUsual, useWork } from './useWork'

/** A live map of everything that runs in the folder of this agent. */
export const Running = memo(function Running({ ctx, now }: { ctx: Ctx; now: LiveState }) {
  const { t } = useI18n()
  const live = useLocal(now.live)
  const sessions = useWork(ctx.a.id, useKept(live)),
    usual = useUsual(ctx.a.id)
  const acts = useMakeActs(ctx)
  const board = useBoard(ctx.a.id + '/sessions', undefined, true)
  const news = useMemo(() => live && sessions && { live, sessions }, [live, sessions])
  const [sel, open] = useState<Selection>()
  const close = useCallback(() => open(undefined), [])

  return (
    <ActsContext value={acts}>
      <PageBar
        facts={sessions && live && <Totals live={live} sessions={sessions} problem={now.problem} />}
      />
      {now.problem && <Notice kind="warn">{translateText(now.problem, t)}</Notice>}
      {!live && !now.problem && (
        <div className="blank rnBlank isLoading" role="status">
          <Orb client={ctx.client} state="working" />
          <p>{t('running.looking')}</p>
        </div>
      )}
      {live && live.unread.length > 0 && (
        <Notice kind="warn">
          {t('running.unread', {
            clients: live.unread.map((c) => names[c]).join(', '),
          })}
        </Notice>
      )}
      {live && sessions && !sessions.length && <Empty ctx={ctx} />}
      {news && (news.sessions.length > 0 || news.live.programs.length > 0) && (
        <Board
          agent={ctx.a.id}
          root={ctx.a.root}
          news={news}
          usual={usual}
          board={board}
          sel={sel}
          open={open}
        />
      )}
      {sel && live && sessions && <Details {...{ ctx, sel, live, sessions, usual, open, close }} />}
    </ActsContext>
  )
})
