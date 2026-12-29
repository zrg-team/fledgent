import { FilePlus2, FileText, FolderOpen, FolderPlus, X } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { Setting } from '../../components/Setting'
import { useI18n } from '../../i18n/I18nProvider'
import { demo } from '../../services/api'
import { AutoCheck } from '../grow/AutoCheck'
import { Schedule } from './Schedule'
import { canPick, useAdd } from './useAdd'

/** What the agent reads, and when. */
export function Sources({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a, send, working } = ctx
  const d = a.documents
  const { add, pick, failed } = useAdd(ctx)
  const [path, setPath] = useState('')
  const auto = !!a.grow?.documents
  const late = !auto && !!d?.every && !a.awake && Date.now() > d.at + (d.every + 60) * 1000
  return (
    <section className="card pad space">
      <h2>{t('documents.sources')}</h2>
      {d?.sources.length ? (
        <ul className="rowList">
          {d.sources.map((s) => (
            <li className="row" key={s.path}>
              {s.folder ? <FolderOpen /> : <FileText />}
              <span>{s.path === '.' ? a.root : s.path}</span>
              <button
                className="iconBtn small"
                aria-label={t('documents.removeSource', { path: s.path })}
                data-tip={t(auto ? 'grow.removeHint' : 'documents.removeHint')}
                disabled={working}
                onClick={() => send({ op: 'documents', remove: s.path })}
              >
                <X />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>{t('documents.noSources')}</p>
      )}
      {canPick ? (
        <div className="flex wrap">
          <button className="btn" disabled={working} onClick={() => pick('files')}>
            <FilePlus2 />
            {t('documents.addFiles')}
          </button>
          <button className="btn" disabled={working} onClick={() => pick('folder')}>
            <FolderPlus />
            {t('documents.addFolder')}
          </button>
        </div>
      ) : (
        <form
          className="formPart"
          onSubmit={async (e) => {
            e.preventDefault()
            if (await add([path.trim()])) setPath('')
          }}
        >
          <label>
            {t('documents.path')}
            <span className="flex">
              <input
                required
                maxLength={512}
                placeholder="docs"
                value={path}
                onChange={(e) => setPath(e.target.value)}
              />
              <button className="btn" disabled={working || !path.trim()}>
                <FilePlus2 />
                {t('documents.add')}
              </button>
            </span>
          </label>
          <small>{t('documents.pathHint')}</small>
        </form>
      )}
      {failed && <Notice kind="warn">{t('documents.pickerFailed')}</Notice>}
      <small>{t('documents.types')}</small>
      <AutoCheck ctx={ctx} from="documents" />
      {!auto && (
        <Setting title={t('documents.schedule')} body={t('documents.scheduleHint')}>
          <Schedule ctx={ctx} />
        </Setting>
      )}
      {late && !demo && (
        <Notice kind="warn">
          {t('documents.late')}{' '}
          <button className="link" onClick={() => send({ op: 'documents', every: d.every })}>
            {t('app.restartWorker')}
          </button>
        </Notice>
      )}
    </section>
  )
}
