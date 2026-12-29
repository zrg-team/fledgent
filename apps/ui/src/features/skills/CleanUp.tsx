import type { InstalledSkill, Kit } from '@fledgent/contracts'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Confirm } from '../../components/Confirm'
import { Grade } from '../../components/Grade'
import { Notice } from '../../components/Notice'
import { Tick } from '../../components/Tick'
import { useI18n } from '../../i18n/I18nProvider'
import { adviceText, tokensOf } from '../../lib/kit'

/** Confirms which skills go away. Used by the Skills page and by the map. */
export function CleanUp({
  ctx,
  kit,
  ids,
  close,
}: {
  ctx: Ctx
  kit: Kit
  ids: string[]
  close: () => void
}) {
  const { t } = useI18n()
  const list = kit.skills.filter((s) => ids.includes(s.id))
  const alone = list.length === 1
  // Folders of other repos can depend on these, so the user picks them.
  const [chosen, choose] = useState(
    () => new Set(list.filter((s) => alone || s.scope !== 'user').map((s) => s.id)),
  )
  const picked = list.filter((s) => chosen.has(s.id))
  const has = (scope: string) => list.some((s) => s.scope === scope)
  function set(some: InstalledSkill[], on: boolean) {
    const next = new Set(chosen)
    for (const { id } of some)
      if (on) next.add(id)
      else next.delete(id)
    choose(next)
  }
  return (
    <Confirm
      title={alone ? t('skills.removeTitle', { name: list[0].name }) : t('skills.cleanTitle')}
      action={t('skills.cleanRemove', { count: picked.length })}
      note={!!picked.length && t('skills.optimizeSaves', { count: tokensOf(picked) })}
      problem={ctx.error}
      disabled={!picked.length}
      name="wideDialog"
      run={() => ctx.send({ op: 'removeSkills', ids: picked.map((s) => s.id) })}
      close={close}
    >
      <p>{t('skills.cleanBody')}</p>
      <div className="rowList">
        {!alone && (
          <Tick
            name={t('skills.selectAll')}
            on={picked.length === list.length}
            set={(on) => set(list, on)}
          />
        )}
        {list.map((s) => (
          <Tick
            key={s.id}
            name={s.name}
            about={adviceText(t, s, kit.days)}
            mark={<Grade grade={s.grade} score={s.score} />}
            on={chosen.has(s.id)}
            set={(on) => set([s], on)}
          >
            {t(`skills.scope_${s.scope}`)}
            <small>{t('skills.costValue', { count: s.tokens })}</small>
          </Tick>
        ))}
      </div>
      {has('user') && <Notice>{t('skills.cleanUser')}</Notice>}
      {has('learned') && <Notice>{t('skills.cleanLearned')}</Notice>}
    </Confirm>
  )
}
