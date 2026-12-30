import { clients, type Client } from '@fledgent/contracts'
import { MessagesSquare, RotateCw } from 'lucide-react'
import { memo } from 'react'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { total } from '../../lib/agent'
import { names } from '../../lib/clients'
import type { Shared } from './Board'
import { Documents } from './Documents'
import { endsOf, to } from './shown'
import { sayMade } from './model'
import { Line, Quick, Rest, Row } from './parts'
import { Days } from './pictures'

const days = 14

/** What the project learns from: the sessions of all clients, and its documents. */
export const Sources = memo(function Sources(shared: Shared) {
  return (
    <>
      <Sessions {...shared} />
      <Documents {...shared} />
    </>
  )
})

function Sessions({ ctx, whole: { skills, memory }, folds, port }: Shared) {
  const { t, fmt } = useI18n()
  const { a, go, send } = ctx
  const known = memory?.list.length ?? 0,
    own = skills.filter((x) => !x.file),
    isOpen = folds.isOpen('sessions') && total(a) > 0
  const out = (c?: Client) =>
    [
      // Each skill has a wire of its own, so that everybody sees where it is from.
      ...endsOf(c ? own.filter((x) => x.clients.includes(c)) : own, skills, folds),
      to('memory', c ? memory?.list.some((m) => m.clients.includes(c)) : known),
    ]
      .filter((x) => !c || !x.endsWith('~'))
      .join(' ')
  return (
    <div className="node" data-move="sessions" {...(!isOpen && port('sessions', out()))}>
      <Row id="sessions" folds={folds} label={t('grown.sessions')} name="whFace">
        <Line
          icon={<MessagesSquare className="onlyWide" />}
          name={t('grown.sessions')}
          tag={
            a.grow?.sessions && (
              <i className="autoTag" data-tip={t('overview.on_sessions')}>
                {t('grow.tag')}
              </i>
            )
          }
          count={ctx.firstRead ? t('common.reading') : fmt.number(total(a))}
          quick={
            // One that learns by itself reads each new session anyway.
            !a.grow?.sessions && (
              <Quick
                icon={RotateCw}
                name={t('common.rescan')}
                busy={ctx.reading === 'scan' || ctx.doing === 'scan'}
                disabled={ctx.working}
                act={() => send({ op: 'scan', source: a.settings.source })}
              />
            )
          }
        >
          <Days daily={a.scan.daily} days={days} />
          {!isOpen && (
            <span className="whClients">
              {clients.map((c, i) =>
                a.scan.totals[c] ? (
                  <small key={c} title={names[c]}>
                    <Logo index={i} />
                    {fmt.number(a.scan.totals[c])}
                  </small>
                ) : null,
              )}
            </span>
          )}
          <Taught made={sayMade(own.filter((x) => x.has).length, known, t)} />
        </Line>
      </Row>
      {isOpen && (
        <div className="nodeBody whBody">
          <div className="nodeLines">
            {clients.map((c, i) =>
              a.scan.totals[c] ? (
                <div
                  key={c}
                  className="nodeLine isFact"
                  {...port('sessions' + (i ? '-' + c : ''), out(c))}
                >
                  <Logo index={i} />
                  <span className="cut">{names[c]}</span>
                  <Days daily={a.scan.daily} days={days} of={c} />
                  <em>{fmt.number(a.scan.totals[c])}</em>
                </div>
              ) : null,
            )}
          </div>
          <Rest
            id="sessions"
            folds={folds}
            page={t('app.page_agentTerminals')}
            go={() => go('agentTerminals')}
          />
        </div>
      )}
    </div>
  )
}

/** What came of it, so that nobody has to follow a wire for it. */
export function Taught({ made }: { made: string[] }) {
  const { t } = useI18n()
  return (
    <small className="whTaught" data-none={!made.length || undefined}>
      {made.length ? (
        <>
          {t('overview.taught')} <b>{made.join(' · ')}</b>
        </>
      ) : (
        t('grown.taughtNothing')
      )}
    </small>
  )
}
