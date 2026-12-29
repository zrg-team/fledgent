import { clients, type Trial } from '@fledgent/contracts'
import { FlaskConical } from 'lucide-react'
import { useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { More } from '../../components/More'
import { Notice } from '../../components/Notice'
import { Setting } from '../../components/Setting'
import { Terminal } from '../../components/Terminal'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { needsUser } from '../../lib/evaluation'
import { sizeFor } from '../../lib/screen'
import { demo } from '../../services/api'
import { AutoCheck } from '../grow/AutoCheck'
import { ReviewBar, ReviewCard } from '../grow/ReviewCard'
import { TestedBy } from '../grow/TestedBy'
import { LastRun } from './LastRun'
import { SessionSet } from './SessionSet'

/** A limit is for those who want to be sure. Without one, a run ends by itself. */
const limits = [12, 24, 50, 100]

/** A draft that waits for its test. The client of the user answers the requests with and without it. */
export function PendingRun({ ctx, trial, outdated }: { ctx: Ctx; trial: Trial; outdated: boolean }) {
  const { t, locale } = useI18n()
  const { a, choose, send } = ctx
  const cli = /\s/.test(ctx.cli) ? `"${ctx.cli}"` : ctx.cli
  const body = useRef<HTMLDivElement>(null)
  const [limit, cap] = useState(0)
  const ready = clients.filter((c) => demo || a.available?.[c]),
    client = ready.includes(ctx.client) ? ctx.client : ready[0]
  const last = a.terminal,
    failed = !!last?.ended?.code && !last.ended.stopped,
    count = trial.requests.length,
    // The agent goes on with it by itself, so nothing is asked of the user.
    alone = !needsUser(a)

  const acts = (
    <>
      {!client && <Notice kind="warn">{t('studio.notInPath', { client: names[ctx.client] })}</Notice>}
      {client && (
        <>
          <TestedBy ready={ready} client={client} choose={choose} />
          <small className="grow">
            {demo ? t('studio.sampleNotice') : t('studio.runNotice', { client: names[client] })}
            {!demo && client === 'codex' && ' ' + t('studio.codexDefaults')}
          </small>
        </>
      )}
      <div className="reviewActs">
        <button className="btn" onClick={() => send({ op: 'resolve', accept: false })}>
          {t('studio.discard')}
        </button>
        <button
          className="btn primary"
          disabled={outdated || !client}
          onClick={() => {
            const size = sizeFor(body.current!.firstElementChild as HTMLElement)
            void send({ op: 'drive', client: client!, locale, size, ...(limit && { limit }) })
          }}
        >
          <FlaskConical />
          {t(demo ? 'studio.simulate' : 'studio.runHere')}
        </button>
      </div>
    </>
  )
  return (
    <ReviewCard
      title={t('studio.checkWithClient')}
      about={alone ? t('grow.draftNext') : t('studio.requestsWaiting', { count })}
      path={{ drafted: 1, tested: 0, added: 0 }}
    >
      <div className="draftBody" ref={body}>
        {/* The reason is in the terminal, so it stays where it was during the run. */}
        {failed && (
          <>
            <Notice kind="warn">{t('studio.runFailed')}</Notice>
            <Terminal key={last.id} id={last.id} label={t('studio.lastRun')} />
          </>
        )}
        <SessionSet trial={trial} />
        <div className="draftLimit">
          <Setting title={t('studio.maxPerRun')} body={t('studio.limitHint')}>
            <select
              aria-label={t('studio.maxPerRun')}
              value={limit}
              onChange={(e) => cap(+e.target.value)}
            >
              <option value={0}>{t('studio.noLimit')}</option>
              {limits
                .filter((n) => n >= count)
                .map((n) => (
                  <option key={n} value={n}>
                    {t('studio.calls', { count: n })}
                  </option>
                ))}
            </select>
          </Setting>
        </div>
        <More title={t('studio.exactContent')}>
          {trial.requests.map((q, i) => (
            <div className="formPart" key={q.id}>
              <b>{t('studio.request', { number: i + 1 })}</b>
              <pre className="codeText">{q.prompt}</pre>
            </div>
          ))}
        </More>
        <More title={t('studio.manual')}>
          <p>{t('studio.manualBody')}</p>
          <pre className="codeText">
            {cli} --agent {a.id} sleep next{'\n'}
            {cli} --agent {a.id} sleep answer
          </pre>
        </More>
        {!failed && <LastRun ctx={ctx} />}
      </div>
      <ReviewBar>{alone ? <AutoCheck ctx={ctx} from="sessions" manual={acts} /> : acts}</ReviewBar>
    </ReviewCard>
  )
}
