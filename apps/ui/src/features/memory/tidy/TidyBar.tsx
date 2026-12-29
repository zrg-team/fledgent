import type { TidyRun } from '@fledgent/contracts'

/** How far a look is. The first answer takes most of the time, so nothing is promised before it. */
export function TidyBar({ run, label }: { run?: TidyRun | null; label: string }) {
  const part = run?.step ? run.step / run.steps : undefined
  return (
    <div
      className={'workBar ' + (part === undefined ? 'open' : '')}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={part === undefined ? undefined : Math.round(part * 100)}
    >
      <i style={part === undefined ? undefined : { width: part * 100 + '%' }} />
    </div>
  )
}
