import { ChevronDown, NotebookPen } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { BriefText } from './BriefText'
import { tokensOf } from './model'

/** The instructions of an app before it is added. They can be read in full and changed. */
export function Brief({
  text,
  original,
  change,
}: {
  text: string
  original: string
  change: (text: string) => void
}) {
  const { t } = useI18n()
  return (
    <details className="card appPart">
      <summary className="partHead">
        <span className="tile">
          <NotebookPen />
        </span>
        <span>
          <b>{t('apps.brief')}</b>
          <small>{t('apps.briefAbout')}</small>
        </span>
        <small>
          {text === original ? t('apps.tokens', { count: tokensOf(text) }) : t('apps.briefChanged')}
        </small>
        <ChevronDown />
      </summary>
      <BriefText text={text} original={original} change={change} />
    </details>
  )
}
