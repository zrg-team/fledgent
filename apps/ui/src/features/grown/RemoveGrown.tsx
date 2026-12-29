import type { Ctx } from '../../app/context'
import { Confirm } from '../../components/Confirm'
import { useI18n } from '../../i18n/I18nProvider'
import type { Grown } from './model'

export function RemoveGrown({ ctx, g, close }: { ctx: Ctx; g: Grown; close: () => void }) {
  const { t } = useI18n()
  return (
    <Confirm
      title={t('grown.removeTitle', { name: g.label })}
      action={t('grown.remove')}
      problem={ctx.error}
      run={() => ctx.send({ op: 'removeSkill', name: g.s.name })}
      close={close}
    >
      <p>{t('grown.removeBody')}</p>
    </Confirm>
  )
}
