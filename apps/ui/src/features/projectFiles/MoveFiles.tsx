import { clients, type FilePlace, type FilePlan } from '@fledgent/contracts'
import { toText, translateText } from '@fledgent/i18n'
import { ArrowRight, KeyRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Modal } from '../../components/Modal'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { planFiles, type FilesAct } from '../../services/api'
import { canIgnore, nameOf, needsYes, skillFolder, type Controls, type Row } from './model'
import { PlaceArt } from './PlaceArt'
import { AskRule } from './WhereChoice'

/** So many skills are named. The rest is a number. */
const named = 4

/** What moves, who can read it afterwards, and what has to happen before. Nothing moves until the click. */
export function MoveFiles({
  ctx,
  rows,
  from,
  to,
  controls = [],
  act,
  openText,
  close,
}: {
  ctx: Ctx
  rows: Row[]
  from: FilePlace
  to: FilePlace
  controls?: Controls
  act: (what: FilesAct) => Promise<boolean>
  openText: (row: Row) => void
  close: () => void
}) {
  const { t, fmt } = useI18n()
  const { a } = ctx
  const [plan, set] = useState<FilePlan>(),
    [problem, report] = useState(''),
    [busy, wait] = useState(false),
    [agreed, agree] = useState(false),
    [fine, allow] = useState<string[]>([])
  // Somebody takes a key out, and the next look sees that.
  useEffect(() => {
    let stopped = false
    planFiles(a.id, to).then(
      (next) => !stopped && set(next),
      (e) => !stopped && report(translateText(toText(e), t)),
    )
    return () => void (stopped = true)
  }, [a.id, a.version, to])
  const shared = to === 'project',
    keys = plan?.keys.filter((k) => !fine.includes(k.id)) ?? [],
    asks = to === 'ignored' && needsYes(plan?.controls).length > 0 && !agreed,
    stuck = to === 'ignored' && !!plan && !canIgnore(plan.controls)
  const moved = rows.filter((r) => plan?.files.includes(r.file)),
    skills = moved.filter((r) => r.kind === 'skill').map((r) => nameOf(r.file))
  const without = clients.filter(
    (c) => a.profiles[c].how !== 'shared' && a.profiles[c].state !== 'absent',
  )
  const has = (c: (typeof clients)[number]) => a.profiles[c].how === 'shared'
  async function go() {
    wait(true)
    const moved = await act({
      ...{ act: 'move', to, noKeys: fine, join: true },
      agreed: agreed ? needsYes(plan?.controls) : [],
    })
    wait(false)
    if (moved) close()
  }
  const at = (place: FilePlace) => (place === 'managed' ? '~/.fledgent' : a.name + '/.fledgent')
  return (
    <Modal title={t(`projectFiles.move_${to}`)} name="pfMove" busy={busy} close={close}>
      <div className="pfPath">
        <div>
          <PlaceArt where={from} />
          <code>{at(from)}</code>
        </div>
        <ArrowRight />
        <div>
          <PlaceArt where={to} />
          <code>{at(to)}</code>
        </div>
      </div>
      {keys.length > 0 && (
        <div className="pfWhole" data-ask role="alert">
          <KeyRound />
          <div>
            <b>{t('projectFiles.keyFound', { count: keys.length })}</b>
            {keys.map((k) => (
              <p key={k.file + k.id}>
                <code>{t('settings.fileLine', { file: k.file, line: k.line })}</code> {k.hint}
              </p>
            ))}
            <p>{t('projectFiles.keyHint')}</p>
            <div className="pfActs">
              <button
                type="button"
                className="btn small"
                onClick={() => {
                  const row = rows.find((r) => r.file === keys[0]!.file)
                  if (row) openText(row)
                }}
              >
                {t('projectFiles.openText')}
              </button>
              <button
                type="button"
                className="btn small"
                onClick={() => allow([...fine, ...keys.map((k) => k.id)])}
              >
                {t('projectFiles.notKey', { count: keys.length })}
              </button>
            </div>
          </div>
        </div>
      )}
      {plan ? (
        <section>
          <h3>{t(shared ? 'projectFiles.seen' : 'projectFiles.stays')}</h3>
          <ul className="pfList">
            {moved
              .filter((r) => r.kind !== 'skill')
              .map((r) => (
                <li key={r.file}>
                  <b>{r.file}</b>
                  <small>
                    {r.kind === 'instructions'
                      ? t('projectFiles.lines', { count: r.count })
                      : r.kind === 'rules'
                        ? t('projectFiles.about_rules', { count: r.count })
                        : t('projectFiles.about_about')}
                  </small>
                </li>
              ))}
            {skills.length > 0 && (
              <li>
                <b>{skillFolder}</b>
                <small>
                  {skills.length > named
                    ? t('projectFiles.skills', { count: skills.length })
                    : fmt.list(skills)}
                </small>
              </li>
            )}
          </ul>
        </section>
      ) : (
        !problem && <p role="status">{t('common.reading')}</p>
      )}
      {asks && plan && <AskRule controls={plan.controls} disabled={busy} agree={() => agree(true)} />}
      {problem && (
        <div role="alert">
          <Notice kind="warn">{problem}</Notice>
        </div>
      )}
      <div className="pfNotes">
        {!!plan?.there.length && <p>{t('projectFiles.joins', { count: plan.there.length })}</p>}
        {shared && !!plan?.learned && <p>{t('projectFiles.learnedStays', { count: plan.learned })}</p>}
        {shared && without.length > 0 && (
          <p>{t('projectFiles.profilesIn', { count: without.length })}</p>
        )}
        {shared && <p>{t('projectFiles.neverCommits')}</p>}
        {from === 'project' && controls.length > 0 && (
          <p>{t('projectFiles.historyStays', { system: fmt.list(controls.map((x) => x.title)) })}</p>
        )}
        {from === 'project' && clients.some(has) && <p>{t('projectFiles.profilesOut')}</p>}
      </div>
      <div className="formEnd">
        <button className="btn ghost" disabled={busy} onClick={close}>
          {t('common.cancel')}
        </button>
        <button
          className="btn primary"
          disabled={busy || !plan || keys.length > 0 || asks || stuck}
          onClick={() => void go()}
        >
          {t('projectFiles.move', { count: moved.length })}
        </button>
      </div>
    </Modal>
  )
}
