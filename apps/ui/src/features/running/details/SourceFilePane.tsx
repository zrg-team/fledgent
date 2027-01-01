import type { LiveDiff, LivePlace, LiveSourceFile } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'
import { running } from '../../../services/api'
import { Count } from '../Count'
import type { DetailsProps } from '../Details'
import { byWhom } from '../source'
import { useCommit } from './CommitPane'
import { FileHead } from './FileHead'
import { Patch } from './Patch'

type Props = DetailsProps & { place: LivePlace; path: string; commit?: string }
const none: LiveSourceFile[] = []

/** What is changed in a file since the last commit, or in one commit. */
export function SourceFilePane({ ctx, sessions, place, path, commit, open }: Props) {
  const { t } = useI18n()
  const { id } = ctx.a
  const tree = place.id
  const committed = useCommit(id, tree, commit ?? '').found?.files
  // The same order as in the list, so that people can read one after the other.
  const files = useMemo(() => {
    if (commit) return committed ?? none
    const { groups, rest } = byWhom(place, sessions)
    return [...groups.flatMap((g) => g.files), ...rest]
  }, [commit, committed, place, sessions])
  const file = files.find((f) => f.path === path)
  const [state, set] = useState<{ diff?: LiveDiff; problem?: Text }>({})
  // The same file can be written again while it is open.
  const from = file?.from ?? undefined,
    stamp = [path, file?.at, file?.more, file?.less, from].join()
  const known = !!file
  useEffect(() => {
    let left = false
    if (!known) return
    running.diff(id, { tree, path, from, commit }).then(
      (diff) => !left && set({ diff }),
      (e) => !left && set({ problem: toText(e) }),
    )
    return () => {
      left = true
    }
  }, [id, tree, commit, stamp, known])
  const { diff, problem } = state
  const back = () => open(commit ? { pane: 'commit', tree, id: commit } : { pane: 'source', tree })
  const title = commit
    ? ([...place.commits, ...place.incoming].find((c) => c.id === commit)?.title ?? commit.slice(0, 7))
    : t('source.changes', { count: place.changed })
  const note = problem
    ? translateText(problem, t)
    : !file && (!commit || committed)
      ? t('source.committed')
      : diff === undefined
        ? t('common.reading')
        : !diff?.patch
          ? t('running.noPreview')
          : !diff.patch.length && t('source.noLines')
  return (
    <>
      <header className="rnHead">
        <FileHead
          {...{ title, back, path }}
          order={files.map((f) => f.path)}
          go={(path) => open({ pane: 'sourceFile', tree, path, commit })}
          how={t(file ? `source.how_${file.how}` : 'source.how_changed')}
          amount={file && file.more !== null && <Count {...file} />}
        />
        {file?.from && <small className="cut">{t('source.wasAt', { path: file.from })}</small>}
        {diff?.cut && <small>{t('source.cut')}</small>}
      </header>
      {note ? (
        <p className="rnNoText">{note}</p>
      ) : (
        diff?.patch && <Patch key={path} path={path} patch={diff.patch} />
      )}
    </>
  )
}
