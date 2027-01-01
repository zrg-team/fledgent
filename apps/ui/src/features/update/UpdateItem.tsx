import { ChevronDown, Download, LoaderCircle, RefreshCw } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { goesOn, problemOf, share, titleOf, type AppNews } from './model'
import { UpdateButton } from './UpdateButton'
import { UpdateNotes } from './UpdateNotes'

/** The new version in the list of the notifications. It stays there until it is installed. */
export function UpdateItem({ news, busy }: { news: AppNews; busy: number }) {
  const { t, fmt } = useI18n()
  const { stage, notes, done, total, failed } = news
  const part = share(news),
    broken = failed?.at === 'looking' ? undefined : failed,
    title = titleOf(news, t)
  const Icon = goesOn(news) ? LoaderCircle : stage === 'ready' ? RefreshCw : Download
  return (
    <section className="updateItem" aria-label={title}>
      <div>
        <Icon className={goesOn(news) ? 'turning' : undefined} />
        <span>
          <b>{title}</b>
          {!broken && (
            <small>
              {stage === 'loading'
                ? total
                  ? t('update.size', { done: fmt.bytes(done), total: fmt.bytes(total) })
                  : fmt.bytes(done)
                : t(stage === 'found' ? 'update.foundHint' : 'update.readyHint')}
            </small>
          )}
        </span>
        <UpdateButton news={news} />
      </div>
      {stage === 'loading' && (
        <div
          className={'workBar ' + (part === undefined ? 'open' : '')}
          role="progressbar"
          aria-label={title}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={part === undefined ? undefined : Math.floor(part * 100)}
        >
          <i style={part === undefined ? undefined : { width: part * 100 + '%' }} />
        </div>
      )}
      {stage === 'ready' && busy > 0 && (
        <p className="updateCuts">{t('update.cuts', { count: busy })}</p>
      )}
      {broken && (
        <p className="updateFailed">
          {problemOf(news, t)}
          <small>{broken.why}</small>
        </p>
      )}
      {notes && stage !== 'placing' && (
        <details>
          <summary>
            {t('update.notes')}
            <ChevronDown size={14} />
          </summary>
          <UpdateNotes text={notes} version={news.version} />
        </details>
      )}
    </section>
  )
}
