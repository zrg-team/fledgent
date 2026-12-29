import type { AppCtx } from '../../app/context'
import { Signal } from '../../components/Signal'
import { useI18n } from '../../i18n/I18nProvider'
import type { Mood } from './model'
import { type Seen, seenIn, showSeen } from './seen'

const parts = [
  { say: 'terminals.count_waiting', sign: 'waiting', has: ['waiting'] },
  { say: 'terminals.count_working', sign: 'working', has: ['working'] },
  { say: 'terminals.count_idle', sign: 'on', has: ['idle', 'open', 'starting'] },
] as const satisfies { say: string; sign: string; has: Mood[] }[]

/** How the sessions are doing, in a few words. Each part leads to the session that it is about. */
export function StatusLine({
  ctx,
  agent,
  none,
}: {
  ctx: AppCtx
  /** Only its sessions. */
  agent?: string
  /** What stands there while nothing runs. */
  none?: string
}) {
  const { t } = useI18n()
  const all = seenIn(ctx, agent)
  const of = (has: readonly Mood[]): Seen[] => all.filter((x) => has.includes(x.mood))
  const shown = parts.map((p) => ({ ...p, list: of(p.has) })).filter(({ list }) => list.length > 0)
  if (!shown.length) return none
  return (
    <span className="statusLine" role="status">
      {shown.map(({ say, sign, list }) => (
        <button
          key={sign}
          className="stat"
          data-tone={sign === 'waiting' ? 'ask' : undefined}
          title={list[0].title}
          onClick={() => showSeen(ctx, list[0])}
        >
          <Signal state={sign} />
          {t(say, { count: list.length })}
        </button>
      ))}
    </span>
  )
}
