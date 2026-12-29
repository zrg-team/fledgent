import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { RemoveProject } from './RemoveProject'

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
