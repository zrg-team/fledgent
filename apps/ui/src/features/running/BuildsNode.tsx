import type { LiveBuild, LiveBuilds } from '@fledgent/contracts'
import { CirclePlay } from 'lucide-react'
import { memo } from 'react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { frontOf, isOfOthers, isOn, moodOf, noteOf, shortOf } from './builds'
import { Elapsed } from './Elapsed'
import { buildsPort, type Open } from './nodes'

const shown = 6

/** The CI runs of the project, in one box: those that need a look, and those that run. */
export const BuildsNode = memo(function BuildsNode({
  seen,
  port,
  open,
}: {
  seen: LiveBuilds
  port: Port
  open: Open
}) {
  const { t } = useI18n()
  const front = frontOf(seen)
  const others = seen.runs.filter((b) => isOfOthers(b) && isOn(b)).length
  const rest = seen.runs.length - front.length - others
  const title = t('builds.title')
  const note = noteOf(seen)
  return (
    <div
      className="node rnBoxes"
      {...port(buildsPort)}
      data-move={buildsPort}
      data-off={!!note || undefined}
    >
      <button className="rnOpen" aria-label={title} onClick={() => open({ pane: 'builds' })} />
      <span className="rnOutsideHead">
        <CirclePlay />
        <b>{title}</b>
      </span>
      {note && <span className="rnPill">{t(`builds.${note}`)}</span>}
      {front.slice(0, shown).map((b) => (
        <Pill key={b.id} b={b} at={seen.at ?? 0} open={open} />
      ))}
      {front.length > shown && (
        <span className="rnPill">{t('running.more', { count: front.length - shown })}</span>
      )}
      {others > 0 && <span className="rnPill">{t('builds.others', { count: others })}</span>}
      {rest > 0 && <span className="rnPill">{t('builds.finished', { count: rest })}</span>}
    </div>
  )
})

function Pill({ b, at, open }: { b: LiveBuild; at: number; open: Open }) {
  const { t } = useI18n()
  const state = t(`builds.state_${b.state}`)
  return (
    <button
      className="rnPill"
      data-mood={moodOf(b, at)}
      data-glide={'build ' + b.id}
      title={[b.name, b.title, b.branch, shortOf(b.commit), state].filter(Boolean).join(' · ')}
      onClick={() => open({ pane: 'build', id: b.id })}
    >
      <i className="rnDot" aria-hidden="true" />
      <b className="cut">{b.name}</b>
      {b.branch && <code className="cut">{b.branch}</code>}
      {b.state === 'running' ? <Elapsed since={b.since} /> : <small>{state}</small>}
    </button>
  )
}
