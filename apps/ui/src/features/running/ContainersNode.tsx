import type { LiveContainer, LiveContainers } from '@fledgent/contracts'
import { Container } from 'lucide-react'
import { memo } from 'react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { inOrder, loadOfAll, moodOf, nameOf, stateOf } from './containers'
import { runs } from './runs'
import { Elapsed } from './Elapsed'
import { containersPort, type Open } from './nodes'

const shown = 6

/** The containers of the project, in one box. Those that were stopped are only counted. */
export const ContainersNode = memo(function ContainersNode({
  seen,
  port,
  open,
}: {
  seen: LiveContainers
  port: Port
  open: Open
}) {
  const { t, fmt } = useI18n()
  const list = inOrder(seen)
  const front = list.filter((c) => runs(c) || moodOf(c, seen.at) === 'look')
  const rest = list.length - front.length
  const { memory } = loadOfAll(seen)
  const all = () => open({ pane: 'containers' })
  const title = t('containers.count', { count: list.length })
  return (
    <div className="node rnContainers" {...port(containersPort)} data-move={containersPort}>
      <button className="rnOpen" aria-label={title} onClick={all} />
      <span className="rnOutsideHead">
        <Container />
        <b>{title}</b>
        {memory > 0 && <small>{fmt.bytes(memory)}</small>}
      </span>
      {front.slice(0, shown).map((c) => (
        <Pill key={c.id} c={c} at={seen.at} open={open} />
      ))}
      {front.length > shown && (
        <span className="rnPill">{t('running.more', { count: front.length - shown })}</span>
      )}
      {rest > 0 && <span className="rnPill">{t('containers.stopped', { count: rest })}</span>}
    </div>
  )
})

function Pill({ c, at, open }: { c: LiveContainer; at: number; open: Open }) {
  const { t } = useI18n()
  const mood = moodOf(c, at)
  const state = stateOf(c, t)
  const page = c.ports.find((p) => p.page) ?? c.ports[0]
  return (
    <button
      className="rnPill"
      data-mood={mood}
      data-glide={'container ' + c.id}
      title={[c.name, c.image, state].join(' · ')}
      onClick={() => open({ pane: 'container', id: c.id })}
    >
      <i className="rnDot" aria-hidden="true" />
      <b className="cut">{nameOf(c)}</b>
      {page && <code>:{page.port}</code>}
      {mood === 'on' && c.health !== 'starting' ? <Elapsed since={c.since} /> : <small>{state}</small>}
    </button>
  )
}
