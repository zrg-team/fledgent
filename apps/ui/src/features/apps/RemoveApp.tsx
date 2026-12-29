import type { AppUse } from '@fledgent/contracts'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Confirm } from '../../components/Confirm'
import { Tick } from '../../components/Tick'
import { useI18n } from '../../i18n/I18nProvider'
import { appName, toolOf } from './model'

/** Takes an app out of a project. What it brought along goes only if the user wants that. */
export function RemoveApp({ ctx, use, close }: { ctx: Ctx; use: AppUse; close: () => void }) {
  const { t } = useI18n()
  const others = ctx.a.policy.apps?.filter((u) => u.id !== use.id) ?? []
  const skills = use.skills.filter(
      (s) => s.own && !others.some((u) => u.skills.some((x) => x.name === s.name)),
    ),
    tools = use.tools.filter((s) => s.own && !others.some((u) => u.tools.some((x) => x.id === s.id)))
  const [withSkills, takeSkills] = useState(true),
    [withTools, takeTools] = useState(true)
  return (
    <Confirm
      title={t('apps.removeTitle', { name: appName(use.id, t) })}
      action={t('apps.removeConfirm')}
      problem={ctx.error}
      run={() =>
        ctx.send({
          op: 'dropApp',
          app: use.id,
          skills: withSkills && skills.length > 0,
          tools: withTools && tools.length > 0,
        })
      }
      close={close}
    >
      <p>{t('apps.removeBody')}</p>
      {skills.length + tools.length > 0 && (
        <div className="rowList">
          {skills.length > 0 && (
            <Tick
              on={withSkills}
              set={takeSkills}
              name={t('apps.removeSkills')}
              about={skills.map((s) => s.name).join(', ') + ' · ' + t('apps.removeSkillsHint')}
            />
          )}
          {tools.length > 0 && (
            <Tick
              on={withTools}
              set={takeTools}
              name={t('apps.removeTools')}
              about={tools.map((s) => toolOf(s.id, t).title).join(', ')}
            />
          )}
        </div>
      )}
    </Confirm>
  )
}
