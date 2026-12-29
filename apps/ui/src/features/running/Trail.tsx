import type { LiveStep } from '@fledgent/contracts'
import type { Port } from '../../components/canvas/useBoard'
import type { Session } from './model'
import { taskPort } from './nodes'
import { StepLine } from './StepLine'

export const stepKey = (x: LiveStep) => x.at + x.label
/** The steps that are shown, newest first. */
export const trailOf = (s: Session) =>
  s.steps.filter((x) => x.took !== null).slice(0, s.state === 'working' ? 3 : 1)

/** The last steps of a session that runs nothing beside itself. Older ones fade. */
export function Trail({ s, port }: { s: Session; port: Port }) {
  const steps = trailOf(s)
  if (!steps.length) return null
  return (
    <div className="rnTrail" {...port(taskPort(s.id, 'trail'))}>
      {steps.map((x) => (
        <StepLine key={stepKey(x)} step={x} place={s.id + ' ' + stepKey(x)} />
      ))}
    </div>
  )
}
