import { maxTeamFiles } from '@fledgent/contracts'
import { Check, FileText, Paperclip, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { finder } from '../../services/api'
import { useTyped } from '../search/useTyped'

type Props = { project: string; files: string[]; set: (files: string[]) => void; busy: boolean }

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
/** Only a text can go with a question. The app itself reads nothing that is hidden. */
const fits = ({ kind, path }: { kind: string; path: string }) =>
  !['folder', 'picture', 'video', 'sound', 'model', 'pdf'].includes(kind) &&
  !/(?:^|\/)\.|\.(?:docx|pptx|xlsx|epub|apkg|mid|zip)$/i.test(path)

/** Files of the project that go with a question. Nothing is added unless the user picks it here. */
export function AddFiles({ project, files, set, busy }: Props) {
  const { t } = useI18n()
  const at = useRef<HTMLButtonElement>(null)
  const [open, toggle] = useState(false)
  const [text, search] = useState('')
  // What was chosen before comes first. A row stays where it is when somebody clicks on it.
  const [first, start] = useState<string[]>([])
  const found = useTyped(
    open ? project + ' ' + text : undefined,
    () => finder.files({ project, text: text.trim(), count: 60 }),
    { wait: 70, again: (x) => x.reading, keep: true },
  )
  const hits = (found.value?.list ?? []).filter(fits).map((x) => x.path)
  const rows = text.trim() ? hits : [...first, ...hits.filter((path) => !first.includes(path))]
  const full = files.length >= maxTeamFiles
  return (
    <>
      <button
        type="button"
        className="whom"
        ref={at}
        data-tip={t('questions.addFiles')}
        disabled={busy}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => {
          search('')
          start(files)
          toggle(!open)
        }}
      >
        <Paperclip />
        <span className="cut">
          {files.length ? t('questions.files', { count: files.length }) : t('questions.addFiles')}
        </span>
      </button>
      {open && (
        <Popover
          at={at}
          name="teamPage"
          label={t('questions.addFiles')}
          role="menu"
          close={() => toggle(false)}
        >
          <div id="pop" className="people">
            <input
              type="search"
              autoFocus
              aria-label={t('questions.findFile')}
              placeholder={t('questions.findFile')}
              value={text}
              onChange={(e) => search(e.target.value)}
            />
            <div className="pickList">
              {rows.slice(0, 30).map((path) => {
                const chosen = files.includes(path)
                return (
                  <button
                    type="button"
                    className="who"
                    key={path}
                    role="menuitemcheckbox"
                    aria-checked={chosen}
                    disabled={full && !chosen}
                    title={path}
                    onClick={() => set(chosen ? files.filter((x) => x !== path) : [...files, path])}
                  >
                    <i className="tickBox">
                      <Check />
                    </i>
                    <span className="cut">{nameOf(path)}</span>
                    <small className="cut">{path.slice(0, -nameOf(path).length - 1)}</small>
                  </button>
                )
              })}
            </div>
            <small className="askFilesHint" role="status">
              {rows.length || found.asking || found.value?.reading
                ? t('questions.fileLimit', { count: maxTeamFiles })
                : t('questions.noFile')}
            </small>
          </div>
        </Popover>
      )}
    </>
  )
}

export function ChosenFiles({ files, set, busy }: Omit<Props, 'project'>) {
  const { t } = useI18n()
  if (!files.length) return null
  return (
    <div className="askFiles">
      {files.map((path) => (
        <span key={path} className="chip" title={path}>
          <FileText />
          <span className="cut">{nameOf(path)}</span>
          <button
            type="button"
            aria-label={t('questions.dropFile', { name: path })}
            data-tip={t('questions.dropFile', { name: nameOf(path) })}
            disabled={busy}
            onClick={() => set(files.filter((x) => x !== path))}
          >
            <X />
          </button>
        </span>
      ))}
    </div>
  )
}
