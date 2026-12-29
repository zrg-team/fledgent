import type { AppUse } from '@fledgent/contracts'
import { NotebookPen } from 'lucide-react'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { ShelfMark } from '../../components/shelf/ShelfMark'
import { useI18n } from '../../i18n/I18nProvider'
import { BriefText } from './BriefText'
import { appName } from './model'

/** The instructions that an app has given to the agent. A changed text goes into the next session. */
export function BriefPanel({
  use,
  text,
  original,
  change,
  save,
  close,
}: {
  use: AppUse
  text: string
  original?: string
  change: (text: string) => void
  /** Absent while nothing can be saved. */
  save?: () => void
  close: () => void
}) {
  const { t } = useI18n()
  return (
    <DetailsPanel of={use.id} name="briefPanel" close={close}>
      <DetailsTitle mark={<ShelfMark icon={NotebookPen} />} kind={appName(use.id, t)}>
        {t('apps.brief')}
      </DetailsTitle>
      <p>{t(original === undefined ? 'apps.gone' : 'apps.briefAbout')}</p>
      <BriefText text={text} original={original} change={change} />
      {original !== undefined && (
        <div className="installBar">
          <button className="btn primary" disabled={!save} onClick={save}>
            {t('apps.briefSave')}
          </button>
        </div>
      )}
    </DetailsPanel>
  )
}
