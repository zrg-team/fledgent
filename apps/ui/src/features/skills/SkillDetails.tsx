import type { MarketDetail, SkillSource } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { Download, LoaderCircle, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Grade } from '../../components/Grade'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { kitOf } from '../../lib/kit'
import { useLocal } from '../../lib/useLocal'
import { marketSkill } from '../../services/api'
import { AddToMember } from '../team/AddToMember'
import { useInstallFor } from '../team/InstallFor'
import { installedSkill } from './market'
import { SkillFacts } from './SkillFacts'
import { Target, type Place } from './Target'

/** Everything there is to know before a skill is installed. */
export function SkillDetails({
  ctx,
  from,
  initialTarget,
  place,
  changePlace,
  install,
  close,
}: {
  ctx: Ctx
  from: SkillSource
  initialTarget?: string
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
  const target = useInstallFor(ctx, 'skills', d?.name ?? '', undefined, initialTarget)
  const local = d && installedSkill(kitOf(ctx.a), d)
  const installed = !!local || d?.installed
  useEffect(() => {
    let live = true
    marketSkill(from, ctx.a.id).then(
      (found) => live && show(found),
      (e: unknown) => live && fail(toText(e)),
    )
    return () => void (live = false)
  }, [])
  async function start(found: MarketDetail) {
    if (target.disabled || busy) return
    fail('')
    // The link can point to one of several skills, so the one shown here is installed.
    const known = found.registry === 'skills.sh' || found.registry === 'skillmd'
    const source = known && !('link' in from) ? { registry: found.registry, id: found.id } : from
    if (!target.project) {
      await target.install({ op: 'teamInstallSkill', from: source, risk: accepted })
      return
    }
    wait(true)
    if (await install(source, accepted)) show((current) => current && { ...current, installed: true })
    wait(false)
  }
  const tried = !busy && ctx.error
  return (
    <DetailsPanel of="skill" close={close}>
      {d ? (
        <DetailsTitle
          mark={<Grade grade={d.grade} score={d.score} />}
          kind={
            t('skills.by', { source: d.source }) + (installed ? ' · ' + t('skills.isInstalled') : '')
          }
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
          {installed && <AddToMember ctx={ctx} kind="skills" name={local?.name ?? d.name} />}
          <SkillFacts d={d}>
            {d.risky && (
              <div className="riskBox">
                <b>
                  <TriangleAlert />
                  {t('skills.riskTitle')}
                </b>
                <p>{t('skills.riskBody')}</p>
                {!installed && (
                  <label>
                    <input
                      type="checkbox"
                      checked={accepted}
                      onChange={(e) => accept(e.target.checked)}
                    />
                    {t('skills.riskAccept')}
                  </label>
                )}
              </div>
            )}
          </SkillFacts>
          {!installed && (
            <div className="installBar">
              {target.field}
              {!target.installed && (
                <>
                  <small>{t('skills.trust')}</small>
                  <div>
                    {target.project && (
                      <Target a={ctx.a} place={place} change={changePlace} align="left" />
                    )}
                    <button
                      className="btn primary"
                      disabled={busy || target.disabled || (d.risky && !accepted)}
                      onClick={() => start(d)}
                    >
                      <Download />
                      {t(busy || target.pending ? 'skills.installing' : 'skills.install')}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}
    </DetailsPanel>
  )
}
