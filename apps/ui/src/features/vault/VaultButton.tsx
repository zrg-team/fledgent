import { Passcode } from '@fledgent/contracts'
import { ArrowRight, KeyRound, LockKeyhole, LockKeyholeOpen, Server, ShieldCheck } from 'lucide-react'
import { type FormEvent, useId, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Modal } from '../../components/Modal'
import { Notice } from '../../components/Notice'
import { ToolButton } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { demo } from '../../services/api'
import { CodeField } from './CodeField'

export function VaultButton({
  ctx,
  compact = false,
  launch,
  onAdd,
}: {
  ctx: Ctx
  compact?: boolean
  /** Starts an agent as soon as the vault is open. */
  launch?: () => Promise<void>
  onAdd?: () => void
}) {
  const { t } = useI18n()
  const [open, show] = useState(false),
    [change, edit] = useState(false),
    [error, warn] = useState(''),
    [pending, wait] = useState(false)
  const form = useId()
  const { count, unlocked } = ctx.db.vault ?? { count: 0, unlocked: false }
  const rows = ctx.a.freehand?.routes?.filter((x) => x.locked) ?? []
  const Icon = unlocked ? LockKeyholeOpen : LockKeyhole
  const close = () => {
    show(false)
    edit(false)
    warn('')
  }
  const label = launch
    ? t('vault.unlockAndRunAgent')
    : unlocked
      ? t('vault.opened')
      : count
        ? t('vault.openVault')
        : t('vault.vault')
  const needsCode = !!count && (!unlocked || change)
  if (compact && !count) return null
  const begin = { name: label, icon: Icon, onClick: () => show(true) }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (pending) return
    const data = new FormData(e.currentTarget)
    const value = (k: string) => String(data.get(k) ?? '')
    const passphrase = value('passphrase'),
      next = value('next')
    if (needsCode && !Passcode.safeParse(passphrase).success) return warn(t('vault.checkCode'))
    if (
      change &&
      (!Passcode.safeParse(next).success || next !== value('confirm') || next === passphrase)
    )
      return warn(t('vault.newCodeRules'))
    wait(true)
    warn('')
    try {
      const ok = await ctx.send(
        change
          ? { op: 'changePasscode', current: passphrase, next }
          : unlocked
            ? { op: 'lockVault' }
            : { op: 'unlockVault', passphrase },
      )
      if (!ok) return warn(t('vault.wrongCode'))
      close()
      if (!change && !unlocked) await launch?.()
    } finally {
      wait(false)
    }
  }
  function back() {
    if (!change) return close()
    edit(false)
    warn('')
  }
  return (
    <>
      {compact ? (
        <button
          type="button"
          className="iconBtn vaultButton"
          data-open={unlocked}
          aria-label={t('vault.labelMcp', { label })}
          data-tip={t('vault.labelMcp', { label })}
          onClick={begin.onClick}
        >
          <Icon />
        </button>
      ) : (
        <ToolButton {...begin} main={!!launch} count={launch ? undefined : count} />
      )}
      {open && (
        <Modal
          title={change ? t('vault.changeTitle') : launch ? t('vault.unlockToRun') : t('vault.title')}
          close={close}
        >
          <form id={form} autoComplete="off" className="form" onSubmit={submit}>
            <div className="vaultHead">
              <span className="tile">
                <ShieldCheck />
              </span>
              <div>
                <b>{count ? t('vault.keyCount', { count }) : t('vault.oneCode')}</b>
                <small>
                  {change
                    ? t('vault.changeHint')
                    : !count
                      ? t('vault.emptyHint')
                      : unlocked
                        ? t('vault.openedHint')
                        : t('vault.lockedHint')}
                </small>
              </div>
            </div>
            {!change && rows.length > 0 && (
              <ul className="rowList">
                {rows.map((r) => (
                  <li className="row" key={r.key}>
                    <Server />
                    <span>
                      <b>{r.name}</b>
                    </span>
                    <small>
                      {r.enabled ? t('common.enabledFor', { name: ctx.a.name }) : t('common.notEnabled')}
                    </small>
                  </li>
                ))}
              </ul>
            )}
            {needsCode && <CodeField label={change ? t('vault.currentCode') : t('vault.appCode')} />}
            {change && (
              <div className="formPair even">
                <CodeField name="next" label={t('vault.newCode')} newCode />
                <CodeField name="confirm" label={t('vault.repeatCode')} newCode />
              </div>
            )}
            {unlocked && !change && <small>{t('vault.lockHint')}</small>}
            {demo && needsCode && <small>{t('vault.sampleHint')}</small>}
            {error && <Notice kind="warn">{error}</Notice>}
          </form>
          <div className="formEnd">
            {count === 0 ? (
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  close()
                  onAdd?.()
                }}
              >
                {onAdd ? t('common.addMcp') : t('common.close')}
              </button>
            ) : (
              <>
                {unlocked && !change ? (
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => {
                      edit(true)
                      warn('')
                    }}
                  >
                    <KeyRound />
                    {t('vault.change')}
                  </button>
                ) : (
                  <button type="button" className="btn ghost" onClick={back}>
                    {t('common.cancel')}
                  </button>
                )}
                <button type="submit" form={form} disabled={pending} className="btn primary">
                  {unlocked && !change ? <LockKeyhole /> : <ArrowRight />}
                  {pending
                    ? t('vault.working')
                    : change
                      ? t('vault.changeAll')
                      : unlocked
                        ? t('vault.lockNow')
                        : launch
                          ? t('vault.unlockAndRun')
                          : t('vault.unlock')}
                </button>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
