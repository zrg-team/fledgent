import { clients, minExamples } from '@fledgent/contracts'
import { ArrowUpRight, LoaderCircle, MessagesSquare, RefreshCw, Sparkles } from 'lucide-react'
import { memo } from 'react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { Logo } from '../../components/Logo'
import { SessionCount } from '../../components/SessionCount'
import { useI18n } from '../../i18n/I18nProvider'
import { total } from '../../lib/agent'
import { names } from '../../lib/clients'
import { clientsHere, worked } from '../../lib/here'
import { LearnAlone } from './LearnAlone'
import type { Skill } from './growing'
import type { Open } from './model'
import { Parts } from './Parts'
import { Pips } from './Rail'

/** The past sessions, one row for each client, with a wire to everything that they have taught. */
export const SessionNodes = memo(function SessionNodes({
  ctx,
  skills,
  port,
  open,
}: {
  ctx: Ctx
  skills: Skill[]
  port: Port
  open: Open
}) {
  const { t, fmt } = useI18n()
  const { a, go, send, firstRead } = ctx
  const count = total(a),
    found = skills.some((x) => !x.file),
    looking = ctx.doing === 'quickLearn',
    look = () => void send({ op: 'quickLearn' })
  const { examples } = a.scan,
    enough = examples === undefined || examples >= minExamples
  const teaches =
    examples !== undefined &&
    (enough
      ? t('way.canTeach', { found: examples, count })
      : t('common.examplesFew', { found: examples, need: minExamples }))
  return (
    <section className="node" data-move="sessions">
      <button className="nodeHead" title={t('grown.manageSessions')} onClick={() => go('settings')}>
        <MessagesSquare />
        <strong className="cut">{t('grown.sessions')}</strong>
        <em>
          <SessionCount count={count} reading={firstRead} short />
        </em>
        <ArrowUpRight />
      </button>
      {clientsHere(a, [...worked([a]), ...skills.flatMap((x) => x.clients)]).map((c) => {
        const own = skills.filter((x) => !x.file && x.clients.includes(c)),
          here = a.scan.totals[c]
        // Before there is a skill, they can lead to one.
        const out = own.length
          ? own.map((x) => 'skill-' + x.key + (x.state === 'same' ? '~' : ''))
          : !skills.length && here
            ? ['skills~']
            : []
        return (
          <button
            key={c}
            className="nodeRow"
            {...port('client-' + c, out.join(' '))}
            onClick={() => open({ pane: 'client', key: c })}
          >
            <Logo index={clients.indexOf(c)} />
            <span>
              <b className="cut">{names[c]}</b>
              <Parts
                of={[
                  own.length
                    ? t('map.skillCount', { count: own.length })
                    : t(here ? 'way.noneYet' : 'grown.noSessions'),
                ]}
              />
            </span>
            {!!own.length && <Pips ways={own} />}
            <em>{!firstRead && here > 0 && fmt.number(here)}</em>
          </button>
        )
      })}
      {!a.grow?.sessions &&
        !!count &&
        (found ? (
          <button className="nodeRow nodeSub learnMore" disabled={ctx.working} onClick={look}>
            <RefreshCw className={looking ? 'turning' : undefined} />
            <span className="cut">{t('way.findMore')}</span>
            {teaches && <em className="onlyWide">{teaches}</em>}
          </button>
        ) : (
          <div className="nodeFoot learnNow">
            <button className={enough ? 'btn primary' : 'btn'} disabled={ctx.working} onClick={look}>
              {looking ? <LoaderCircle className="turning" /> : <Sparkles />}
              <span className="cut">{t('way.find')}</span>
            </button>
            {teaches && <small title={t('common.examplesHint')}>{teaches}</small>}
          </div>
        ))}
      <div className="nodeFoot">
        <LearnAlone ctx={ctx} from="sessions" />
      </div>
    </section>
  )
})
