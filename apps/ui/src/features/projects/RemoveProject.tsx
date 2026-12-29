import { clients, type View } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { Confirm } from '../../components/Confirm'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'

/** Deleting cannot be undone, so the user first sees what goes and what stays. */
export function RemoveProject({ ctx, a, close }: { ctx: Ctx; a: View; close: () => void }) {
  const { t } = useI18n()
  const learned = a.policy.rules.length + (a.policy.skills?.length ?? 0),
    running = ctx.terminals.list.filter((x) => x.agent === a.id && !x.ended).length
  // One that was edited outside the app is not deleted.
  const profiles = clients
    .map((c) => a.profiles[c])
    .filter((p) => p.state === 'ready' || p.state === 'stale')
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
        {learned > 0 ? t('projects.removeLearned', { count: learned }) : t('projects.removeSettings')}{' '}
        {running > 0 && t('projects.removeEnds', { count: running })}
      </Notice>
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
