import { clientFacts, type Client, type FilePlace, type FilesLook } from '@fledgent/contracts'
import { FileText } from 'lucide-react'
import { useRef } from 'react'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { inFolder, needsYes, skillFolder, type Controls } from './model'
import { AskRule, WhereChoice } from './WhereChoice'

export type Brings = NonNullable<FilesLook['brings']>
export type SetupChoice = {
  place: FilePlace
  /** Missing when the project has them already. */
  tasks?: boolean
  /** The user has said yes to a rule that counts for more than this project. */
  agreed: boolean
  /** The files of somebody else count, if the folder has some. */
  use: boolean
}
/** `later`: it is only written once there is something for it. */
export type Line = { path: string; about: string; later?: boolean }

/** What is written with this choice, each file with what it is for. */
export function useWillWrite(
  { place, tasks }: SetupChoice,
  clients: readonly Client[],
  name: string,
  /** The user has said something that every session starts with. */
  instructions: boolean,
) {
  const { t } = useI18n()
  const at = place === 'managed' ? '~/.fledgent/projects/…/' : inFolder
  const lines: Line[] = [
    { path: at + 'project.json', about: t('projectFiles.about_about') },
    {
      path: at + 'instructions.md',
      about: t('projectFiles.about_instructions'),
      later: !instructions,
    },
    { path: at + 'rules.md', about: t('projectFiles.about_rulesFile'), later: true },
    { path: at + skillFolder, about: t('projectFiles.about_skillsFolder'), later: true },
  ]
  if (place === 'project')
    for (const c of clients)
      lines.push({
        path: clientFacts[c].profile.replace('{name}', name),
        about: t('projectFiles.about_profile', { client: names[c] }),
      })
  if (tasks)
    lines.push({
      path: place === 'managed' ? '~/.fledgent/tasks/…/' : '.tasks/',
      about: t('projectFiles.about_tasks'),
      later: true,
    })
  return lines
}
export function useBringsSum() {
  const { t, fmt } = useI18n()
  return ({ files, rules, skills }: Brings) =>
    fmt.list([
      ...(files.some((x) => x.file === 'instructions.md' && x.text.trim())
        ? [t('projectFiles.instructions')]
        : []),
      ...(rules ? [t('projectFiles.about_rules', { count: rules })] : []),
      ...(skills ? [t('projectFiles.skills', { count: skills })] : []),
    ])
}

/** The question in the setup, right above the button that writes the files. */
export function SetupFiles({
  value,
  brings,
  controls,
  lines,
  busy,
  change,
  show,
}: {
  value: SetupChoice
  brings?: Brings
  controls?: Controls
  lines: Line[]
  busy: boolean
  change: (value: Partial<SetupChoice>) => void
  show: () => void
}) {
  const { t } = useI18n()
  const sum = useBringsSum()
  const place = useRef<HTMLElement>(null)
  /** The panel makes the page narrower, so the question moves. It stays where people look. */
  function open() {
    show()
    requestAnimationFrame(() => place.current?.scrollIntoView({ block: 'center' }))
  }
  const asks = !brings && value.place === 'ignored' && needsYes(controls).length > 0 && !value.agreed
  return (
    <section className="pfSetup" ref={place}>
      <header>
        <h2>{t(brings ? 'projectFiles.bringsTitle' : 'projectFiles.askTitle')}</h2>
        {!brings && <p>{t('projectFiles.askHint')}</p>}
      </header>
      {brings ? (
        <label className="pfBrings" data-on={value.use || undefined}>
          <input
            type="checkbox"
            checked={value.use}
            disabled={busy}
            onChange={(e) => change({ use: e.target.checked })}
          />
          <span>
            <b>{t('projectFiles.use')}</b>
            <small>{t(value.use ? 'projectFiles.bringsHint' : 'projectFiles.useOff')}</small>
          </span>
        </label>
      ) : (
        <WhereChoice
          value={value.place}
          controls={controls}
          disabled={busy}
          choose={(place) => change({ place, agreed: false })}
        />
      )}
      {asks && controls && (
        <AskRule controls={controls} disabled={busy} agree={() => change({ agreed: true })} />
      )}
      <div className="pfUnder">
        {value.tasks !== undefined && (
          <label>
            <input
              type="checkbox"
              checked={value.tasks}
              disabled={busy}
              onChange={(e) => change({ tasks: e.target.checked })}
            />
            <b>{t('app.page_tasks')}</b>
            <small>{t('projectFiles.tasksHint')}</small>
          </label>
        )}
        <span>
          <FileText />
          {brings
            ? sum(brings)
            : t('projectFiles.willWrite', { count: lines.filter((x) => !x.later).length })}
          <button type="button" className="link" onClick={open}>
            {t('projectFiles.showFiles')}
          </button>
        </span>
      </div>
    </section>
  )
}

/** The list, in the panel that the setup has already. What somebody else has written shows its text. */
export function WrittenList({
  lines,
  brings,
  close,
}: {
  lines: Line[]
  brings?: Brings
  close: () => void
}) {
  const { t } = useI18n()
  const list = (all: Line[]) => (
    <ul className="pfList pfWide">
      {all.map((x) => (
        <li key={x.path}>
          <b>{x.path}</b>
          <small>{x.about}</small>
        </li>
      ))}
    </ul>
  )
  const later = lines.filter((x) => x.later)
  return (
    <DetailsPanel of="files" close={close}>
      <DetailsTitle
        kind={t(brings ? 'projectFiles.bringsHint' : 'projectFiles.listHint')}
        mark={<FileText />}
      >
        {t(brings ? 'projectFiles.bringsTitle' : 'projectFiles.listTitle')}
      </DetailsTitle>
      {brings ? (
        <ul className="pfList pfWide">
          {brings.files.map((x) => (
            <li key={x.file}>
              <b>{inFolder + x.file}</b>
              <pre>{x.text}</pre>
            </li>
          ))}
        </ul>
      ) : (
        <>
          {list(lines.filter((x) => !x.later))}
          {later.length > 0 && <h3>{t('projectFiles.laterTitle')}</h3>}
          {list(later)}
        </>
      )}
    </DetailsPanel>
  )
}
