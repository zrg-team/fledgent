import type { Skill } from '@fledgent/contracts'
import {
  FileText,
  Search,
  MessagesSquare,
  FlaskConical,
  FileCode2,
  CheckCheck,
  ArrowRight,
  Box,
} from 'lucide-react'
import type { Ctx } from '../../app/context'
import type { CanvasBoard } from '../../components/canvas/board'
import { Canvas } from '../../components/canvas/Canvas'
import { usePorts } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { skillLabel } from '../../lib/skills'
import {
  docCenter,
  sleepCenter,
  docRoot,
  cut,
  docRank,
  partOf,
  refPoints,
  pointList,
  percent,
} from './graph'
import { Node, xy, ChipNode } from './nodes'
import { amber, gold, pink, blue, purple, aqua, mint } from '../../lib/palette'
import { Targets } from './Targets'

/** How one skill was made, from its source to the clients that have it. */
export function BuildView({
  ctx,
  s,
  board,
  pick,
  chosen,
}: {
  ctx: Ctx
  s: Skill
  board: CanvasBoard
  pick: (s: string) => void
  chosen: string
}) {
  const { t } = useI18n()
  const ports = usePorts(board, partOf(s, chosen), ctx.a, s),
    { port } = ports
  const b = s.proof,
    doc = s.origin === 'resource',
    refs = s.source_trajectories,
    validation = s.validation ?? [],
    skipped = b?.processed != null ? b.processed - refs.length : 0
  const lines = refs.map((_, i) => 'line-' + i),
    checks = validation.map((_, i) => 'check-' + i)
  return (
    <Canvas board={board} ports={ports} label={skillLabel(s, t)} name="skillMap">
      {doc ? (
        <>
          <Node
            id="file"
            to="rank"
            port={port}
            p={docRoot}
            text={cut(s.file || t('common.document'), 25)}
            title={s.file}
            c={amber}
            icon={<FileText />}
            detail={
              b?.processed != null
                ? t('map.validLines', { count: b.processed })
                : t('map.lineCountMissing')
            }
            act={() => pick('file')}
          />
          <Node
            id="rank"
            to={[...lines, 'omitted~'].join(' ')}
            port={port}
            p={docRank}
            text="Resource2Skill"
            detail="BM25"
            c={gold}
            icon={<Search />}
            act={() => pick('rank')}
          />
          {skipped > 0 && (
            <button
              {...port('omitted')}
              data-move="omitted"
              className="eliminated"
              onClick={() => pick('omitted')}
              style={xy([360, 481])}
            >
              {t('map.linesSkipped', { count: skipped })}
            </button>
          )}
          {refPoints(s).map((p, i) => {
            const id = refs[i],
              line = b?.refs?.find((r) => r.id === id)?.line
            return (
              <button
                key={id}
                {...port(lines[i], 'skill')}
                data-move={lines[i]}
                className={'record ' + (chosen === id ? 'selected' : '')}
                style={xy(p, [amber, gold, pink][i])}
                onClick={() => pick(id)}
              >
                <label>
                  #{i + 1} <span>{cut(id, 22)}</span>
                </label>
                <span className="recordText">{line ?? t('map.onlyLineId')}</span>
              </button>
            )
          })}
        </>
      ) : (
        <>
          <Node
            id="sessions"
            to="train validation"
            port={port}
            p={[118, 307]}
            text={b?.processed != null ? t('common.sessions', { count: b.processed }) : t('map.history')}
            detail={t('map.sessionsUsed', { count: refs.length + validation.length })}
            icon={<MessagesSquare />}
            c={blue}
            act={() => pick('sessions')}
          />
          <Node
            id="train"
            to="changes"
            port={port}
            p={[369, 175]}
            text={t('common.trainSessions', { count: refs.length })}
            detail="SkillOpt-Sleep"
            icon={<FlaskConical />}
            c={purple}
            act={() => pick('train')}
          />
          <Node
            id="changes"
            to="skill"
            port={port}
            p={[603, 175]}
            text={b?.changed != null ? t('map.edits', { count: b.changed }) : t('map.proposal')}
            detail={b?.rounds ? t('map.rounds', { count: b.rounds }) : undefined}
            icon={<FileCode2 />}
            c={pink}
            act={() => pick('changes')}
          />
          <Node
            id="validation"
            to={checks.join(' ') || 'skill~'}
            port={port}
            p={[369, 453]}
            text={t('map.checks', { count: validation.length })}
            detail={t('map.heldBack')}
            icon={<CheckCheck />}
            c={aqua}
            act={() => pick('validation')}
          />
          {pointList(
            validation.length,
            598,
            445,
            Math.min(54, 225 / Math.max(1, validation.length)),
          ).map((p, i) => {
            const id = validation[i],
              m = b?.examples?.find((e) => e.id === id)
            return (
              <ChipNode
                key={id}
                id={checks[i]}
                to="skill"
                port={port}
                p={p}
                title={id}
                c={m?.after === 0 ? amber : mint}
                act={() => pick(id)}
              >
                <code>{id.slice(-6)}</code>
                <span className={m?.before === 0 ? 'fail' : 'pass'}>
                  {m?.before == null ? '·' : m.before ? '✓' : '×'}
                </span>
                <ArrowRight />
                <span className={m?.after === 0 ? 'fail' : 'pass'}>
                  {m?.after == null ? '·' : m.after ? '✓' : '×'}
                </span>
              </ChipNode>
            )
          })}
        </>
      )}
      <button
        {...port('skill', 'profile')}
        data-move="skill"
        className="skillCore"
        style={xy(doc ? docCenter : sleepCenter)}
        onClick={() => pick('skill')}
      >
        <i data-anchor />
        <Box />
        <span>
          {doc ? cut(skillLabel(s, t), 28) : percent(s.baseline) + ' → ' + percent(s.candidate)}
          <em>
            {doc
              ? s.proof?.appliedRev != null &&
                t(s.auto ? 'grow.addedIn' : 'map.approvedIn', { rev: s.proof.appliedRev })
              : t('map.commandMatch', {
                  sessions: t('common.sessions', { count: validation.length }),
                })}
          </em>
        </span>
      </button>
      <Targets ctx={ctx} port={port} />
    </Canvas>
  )
}
