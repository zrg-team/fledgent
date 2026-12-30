import type { LiveStep } from '@fledgent/contracts'
import { useI18n } from '../../i18n/I18nProvider'
import { elapsed } from '../../lib/elapsed'
import { sign } from '../../lib/sign'
import { Elapsed } from './Elapsed'
import { acts, thinking } from './icons'

/** One step. While it runs its clock runs too. On the map it has a name, and glides by that. */
export function StepLine({ step, place }: { step: LiveStep; place?: string }) {
  const { t } = useI18n()
  const Icon = acts[step.act]
  return (
    <span className="rnStep" data-failed={step.failed} data-glide={place}>
      <Icon />
      <span className="cut" title={step.label}>
        {step.label || t(`running.act_${step.act}`)}
      </span>
      {step.took === null ? <Elapsed since={step.at} /> : <time>{elapsed(t, step.took)}</time>}
    </span>
  )
}

/** What happens right now. A new step slides in over the one before. */
export function NowLine({ doing, steps }: { doing: LiveStep | null; steps: LiveStep[] }) {
  const { t } = useI18n()
  const Think = thinking
  const last = steps.find((s) => s.took !== null)
  return (
    <span className="rnNow" key={doing ? doing.at + doing.label : 'thinking'}>
      {doing ? (
        <StepLine step={doing} />
      ) : (
        <span className="rnStep isThinking">
          <Think />
          <span>{t('running.thinking')}</span>
          <span className="rnDots" ref={sign}>
            <i />
          </span>
          {last && <Elapsed since={last.at + (last.took ?? 0)} />}
        </span>
      )}
    </span>
  )
}
