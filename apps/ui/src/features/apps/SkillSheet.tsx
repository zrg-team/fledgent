import type { MarketDetail, MarketPick } from '@fledgent/contracts'
import { LoaderCircle, TriangleAlert } from 'lucide-react'
import { Modal } from '../../components/Modal'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { SkillFacts } from '../skills/SkillFacts'
import { skillTitle } from './model'

/** A skill of an app, to read. It is chosen on the page and not here. */
export function SkillSheet({
  pick,
  found,
  close,
}: {
  pick: MarketPick
  found?: MarketDetail | null
  close: () => void
}) {
  const { t } = useI18n()
  return (
    <Modal title={found?.name ?? skillTitle(pick.id)} name="wideDialog" close={close}>
      {found === undefined && (
        <p className="flex">
          <LoaderCircle className="turning" size={17} />
          {t('skills.loadingSkill')}
        </p>
      )}
      {found === null && <Notice kind="warn">{t('apps.skillOffline')}</Notice>}
      {found && (
        <SkillFacts d={found}>
          {found.risky && (
            <div className="riskBox">
              <b>
                <TriangleAlert />
                {t('skills.riskTitle')}
              </b>
              <p>{t('skills.riskBody')}</p>
            </div>
          )}
        </SkillFacts>
      )}
    </Modal>
  )
}
