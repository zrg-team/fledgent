import { Check, X } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { elapsed } from '../../lib/elapsed'
import { Elapsed } from '../running/Elapsed'
import { kinds } from '../running/icons'
import { endOf, type Work } from './model'
import { Tree } from './Tree'

/** A sub-agent or background work below its session: its name, and the newest line of it. */
export function WorkRow({
  work,
  current,
  choose,
}: {
  work: Work
  current?: boolean
  choose: () => void
}) {
  const { t } = useI18n()
  const ended = endOf(work),
    failed = 'failed' in work && work.failed
  const Icon = ended ? (failed ? X : Check) : kinds[work.kind]
  const title = work.title || t(`running.one_${work.kind}`)
  return (
    <button
      className="tmWork"
      data-kind={work.kind}
      data-ended={!!ended}
      data-failed={failed}
      aria-current={current || undefined}
      onClick={choose}
    >
      <Icon />
      <span>
        <b className="cut" title={title}>
          {title}
        </b>
        <small className="cut">{lineOf()}</small>
        <Tree name={'tree' in work ? work.tree : undefined} />
      </span>
      <time>
        {ended ? (
          elapsed(t, ended - work.since)
        ) : (
          <Elapsed
            since={work.since}
            until={work.kind === 'timer' && 'until' in work ? work.until : null}
          />
        )}
      </time>
    </button>
  )

  function lineOf() {
    const kind = t(`running.one_${work.kind}`)
    if ('ended' in work) return kind
    if (work.kind === 'agent')
      return work.doing ? work.doing.label || t(`running.act_${work.doing.act}`) : t('running.thinking')
    if (work.kind === 'workflow') return work.of ? t('running.agentsDone', work) : kind
    if (work.kind === 'program') return t('running.leftRunning')
    return work.line ?? work.detail ?? kind
  }
}
