import { clients, minExamples } from '@fledgent/contracts'
import { ArrowUpRight, LoaderCircle, MessagesSquare, RefreshCw, Sparkles } from 'lucide-react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { Logo } from '../../components/Logo'
import { SessionCount } from '../../components/SessionCount'
import { useI18n } from '../../i18n/I18nProvider'
import { total } from '../../lib/agent'
import { names } from '../../lib/clients'
import { cameFrom } from '../../lib/skills'
import { LearnAlone } from './LearnAlone'
import type { Open } from './model'
import { Parts } from './Parts'
import { Pips } from './Rail'
import type { Way } from './ways'

/** The past sessions, one row for each client, with a wire to everything that they have taught. */
export function SessionNodes({
  ctx,
  ways,
  port,
  open,
}: {
  ctx: Ctx
  ways: Way[]
  port: Port
  open: Open
}) {
  const { t, fmt } = useI18n()
  const { a, go, send, firstRead } = ctx
  const count = total(a),
    commands = [...a.policy.checks, ...a.policy.automatic],
    rules = [...a.policy.rules, ...a.pending]
  const found = ways.some((w) => !w.file) || !!rules.length,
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
      {clients.map((c, i) => {
        const own = ways.filter((w) => w.clients.includes(c)),
          ruled = rules.filter((n) => cameFrom(n.sessions, c)).length,
          passed = commands.some((x) => cameFrom(x.sessions, c)),
          here = a.scan.totals[c]
        const taught = [
          own.length && t('map.skillCount', { count: own.length }),
          ruled && t('grown.rules', { count: ruled }),
        ]
        const out = [
          ruled && 'rules',
          passed && 'commands',
          ...own.map((w) => 'skill-' + w.key),
          // Before there is a skill, they can lead to one.
          !ways.length && here && 'skills~',
        ].filter(Boolean)
        return (
          <button
            key={c}
            className="nodeRow"
            {...port('client-' + c, out.join(' '))}
            onClick={() => open({ pane: 'client', key: c })}
          >
            <Logo index={i} />
            <span>
              <b className="cut">{names[c]}</b>
              <Parts
                of={taught.some(Boolean) ? taught : [t(here ? 'way.noneYet' : 'grown.noSessions')]}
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
            {teaches && <em>{teaches}</em>}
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
}
