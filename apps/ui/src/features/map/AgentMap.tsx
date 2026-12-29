import { usesFreehand, type Skill, type Note } from '@fledgent/contracts'
import { ArrowLeft, Sprout } from 'lucide-react'
import { useCallback, useState, useEffect } from 'react'
import type { Ctx } from '../../app/context'
import { Fact, PageBar } from '../../components/PageBar'
import { useBoard } from '../../components/canvas/useBoard'
import { Choices } from '../../components/Choices'
import { useI18n } from '../../i18n/I18nProvider'
import { total } from '../../lib/agent'
import { inField } from '../../lib/fields'
import { kitOf } from '../../lib/kit'
import { usageOf, skillLabel, usageLabel } from '../../lib/skills'
import { countTools } from '../freehand/counts'
import { useGuides } from '../guides/useGuides'
import { OptimizePanel } from '../optimize/OptimizePanel'
import { useOptimize } from '../optimize/useOptimize'
import { CleanUp } from '../skills/CleanUp'
import { buildDetail } from './buildDetail'
import { BuildView } from './BuildView'
import { Connections } from './Connections'
import { Dock } from './Dock'
import { type Selection, keyOf, portOf, skillSize } from './graph'
import { Inspector } from './Inspector'
import { atFirst, everything, type Opened, type SectionId } from './sections'

export function AgentMap({ ctx, initial }: { ctx: Ctx; initial: string }) {
  const { t, fmt } = useI18n()
  const { a } = ctx
  const [sel, select] = useState<Selection>(() => {
      const selected = a.policy.skills?.find((v) => v.name === initial)
      return selected ? { pane: 'skill', key: keyOf(selected) } : { pane: 'map', key: '' }
    }),
    [target, pick] = useState('skill')
  const all = a.policy.skills ?? [],
    s = sel.pane === 'skill' ? all.find((v) => keyOf(v) === sel.key) : undefined

  const [expanded, setExpanded] = useState(false),
    [opened, setOpened] = useState(() => atFirst(a))
  const [cleaning, clean] = useState<string[]>()
  const guides = useGuides(a.id, a.version),
    optimize = useOptimize(ctx)
  // Each of them is arranged on its own.
  const board = useBoard(
    a.id + (s ? '/skill/' + s.name : expanded ? '/details' : '/overview'),
    s && skillSize,
  )
  const tools = usesFreehand(a) ? countTools(a, ctx.client) : undefined
  /** Shows the details of a node, in the place of the terminal. */
  function look(next: Selection) {
    optimize.show(false)
    select(next)
  }
  function mode(full: boolean) {
    setExpanded(full)
    setOpened(full ? everything : new Set<SectionId>())
    map()
    board.home()
  }
  function toggle(id: SectionId) {
    setOpened((all: Opened) => new Set(all.has(id) ? [...all].filter((x) => x !== id) : [...all, id]))
  }
  function map() {
    select({ pane: 'map', key: '' })
    pick('skill')
  }
  const close = useCallback(() => select({ pane: 'map', key: '' }), [])
  function lineage(x: Skill) {
    select({ pane: 'skill', key: keyOf(x) })
    pick('skill')
  }
  function inspect(item: Note) {
    look({ pane: 'proof', key: item.id })
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !inField(e) && !document.querySelector('dialog[open]')) map()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const detail = s ? buildDetail(s, target, t) : null

  return (
    <>
      <PageBar
        lead={
          s ? (
            <>
              <button className="btn ghost small" onClick={map}>
                <ArrowLeft />
                {t('app.page_home')}
              </button>
              <select
                aria-label={t('map.learnedSkills')}
                value={keyOf(s)}
                onChange={(e) => lineage(all.find((x) => keyOf(x) === e.target.value)!)}
              >
                {all.map((x) => (
                  <option key={keyOf(x)} value={keyOf(x)}>
                    {skillLabel(x, t)}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <Choices
              label={t('map.detailLevel')}
              items={[
                { id: false, name: t('map.compact') },
                { id: true, name: t('map.details') },
              ]}
              chosen={expanded}
              choose={mode}
            />
          )
        }
        facts={
          s ? (
            <span>{usageLabel(usageOf(a, s), t)}</span>
          ) : (
            <>
              {ctx.firstRead ? (
                <span>{t('common.reading')}</span>
              ) : (
                <Fact>{t('common.sessions', { count: total(a) })}</Fact>
              )}
              <Fact>{t('map.skillsLearned', { count: all.length })}</Fact>
              {tools && (
                <Fact>
                  {t('map.toolsNow', {
                    before: fmt.number(tools.before) + (tools.unknown.length ? '+' : ''),
                    after: tools.after,
                  })}
                </Fact>
              )}
            </>
          )
        }
      />
      {s ? (
        <BuildView ctx={ctx} s={s} board={board} pick={pick} chosen={target} />
      ) : (
        <Connections
          documentSource={(key) => look({ pane: 'document', key })}
          ctx={ctx}
          expanded={expanded}
          opened={opened}
          toggle={toggle}
          board={board}
          chosen={optimize.open ? '' : portOf(sel)}
          lineage={lineage}
          inspect={inspect}
          source={(key) => look({ pane: 'source', key })}
          command={(key) => look({ pane: 'command', key })}
          guides={guides}
          guide={(key) => look({ pane: 'guide', key })}
          clean={clean}
          dock={<Dock ctx={ctx} optimize={optimize} />}
        />
      )}
      {s && detail && (
        <div className="proofTray">
          <div className="proofStamp">
            <span>{s.origin === 'sleep' ? 'SkillOpt-Sleep' : 'Resource2Skill'}</span>
            <b>
              {s.proof?.appliedRev != null
                ? 'v' + s.proof.inputRev + ' → v' + s.proof.appliedRev
                : t('map.oldRecord')}
            </b>
            <small>
              {s.proof?.appliedAt ? fmt.time(s.proof.appliedAt) : t('map.approvalTimeMissing')}
            </small>
          </div>
          <div key={s.name + target} className="proofText">
            <b>{detail[0]}</b>
            <pre>{detail[1]}</pre>
          </div>
          <button className="btn primary" onClick={() => ctx.openGrown(s)}>
            <Sprout />
            {t('app.page_grown')}
          </button>
        </div>
      )}
      {/* One panel at a time. The session goes on while another node is looked at. */}
      {optimize.open ? (
        <OptimizePanel ctx={ctx} now={optimize} />
      ) : (
        <Inspector
          ctx={ctx}
          sel={sel}
          guides={guides}
          close={close}
          inspect={inspect}
          lineage={lineage}
        />
      )}
      {cleaning && <CleanUp ctx={ctx} kit={kitOf(a)} ids={cleaning} close={() => clean(undefined)} />}
    </>
  )
}
