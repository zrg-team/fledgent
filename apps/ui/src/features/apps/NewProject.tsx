import { slug, type App, type Client, type Machine, type View } from '@fledgent/contracts'
import { Plus } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { ClientChoice } from '../../components/ClientChoice'
import { FolderPick } from '../../components/FolderPick'
import { Tick } from '../../components/Tick'
import { useI18n } from '../../i18n/I18nProvider'
import { freeName, joined } from './model'
import { Places } from './Places'
import type { Plan } from './useSetUp'

/** A new folder with an agent that is made for the app. Everything is filled in, and can be changed. */
export function NewProject({
  agents,
  app,
  machine,
  start,
  install,
  needsClient,
}: {
  agents: View[]
  app: App
  machine?: Machine
  start: (plan: Plan) => void
  /** For a computer without any client. */
  needsClient?: ReactNode
  install: () => void
}) {
  const { t } = useI18n()
  const [name, rename] = useState(() => freeName(app.id, agents)),
    [folder, move] = useState(machine?.places[0].path ?? ''),
    [picked, choose] = useState<Client>(),
    [git, setGit] = useState(true),
    [problem, fail] = useState('')
  useEffect(() => {
    // Whatever the user has typed meanwhile stays.
    if (machine) move((old) => old || machine.places[0].path)
  }, [machine])
  const client = needsClient ? undefined : (picked ?? machine?.client)
  const valid = slug.safeParse(name).success,
    noGit = !!machine && !machine.programs.git
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        if (client) start({ name, client, root: joined(folder.trim(), name), git: git && !noGit })
      }}
    >
      <label>
        {t('apps.name')}
        <input
          required
          maxLength={48}
          value={name}
          aria-invalid={!valid}
          aria-describedby={valid ? undefined : 'appNameHint'}
          onChange={(e) => rename(e.target.value.toLowerCase().replace(/[\s_]+/g, '-'))}
        />
        {!valid && (
          <small id="appNameHint" data-tone="ask">
            {t('apps.nameHint')}
          </small>
        )}
      </label>
      <div className="formPart">
        <span className="formName">{t('apps.folder')}</span>
        <FolderPick
          label={t('apps.folder')}
          path={folder}
          choose={move}
          failed={() => fail(t('overview.noWindow'))}
        />
        {machine && <Places places={machine.places} folder={folder.trim()} move={move} />}
        <small>
          {problem || (folder && valid && t('apps.becomes', { path: joined(folder.trim(), name) }))}
        </small>
      </div>
      {needsClient ?? (
        <ClientChoice label={t('apps.worksWith')} chosen={client} {...{ machine, choose, install }} />
      )}
      <div className="rowList">
        <Tick
          on={git && !noGit}
          set={setGit}
          disabled={noGit}
          name={t('apps.git')}
          about={t(noGit ? 'apps.gitMissing' : 'apps.gitHint')}
        />
      </div>
      <button className="btn primary big" disabled={!valid || !folder.trim() || !client}>
        <Plus />
        {t('apps.create')}
      </button>
    </form>
  )
}
