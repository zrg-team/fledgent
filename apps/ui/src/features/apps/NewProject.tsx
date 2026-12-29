import { slug, type App, type Client, type Machine, type View } from '@fledgent/contracts'
import { FolderOpen, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ClientChoice } from '../../components/ClientChoice'
import { Tick } from '../../components/Tick'
import { useI18n } from '../../i18n/I18nProvider'
import { demo, folder as chooseFolder, native } from '../../services/api'
import { freeName, joined } from './model'
import { Places } from './Places'
import type { Plan } from './useSetUp'

/** A new folder with an agent that is made for the app. Everything is filled in, and can be changed. */
export function NewProject({
  agents,
  app,
  machine,
  start,
}: {
  agents: View[]
  app: App
  machine?: Machine
  start: (plan: Plan) => void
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
  const client = picked ?? machine?.client
  const valid = slug.safeParse(name).success,
    noGit = !!machine && !machine.programs.git
  async function browse() {
    try {
      const found = await chooseFolder()
      if (found) move(found)
    } catch {
      fail(t('apps.browseFailed'))
    }
  }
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
        <label>
          {t('apps.folder')}
          <span className="flex">
            <input
              required
              value={folder}
              placeholder={t('agents.absolutePath')}
              onChange={(e) => move(e.target.value)}
            />
            {native && !demo && (
              <button
                type="button"
                className="iconBtn line"
                aria-label={t('apps.browse')}
                data-tip={t('apps.browse')}
                onClick={browse}
              >
                <FolderOpen />
              </button>
            )}
          </span>
        </label>
        {machine && <Places places={machine.places} folder={folder.trim()} move={move} />}
        <small>
          {problem || (folder && valid && t('apps.becomes', { path: joined(folder.trim(), name) }))}
        </small>
      </div>
      <ClientChoice label={t('apps.worksWith')} machine={machine} chosen={client} choose={choose} />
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
