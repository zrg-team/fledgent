import { useI18n } from '../../i18n/I18nProvider'
import { noteMarkdown, taskMarkdown } from './model'
import { folderProblem } from './location'
import type { Folder } from './store'

/** Says that a folder could not be read or saved, and what can be done about it. */
export function FileProblem({ files }: { files: Folder<'tasks'> | Folder<'handoffs'> }) {
  const { t: tr } = useI18n()
  return (
    <>
      {files.error && (
        <div role="alert" className="ftProblem">
          {folderProblem(files.error, tr)}{' '}
          <button className="btn small" onClick={files.retry}>
            {tr('tasks.retry')}
          </button>
          {files.pending.size > 0 && (
            <>
              <button
                className="btn small"
                onClick={() =>
                  navigator.clipboard.writeText(
                    files.items
                      .filter((i) => files.pending.has(i.name))
                      .map((i) => ('body' in i ? noteMarkdown(i) : taskMarkdown(i)))
                      .join('\n\n'),
                  )
                }
              >
                {tr('tasks.copyEdits')}
              </button>
              <button
                className="btn small"
                onClick={() => {
                  if (window.confirm(tr('tasks.discardUnsavedEditsAndRead'))) files.discard()
                }}
              >
                {tr('tasks.reload')}
              </button>
            </>
          )}
        </div>
      )}
      {!!files.invalid.length && (
        <p className="ftProblem">
          {tr('tasks.couldNotParse')} {files.invalid.join(', ')}.{' '}
          {tr('tasks.theseFilesWereLeftUntouched')}
        </p>
      )}
    </>
  )
}
