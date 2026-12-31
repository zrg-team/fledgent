import { type Route, Protection, LocalSpec } from '@fledgent/contracts'
import { Globe, LockKeyhole, SquareTerminal } from 'lucide-react'
import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Choices } from '../../components/Choices'
import { Modal } from '../../components/Modal'
import { Notice } from '../../components/Notice'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { demo } from '../../services/api'
import { useInstallFor } from '../team/InstallFor'
import { CodeField } from '../vault/CodeField'

/** Adds a server of your own, or replaces the configuration of one. */
export function ServerForm({
  ctx,
  edit,
  close,
  installed,
}: {
  ctx: Ctx
  edit?: Route
  close: () => void
  installed?: (text: string) => void
}) {
  const { t } = useI18n()
  const target = useInstallFor(ctx, 'servers', '')
  const hasPassword = !!ctx.db.vault?.count,
    unlocked = !!ctx.db.vault?.unlocked
  const [transport, set] = useState(edit?.transport || 'stdio'),
    [error, warn] = useState(''),
    [store, setStore] = useState(false),
    [pending, wait] = useState(false)
  const form = useId(),
    key = useRef<HTMLDivElement>(null)
  // Its fields come up at the end of the form, below what can be seen of it.
  useEffect(() => {
    if (store) key.current!.scrollIntoView({ block: 'nearest' })
  }, [store])

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault()
    if (pending || (!edit && target.disabled)) return
    const f = new FormData(ev.currentTarget),
      field = (key: string) => String(f.get(key) || '').trim()
    const variable =
      transport === 'stdio' ? field('variable') : store ? 'MCP_BEARER_TOKEN' : field('bearer')
    const raw = (name: string) => String(f.get(name) ?? '')
    const protection = store
      ? Protection.safeParse({
          consent: true,
          variable,
          ...(!unlocked ? { passphrase: raw('passphrase') } : {}),
          secret: raw('secret'),
        })
      : undefined
    if (protection && !protection.success) return warn(t('mcp.invalidKey'))
    if (store && !hasPassword && raw('passphrase') !== raw('confirm')) return warn(t('mcp.codesDiffer'))
    if (store && !unlocked && raw('passphrase') === raw('secret')) return warn(t('mcp.codeIsKey'))
    const spec = LocalSpec.safeParse({
      name: field('name'),
      description: field('description'),
      transport,
      ...(transport === 'stdio'
        ? {
            command: field('command'),
            args: field('args').split(/\r?\n/).filter(Boolean),
            env: [
              ...new Set([
                ...(store ? [variable] : []),
                ...field('env')
                  .split(/[,\s]+/)
                  .filter(Boolean),
              ]),
            ],
          }
        : { url: field('url'), bearer: variable || undefined }),
    })
    if (!spec.success) return warn(t(transport === 'http' ? 'mcp.invalidHttp' : 'mcp.invalidStdio'))
    const protect = protection?.success ? { protect: protection.data } : {}
    if (!edit && !target.project) {
      warn('')
      if (
        await target.install({ op: 'teamInstallServer', spec: spec.data, ...protect }, spec.data.name)
      ) {
        if (store && !demo) ctx.refresh()
        if (target.member)
          installed?.(spec.data.name + ' · ' + t('team.privateInstall', { name: target.member.name }))
        close()
      }
      return
    }
    wait(true)
    try {
      if (
        await ctx.send({
          op: 'saveMcp',
          spec: spec.data,
          replace: edit?.localId,
          ...protect,
        })
      )
        close()
      else warn(t(store ? 'mcp.saveKeyFailed' : 'mcp.saveFailed'))
    } finally {
      wait(false)
    }
  }
  return (
    <Modal title={edit ? t('mcp.editTitle') : t('mcp.addTitle')} name="wideDialog" close={close}>
      <form id={form} className="form" autoComplete="off" onSubmit={submit}>
        {!edit && target.field}
        <Choices
          label={t('mcp.kind')}
          chosen={transport}
          choose={(kind) => {
            set(kind)
            setStore(false)
            warn('')
          }}
          items={[
            { id: 'stdio', icon: SquareTerminal, name: t('mcp.localCommand') },
            { id: 'http', icon: Globe, name: 'HTTP' },
          ]}
        />
        <div className="formPair even">
          <label>
            {t('mcp.serverName')}
            <input
              name="name"
              autoFocus
              pattern="[a-z][a-z0-9_\-]*"
              maxLength={48}
              required
              defaultValue={edit?.name.split('.').at(-1)}
              placeholder="my-server"
            />
          </label>
          <label>
            {t('mcp.description')}
            <input
              name="description"
              maxLength={160}
              defaultValue={edit?.description}
              placeholder={t('mcp.descriptionPlaceholder')}
            />
          </label>
        </div>
        {transport === 'stdio' ? (
          <>
            <label>
              {t('mcp.command')}
              <input name="command" required placeholder="node" />
            </label>
            <label>
              {t('mcp.arguments')}
              <textarea name="args" rows={2} placeholder={'/path/to/server.mjs\n--stdio'} />
            </label>
            <label>
              {store ? t('mcp.otherVariables') : t('mcp.variables')}
              <input name="env" placeholder="TOKEN_NAME, PROJECT_ID" />
            </label>
          </>
        ) : (
          <>
            <label>
              {t('mcp.httpAddress')}
              <input name="url" type="url" required placeholder="http://127.0.0.1:8080/mcp" />
            </label>
            {!store && (
              <label>
                {t('mcp.bearerVariable')}
                <input name="bearer" placeholder="MY_SERVER_TOKEN" />
              </label>
            )}
          </>
        )}
        <div className="keyBox" ref={key}>
          <label className="keepLine">
            <span>
              <b>{t('mcp.saveKey')}</b>
              <small>
                {t(store ? (unlocked ? 'mcp.vaultReady' : 'mcp.saveKeyNote') : 'mcp.namesOnly')}
              </small>
            </span>
            <Toggle
              on={store}
              label={t('mcp.saveKey')}
              flip={() => {
                setStore(!store)
                warn('')
              }}
            />
          </label>
          {store && (
            <>
              {demo && <small>{t('mcp.sampleKeys')}</small>}
              <div className="formPair even">
                {transport === 'stdio' && (
                  <label>
                    {t('mcp.keyVariable')}
                    <input name="variable" required placeholder="API_TOKEN" maxLength={128} />
                  </label>
                )}
                <label>
                  {transport === 'stdio' ? t('mcp.key') : t('mcp.bearerToken')}
                  <input
                    type="password"
                    autoComplete="new-password"
                    name="secret"
                    required
                    maxLength={16384}
                    placeholder={t('mcp.pasteKey')}
                  />
                </label>
              </div>
              {!unlocked && (
                <>
                  <div className="formPair even">
                    <CodeField
                      label={hasPassword ? t('vault.appCode') : t('mcp.createCode')}
                      newCode={!hasPassword}
                    />
                    {!hasPassword && <CodeField name="confirm" label={t('mcp.repeatCode')} newCode />}
                  </div>
                  <small>{hasPassword ? t('mcp.unlockOnce') : t('mcp.codeWarning')}</small>
                </>
              )}
            </>
          )}
        </div>
        {error && <Notice kind="warn">{error}</Notice>}
      </form>
      <div className="formEnd">
        <small>
          {t('mcp.noSecrets')}{' '}
          {edit ? t('mcp.editWarning') : target.project ? t('mcp.newIsOff') : t('mcp.trustNote')}
        </small>
        <button className="btn ghost" type="button" onClick={close}>
          {t('common.cancel')}
        </button>
        <button
          form={form}
          disabled={pending || (!edit && target.disabled)}
          className="btn primary"
          type="submit"
        >
          {store && <LockKeyhole />}
          {pending || target.pending
            ? t('mcp.saving')
            : store
              ? t('mcp.encryptAndSave')
              : edit
                ? t('mcp.replace')
                : t('mcp.save')}
        </button>
      </div>
    </Modal>
  )
}
