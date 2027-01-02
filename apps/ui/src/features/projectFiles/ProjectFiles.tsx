import type { FilePlace } from '@fledgent/contracts'
import { Check, Eye, FolderOpen, FolderX, RotateCcw, Share2, ShieldAlert, Unplug } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Pick } from '../../components/Pick'
import { useI18n } from '../../i18n/I18nProvider'
import type { FilesAct } from '../../services/api'
import { want } from '../../lib/wanted'
import { projectHost } from '../../services/host'
import { useUpdate } from '../update/store'
import { FileRows, type Acts } from './FileRows'
import { canIgnore, inFolder, rowsOf, wholeOf, type Controls, type Whole } from './model'
import { MoveFiles } from './MoveFiles'
import { ShareLearned } from './ShareLearned'
import { useFilesLook, useProjectFiles } from './useProjectFiles'
import { usePlaces } from './WhereChoice'

const keeps = ['newer', 'file', 'app'] as const
/** In a browser there is no window that could show a folder. */
const canShow = !projectHost

/** Where the files of a project are, what is in them, and what stands out. */
export function ProjectFiles({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a } = ctx
  const { found, busy, act, load } = useProjectFiles(a, ctx.refresh, ctx.fail)
  const look = useFilesLook({ id: a.id }, a.files?.place),
    controls = look === 'failed' ? undefined : look?.controls
  const [moving, move] = useState<FilePlace>(),
    [sharing, share] = useState(false),
    [keep, choose] = useState<(typeof keeps)[number]>('newer')
  const update = useUpdate()
  if (!found) return null
  const { files: place = 'managed', learned = [] } = found
  const rows = rowsOf(found),
    whole = wholeOf(found),
    both = rows.filter((r) => r.state === 'both')
  const acts: Acts = {
    busy,
    openFile:
      place === 'managed'
        ? canShow
          ? ({ file }) => void act({ act: 'folder', files: [file] })
          : undefined
        : ({ file }) => {
            ctx.go('files')
            want('file', { project: a.id, path: inFolder + file })
          },
    openText: (r) => ctx.go(r.kind === 'instructions' ? 'instructions' : 'grown'),
    undo: (r) => void act({ act: 'undo', files: [r.file] }),
    restore: (r) => void act({ act: 'restore', files: [r.file] }),
    notKey: (r) => void act({ act: 'allow', noKeys: r.keys?.map((k) => k.id) ?? [] }),
    update: update?.able ? () => ctx.go('settings') : undefined,
    settle: (r, keep) => void act({ act: 'decide', keep, files: [r.file] }),
  }
  return (
    <section className="card pad pfCard" id="projectFiles" aria-busy={busy}>
      <div className="between">
        <h2>{t('projectFiles.title')}</h2>
        {canShow && (
          <button
            type="button"
            className="btn small"
            title={found.folder}
            disabled={whole?.kind === 'away' || whole?.kind === 'gone'}
            onClick={() => void act({ act: 'folder' })}
          >
            <FolderOpen />
            {t('projectFiles.open')}
          </button>
        )}
      </div>
      <p>{t('projectFiles.hint')}</p>
      <Where {...{ place, controls, move }} away={whole?.kind === 'away'} />
      {whole ? (
        <WholeFolder
          {...{ whole, busy, act, load, move }}
          count={rows.length}
          windows={found.folder.includes('\\')}
          managed={place === 'managed'}
        />
      ) : (
        <>
          {both.length > 1 && (
            <div className="pfWhole pfSettle" data-ask role="status">
              <div>
                <b>{t('projectFiles.settleTitle', { count: both.length })}</b>
              </div>
              <select
                aria-label={t('projectFiles.rule')}
                value={keep}
                onChange={(e) => choose(e.target.value as typeof keep)}
              >
                {keeps.map((x) => (
                  <option key={x} value={x}>
                    {t(`projectFiles.settle_${x}`)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn small primary"
                disabled={busy}
                onClick={() => void act({ act: 'decide', keep })}
              >
                <Check />
                {t('projectFiles.settle')}
              </button>
            </div>
          )}
          <FileRows rows={rows} acts={acts} />
        </>
      )}
      {learned.length > 0 && !whole && (
        <div className="setting pfLearned">
          <div>
            <b>{t('projectFiles.learned', { count: learned.length })}</b>
            <p>{t('projectFiles.learnedHint', { count: learned.length })}</p>
          </div>
          <button type="button" className="btn small" aria-haspopup="dialog" onClick={() => share(true)}>
            <Share2 />
            {t('projectFiles.share')}…
          </button>
        </div>
      )}
      {moving && (
        <MoveFiles
          {...{ ctx, rows, act, controls, openText: acts.openText }}
          from={place}
          to={moving}
          close={() => move(undefined)}
        />
      )}
      {sharing && <ShareLearned {...{ a, learned, act, busy }} close={() => share(false)} />}
    </section>
  )
}

function Where({
  place,
  controls,
  away,
  move,
}: {
  place: FilePlace
  controls?: Controls
  away: boolean
  move: (to: FilePlace) => void
}) {
  const { t } = useI18n()
  const { about, shown } = usePlaces(controls)
  const all = shown.includes(place) ? shown : [...shown, place]
  return (
    <div className="setting pfWhere">
      <b>{t('projectFiles.where')}</b>
      <div>
        <Pick
          label={t('projectFiles.where')}
          chosen={place}
          disabled={away}
          choose={(next) => next !== place && move(next)}
          items={all.map((id) => ({
            id,
            name: t(`projectFiles.${id}`),
            about: about(id),
            disabled: id === 'ignored' && id !== place && !canIgnore(controls),
          }))}
        />
        <small>{about(place)}</small>
      </div>
    </div>
  )
}

const icons = { away: Unplug, gone: FolderX, denied: ShieldAlert, left: Eye, stuck: FolderX }

/** When something is wrong with the folder itself, its files have nothing more to say. */
function WholeFolder({
  whole: { kind, why },
  count,
  windows,
  managed,
  busy,
  act,
  load,
  move,
}: {
  whole: Whole
  count: number
  windows: boolean
  managed: boolean
  busy: boolean
  act: (what: FilesAct) => Promise<boolean>
  load: () => void
  move: (to: FilePlace) => void
}) {
  const { t } = useI18n()
  const Icon = icons[kind]
  const hint =
    kind === 'gone'
      ? t('projectFiles.goneHint', { count })
      : kind === 'denied'
        ? t(windows ? 'projectFiles.deniedWindows' : 'projectFiles.deniedHint')
        : kind === 'stuck'
          ? t('projectFiles.stuckHint', { why: t(`settings.file_${why}`) })
          : t(`projectFiles.${kind}Hint`)
  return (
    <div className="pfWhole" data-ask={kind !== 'away' || undefined} role="status">
      <Icon />
      <div>
        <b>{t(`projectFiles.${kind}`)}</b>
        <p>{hint}</p>
        {kind !== 'away' && (
          <div className="pfActs">
            <button
              type="button"
              className="btn small primary"
              disabled={busy}
              onClick={() =>
                kind === 'gone' || kind === 'left' ? void act({ act: 'restore' }) : load()
              }
            >
              {kind === 'gone' && <RotateCcw />}
              {t(
                kind === 'gone'
                  ? 'projectFiles.restore'
                  : kind === 'left'
                    ? 'projectFiles.leaveOut'
                    : 'projectFiles.tryAgain',
              )}
            </button>
            {!managed && (
              <button
                type="button"
                className="btn small"
                disabled={busy}
                onClick={() =>
                  kind === 'gone' ? void act({ act: 'move', to: 'managed' }) : move('managed')
                }
              >
                {t('projectFiles.manage')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
