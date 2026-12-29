import { translateText } from '@fledgent/i18n'
import { LoaderCircle, Zap } from 'lucide-react'
import { useCallback, useState } from 'react'
import type { Ctx } from '../../app/context'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { Notice } from '../../components/Notice'
import { Fact, PageBar } from '../../components/PageBar'
import { ToolButton } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { rowsOf } from '../../lib/newSkills'
import { Advanced } from '../grow/Advanced'
import { Detail } from './Detail'
import { OneFile } from './OneFile'
import { Review } from './Review'
import { Sources } from './Sources'

/** Files and folders the agent turns into skills. */
export function Documents({ ctx }: { ctx: Ctx }) {
  const { t, fmt } = useI18n()
  const { a, send, working, doing } = ctx,
    d = a.documents,
    auto = !!a.grow?.documents,
    reading = doing === 'readDocuments'
  const rows = rowsOf(a, t)
  const [shown, show] = useState(''),
    row = rows.find((r) => r.name === shown)
  const close = useCallback(() => show(''), [])
  return (
    <>
      <PageBar
        facts={
          <>
            <Fact>{t('documents.files', { count: Object.keys(d?.files ?? {}).length })}</Fact>
            <span>
              {d?.at ? t('documents.lastRead', { time: fmt.time(d.at) }) : t('documents.neverRead')}
            </span>
          </>
        }
      >
        {!auto && !!d?.sources.length && (
          <ToolButton
            main={!d.drafts.length}
            icon={reading ? LoaderCircle : Zap}
            name={t(reading ? 'documents.reading' : 'documents.readNow')}
            busy={reading}
            disabled={working}
            onClick={() => void send({ op: 'readDocuments' })}
          />
        )}
      </PageBar>
      <p className="docIntro">{t(auto ? 'grow.pageHint' : 'documents.subtitle')}</p>
      {d?.error && <Notice kind="warn">{translateText(d.error, t)}</Notice>}
      {!!rows.length && <Review ctx={ctx} rows={rows} shown={shown} show={show} />}
      <div className="docSources" data-one={auto || undefined}>
        <Sources ctx={ctx} />
        {!auto && <OneFile ctx={ctx} />}
      </div>
      {auto && (
        <Advanced>
          <OneFile ctx={ctx} />
        </Advanced>
      )}
      {row && (
        <DetailsPanel of={row.name} name="hasParts" close={close}>
          <Detail ctx={ctx} row={row} auto={auto} />
        </DetailsPanel>
      )}
    </>
  )
}
