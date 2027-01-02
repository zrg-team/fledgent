import { clients, type View } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { Confirm } from '../../components/Confirm'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { inFolder } from '../projectFiles/model'
import { useProjectFiles } from '../projectFiles/useProjectFiles'

/** Deleting cannot be undone, so the user first sees what goes and what stays. */
export function RemoveProject({ ctx, a, close }: { ctx: Ctx; a: View; close: () => void }) {
  const { t, fmt } = useI18n()
  const { found } = useProjectFiles(a, () => {}, ctx.fail)
  const place = a.files?.place,
    all = found?.all ?? [],
    skills = all.filter((x) => x.file.startsWith('skills/')).length,
    rules = all.find((x) => x.file === 'rules.md')?.count
  const learned = a.policy.rules.length + (a.policy.skills?.length ?? 0),
    running = ctx.terminals.list.filter((x) => x.agent === a.id && !x.ended).length
  // One that was edited outside the app is not deleted, and one that others see stays with the files.
  const profiles = clients
    .map((c) => a.profiles[c])
    .filter((p) => !p.how && (p.state === 'ready' || p.state === 'stale'))
  return (
    <Confirm
      forGood
      title={t('projects.removeTitle', { name: a.name })}
      action={t('projects.remove')}
      problem={ctx.error}
      run={() => ctx.removeProject(a)}
      close={close}
    >
      <Notice kind="warn">
        {place
          ? t(place === 'managed' ? 'projectFiles.removeRestManaged' : 'projectFiles.removeRest')
          : learned > 0
            ? t('projects.removeLearned', { count: learned })
            : t('projects.removeSettings')}{' '}
        {running > 0 && t('projects.removeEnds', { count: running })}
      </Notice>
      {place && (
        <div className="pfStays">
          <p>{t(place === 'managed' ? 'projectFiles.removeManaged' : 'projectFiles.removeStays')}</p>
          <code>
            {place === 'managed'
              ? '~/.fledgent/removed/'
              : a.root.replace(/[\\/]$/, '') + '/' + inFolder}
          </code>
          <small>
            {fmt.list([
              ...(all.some((x) => x.file === 'instructions.md') ? [t('projectFiles.instructions')] : []),
              ...(rules ? [t('projectFiles.about_rules', { count: rules })] : []),
              ...(skills ? [t('projectFiles.skills', { count: skills })] : []),
            ])}
          </small>
        </div>
      )}
      {profiles.length > 0 && (
        <p>
          {t('projects.removeProfile')}{' '}
          {profiles.map((p, i) => (
            <span key={p.path}>
              {i > 0 && ', '}
              <code>{p.path}</code>
            </span>
          ))}
        </p>
      )}
      <p>
        {!a.folderGone && (
          <>
            {t('projects.removeKeeps')} <code>{a.root}</code>
            <br />
          </>
        )}
        {t('projects.removeTalks')}
      </p>
    </Confirm>
  )
}
