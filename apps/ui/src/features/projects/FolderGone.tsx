import { toText, translateText } from '@fledgent/i18n'
import { FolderOpen, RefreshCw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { canPick, folder } from '../../services/api'
import { RemoveProject } from './RemoveProject'

export function FolderRecovery({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const [target, select] = useState('')
  const [busy, wait] = useState(false)
  const [problem, report] = useState('')
  async function recover(action: 'choose' | 'retry' | 'connect') {
    wait(true)
    report('')
    try {
      if (action === 'choose') select((await folder()) ?? '')
      else if (action === 'retry') {
        if (await ctx.submit({ op: 'list' })) report(t('projects.stillMissing'))
      } else if (!(await ctx.send({ op: 'relocateProject', root: target }))) select('')
    } catch (e) {
      report(translateText(toText(e), t))
    } finally {
      wait(false)
    }
  }
  return (
    <div className="folderRecovery">
      {target ? (
        <>
          <p>
            {t('projects.checkFolder', { name: ctx.a.name })} <code>{target}</code>
          </p>
          <button type="button" className="btn small" disabled={busy} onClick={() => select('')}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn small primary"
            disabled={busy}
            onClick={() => recover('connect')}
          >
            {t('projects.reconnect')}
          </button>
        </>
      ) : (
        <>
          {canPick ? (
            <button
              type="button"
              className="btn small primary"
              disabled={busy}
              onClick={() => recover('choose')}
            >
              <FolderOpen />
              {t('projects.locate')}
            </button>
          ) : (
            <small>{t('projects.locateDesktop')}</small>
          )}
          <button type="button" className="btn small" disabled={busy} onClick={() => recover('retry')}>
            <RefreshCw />
            {t('tasks.retry')}
          </button>
        </>
      )}
      {problem && <small role="status">{problem}</small>}
    </div>
  )
}

/** Says on every page of an agent that its folder is missing. It goes when the folder is back. */
export function FolderGone({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const [removing, remove] = useState(false)
  // The pages of this agent end with it, so the list of projects comes first.
  const fromList: Ctx = {
    ...ctx,
    removeProject(a) {
      ctx.go('projects')
      return ctx.removeProject(a)
    },
  }
  return (
    <>
      <Notice kind="warn folderGone">
        <div className="between">
          <div>
            <strong>{t('projects.folderGoneAt')}</strong> <code>{ctx.a.root}</code>
            <p>{t('projects.folderGoneBody')}</p>
            <FolderRecovery key={ctx.a.id} ctx={ctx} />
          </div>
          <button className="btn" onClick={() => remove(true)}>
            <Trash2 />
            {t('projects.remove')}
          </button>
        </div>
      </Notice>
      {removing && <RemoveProject ctx={fromList} a={ctx.a} close={() => remove(false)} />}
    </>
  )
}
