import type { Client, MemoryPlace } from '@fledgent/contracts'
import { toText, type Text, translateText } from '@fledgent/i18n'
import { ArrowRight, FolderX, Globe, Plus, X } from 'lucide-react'
import { useState } from 'react'
import type { AppCtx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { PlaceMark } from './MemoryGraph'
import { folderOf, isEverywhere, placeName } from './model'

/** The project whose memories are shown, with what can be done with its folder. */
export function ChosenPlace({
  ctx,
  place: p,
  leave,
}: {
  ctx: AppCtx
  place: MemoryPlace
  /** Shows those of all places again. */
  leave: () => void
}) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false),
    [problem, setProblem] = useState<Text>('')
  async function make({ folder, name, clients }: MemoryPlace) {
    setBusy(true)
    setProblem('')
    try {
      // The client that has written most of them is at work here. Without one, the app takes its own
      // suggestion.
      const most = Object.entries(clients).sort((a, b) => b[1] - a[1])[0]?.[0] as Client | undefined
      const made = await ctx.addProject({ op: 'create', name, root: folder!, client: most })
      ctx.openMemory(made.id)
    } catch (e) {
      setProblem(toText(e))
      setBusy(false)
    }
  }
  return (
    <>
      <div className="memPlace">
        {isEverywhere(p.id) ? <Globe /> : <PlaceMark id={p.id} />}
        <b className="cut">{placeName(p, ctx.db, t)}</b>
        <small className="cut">{folderOf(p, t)}</small>
        {!p.there && p.folder && (
          <span className="memMark" data-tone="ask">
            <FolderX />
            <span>{t('memory.gone')}</span>
          </span>
        )}
        {p.agent ? (
          <button className="link" onClick={() => ctx.openMemory(p.agent!)}>
            {t('memory.openProject')}
            <ArrowRight />
          </button>
        ) : (
          p.folder &&
          p.there && (
            <button className="link" disabled={busy} onClick={() => void make(p)}>
              <Plus />
              {t('memory.makeProject')}
            </button>
          )
        )}
        <button
          className="iconBtn small"
          data-tip={t('memory.leavePlace')}
          aria-label={t('memory.leavePlace')}
          onClick={leave}
        >
          <X />
        </button>
      </div>
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
    </>
  )
}
