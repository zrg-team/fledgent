import type { TeamQuestion, WorkItem, WorkPlace, WorkVersion } from '@fledgent/contracts'
import { toText, translateText } from '@fledgent/i18n'
import { BadgeCheck, Check, Columns2, FolderOpen, FolderTree, SquareTerminal } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import type { WorkArea } from '../../app/modes'
import { FitRow } from '../../components/FitRow'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { want } from '../../lib/wanted'
import { preview, work } from '../../services/api'
import { fileSize } from '../preview/model'
import { pending } from '../team/questionModel'
import { doingOf, makerOf, newest, titleOf, versionOf } from './model'
import { setDesk, setLook, type Look } from './store'

type Props = {
  ctx: Ctx
  area: WorkArea
  item: WorkItem
  items: WorkItem[]
  version: WorkVersion
  look: Look
  rounds: TeamQuestion[]
  labelOf: (version: WorkVersion) => string
  put: (item: WorkItem) => void
  refresh: () => Promise<void>
}

/** One work: its versions, one of them as large as it gets or two beside each other, and its approval. */
export function OneWork({
  ctx,
  area,
  item,
  items,
  version,
  look,
  rounds,
  labelOf,
  put,
  refresh,
}: Props) {
  const { t, fmt } = useI18n()
  const { a } = ctx
  const [saving, wait] = useState(false)
  const { versions, approved } = item
  const place = look.places?.[version.file]
  const beside = versionOf(item, look.beside)
  const comparing = beside && beside !== version
  const change = (next: Partial<Look>) => setLook(a.id, item, { ...look, file: version.file, ...next })
  const select = (place?: WorkPlace) => change({ places: { ...look.places, [version.file]: place } })
  function show(file: string) {
    // The one beside it changes places with it, so that two versions never become one.
    change({ file, beside: look.beside === file ? version.file : look.beside })
  }
  const others = versions.filter((v) => v !== version)
  /** What it is worth to be compared with: what was approved, or else what was there before. */
  const against = () =>
    others.find((v) => v.file === approved?.file) ??
    others.findLast((v) => v.n <= version.n) ??
    others.at(-1)
  const isApproved = approved?.file === version.file && approved.same
  async function approve() {
    wait(true)
    try {
      const { file, stamp } = version
      put(await work.approve(a.id, { kind: area.kind, item: item.key, file, stamp, on: !isApproved }))
      // It is kept with the project, so the page has an older one of that now.
      ctx.refresh()
    } catch (e) {
      ctx.flash({ say: (t) => translateText(toText(e), t) })
      void refresh()
    } finally {
      wait(false)
    }
  }
  const maker = makerOf(rounds, version.file)
  const session = maker && ctx.terminals.list.find((x) => x.id === maker.answer.session)
  const doing = doingOf(rounds)
  const newer = look.file && newest(item) !== version && newest(item).at > version.at
  const mark = (v: WorkVersion) =>
    approved?.file === v.file && (
      <Check aria-label={t('work.approved')} data-stale={!approved.same || undefined} />
    )
  const View = area.View
  const stage = (v: WorkVersion, main: boolean) => (
    // A text that changes stays where it is, with what is selected. A picture or a video starts again.
    <div className="workSide" key={area.kind === 'text' ? v.file : v.file + ' ' + v.stamp}>
      {comparing && (
        <b className="workLabel">
          {labelOf(v)}
          {mark(v)}
        </b>
      )}
      <View
        ctx={ctx}
        version={v}
        place={main ? place : undefined}
        select={main ? select : undefined}
        changed={() => void refresh()}
      />
    </div>
  )
  return (
    <section className="workMain" aria-label={titleOf(item, items)}>
      <div className="workHead">
        <FitRow
          instead={
            <select
              aria-label={t('work.versions')}
              value={version.file}
              onChange={(e) => show(e.target.value)}
            >
              {versions.map((v) => (
                <option key={v.file} value={v.file}>
                  {labelOf(v) + (approved?.file === v.file ? ' · ' + t('work.approved') : '')}
                </option>
              ))}
            </select>
          }
        >
          <div className="workStrip" role="group" aria-label={t('work.versions')}>
            {versions.map((v) => (
              <button
                key={v.file}
                type="button"
                aria-pressed={v === version}
                title={v.file + ' · ' + fmt.moment(v.at)}
                onClick={() => show(v.file)}
              >
                {labelOf(v)}
                {mark(v)}
              </button>
            ))}
          </div>
        </FitRow>
        <div className="workTools">
          <button
            type="button"
            className="btn small ghost"
            aria-pressed={!!comparing}
            disabled={!others.length}
            onClick={() => change({ beside: comparing ? undefined : against()?.file })}
          >
            <Columns2 />
            {t('work.compare')}
          </button>
          {comparing && others.length > 1 && (
            <select
              aria-label={t('work.compareWith')}
              value={beside.file}
              onChange={(e) => change({ beside: e.target.value })}
            >
              {others.map((v) => (
                <option key={v.file} value={v.file}>
                  {labelOf(v)}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="iconBtn"
            aria-label={t('preview.folder')}
            data-tip={t('preview.folder')}
            onClick={() => void preview.show(a.id, version.file, 'folder').catch(ctx.fail)}
          >
            <FolderOpen />
          </button>
          <button
            type="button"
            className="iconBtn"
            aria-label={t('work.inFiles')}
            data-tip={t('work.inFiles')}
            onClick={() => {
              ctx.go('files')
              want('file', { project: a.id, path: version.file })
            }}
          >
            <FolderTree />
          </button>
          <button
            type="button"
            className={'btn small ' + (isApproved ? 'soft' : 'primary')}
            aria-pressed={isApproved}
            disabled={saving}
            onClick={() => void approve()}
          >
            <BadgeCheck />
            {t(isApproved ? 'work.approved' : 'work.approve')}
          </button>
        </div>
      </div>
      <div className="workFacts">
        <span className="cut" title={version.file}>
          {version.file}
        </span>
        <span>{fmt.moment(version.at)}</span>
        <span>{fileSize(fmt, version.size)}</span>
        {maker && (
          <span>
            {t('work.madeBy', { name: maker.answer.name, client: names[maker.answer.client] })}
          </span>
        )}
        {session && (
          <button type="button" className="link" onClick={() => ctx.openTerminal(session.id)}>
            <SquareTerminal />
            {t('work.session')}
          </button>
        )}
        {approved?.file === version.file && !approved.same && <em>{t('work.approvedOld')}</em>}
      </div>
      {(doing || newer) && (
        <div
          className="workDoing"
          role="status"
          data-state={doing?.answer.waiting ? 'waiting' : doing?.answer.state}
        >
          {doing && (
            <span>
              {t(
                doing.answer.waiting
                  ? 'work.isWaiting'
                  : pending(doing.answer)
                    ? 'work.isWorking'
                    : doing.answer.state === 'stopped'
                      ? 'work.isStopped'
                      : 'work.hasFailed',
                { name: doing.answer.name },
              )}
            </span>
          )}
          {doing && (
            <button
              type="button"
              className="link"
              onClick={() => setDesk(a.id, { chat: true, front: 'chat' })}
            >
              {t('work.openChat')}
            </button>
          )}
          {newer && (
            <button type="button" className="link" onClick={() => show(newest(item).file)}>
              {t('work.newer', { name: labelOf(newest(item)) })}
            </button>
          )}
        </div>
      )}
      <div className="workStage" data-pair={!!comparing || undefined}>
        {comparing && stage(beside, false)}
        {stage(version, true)}
      </div>
    </section>
  )
}
