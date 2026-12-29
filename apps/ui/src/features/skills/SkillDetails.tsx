import type { MarketDetail, SkillSource } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { Check, Download, LoaderCircle, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Grade } from '../../components/Grade'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { useLocal } from '../../lib/useLocal'
import { marketSkill } from '../../services/api'
import { SkillFacts } from './SkillFacts'
import { Target, type Place } from './Target'

/** Everything there is to know before a skill is installed. */
export function SkillDetails({
  ctx,
  from,
  place,
  changePlace,
  install,
  close,
}: {
  ctx: Ctx
  from: SkillSource
  place: Place
  changePlace: (next: Place) => void
  install: (from: SkillSource, risk: boolean) => Promise<boolean>
  close: () => void
}) {
  const { t } = useI18n()
  const [loaded, show] = useState<MarketDetail>(),
    [problem, fail] = useState<Text>(''),
    [accepted, accept] = useState(false),
    [busy, wait] = useState(false)
  const d = useLocal(loaded)
  useEffect(() => {
    let live = true
    marketSkill(from, ctx.a.id).then(
      (found) => live && show(found),
      (e: unknown) => live && fail(toText(e)),
    )
    return () => void (live = false)
  }, [])
  async function start(found: MarketDetail) {
    wait(true)
    fail('')
    // The link can point to one of several skills, so the one shown here is installed.
    const known = found.registry === 'skills.sh' || found.registry === 'skillmd'
    const source = known && !('link' in from) ? { registry: found.registry, id: found.id } : from
    if (await install(source, accepted)) close()
    else wait(false)
  }
  const tried = !busy && ctx.error
  return (
    <DetailsPanel of="skill" close={close}>
      {d ? (
        <DetailsTitle
          mark={<Grade grade={d.grade} score={d.score} />}
          kind={t('skills.by', { source: d.source })}
        >
          {d.name}
        </DetailsTitle>
      ) : (
        <h2>{t('skills.details')}</h2>
      )}
      {!d && !problem && (
        <p className="flex">
          <LoaderCircle className="turning" size={17} />
          {t('skills.loadingSkill')}
        </p>
      )}
      {(problem || tried) && <Notice kind="warn">{translateText(problem || ctx.error, t)}</Notice>}
      {d && (
        <>
          <SkillFacts d={d}>
            {d.risky && (
              <div className="riskBox">
                <b>
                  <TriangleAlert />
                  {t('skills.riskTitle')}
                </b>
                <p>{t('skills.riskBody')}</p>
                <label>
                  <input type="checkbox" checked={accepted} onChange={(e) => accept(e.target.checked)} />
                  {t('skills.riskAccept')}
                </label>
              </div>
            )}
          </SkillFacts>
          <div className="installBar">
            <small>{t('skills.trust')}</small>
            <div>
              <Target place={place} change={changePlace} align="left" />
              <button
                className="btn primary"
                disabled={d.installed || busy || (d.risky && !accepted)}
                onClick={() => start(d)}
              >
                {d.installed ? <Check /> : <Download />}
                {t(d.installed ? 'skills.isInstalled' : busy ? 'skills.installing' : 'skills.install')}
              </button>
            </div>
          </div>
        </>
      )}
    </DetailsPanel>
  )
}
