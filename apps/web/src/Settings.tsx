import { useEffect, useState } from 'react'
import type { ClientSetupProps, ProjectHost } from '../../ui/src/services/host'
import { Choices } from '../../ui/src/components/Choices'
import { Setting } from '../../ui/src/components/Setting'
import { useI18n } from '../../ui/src/i18n/I18nProvider'
import { fileSize } from '../../ui/src/features/preview/model'
import type { boot } from './runtime/guest'
import { RelayOptions } from './RelayOptions'
import { provider, saveProvider, savedProvider, type Connection } from './runtime/provider'
import { text } from './text'

export function webSettings(
  guest: Awaited<ReturnType<typeof boot>>,
  sync: () => Promise<void>,
  reload: () => Promise<void>,
) {
  return function WebSettings({ signIn }: { signIn: () => void }) {
    const { locale, fmt } = useI18n()
    const t = text(locale)
    const saved = savedProvider()
    const config = saved === 'off' ? undefined : (saved ?? guest.mode)
    const initial = config && 'base' in config ? config : undefined
    const [hosted, pick] = useState(!initial)
    const mode = guest.mode
    const isRelay = mode && 'relay' in mode
    const [base, url] = useState(initial?.base ?? '')
    const [model, select] = useState(initial?.model ?? '')
    const [space, setSpace] = useState<StorageEstimate>()
    const [kept, persist] = useState<boolean>()
    const [message, say] = useState('')
    const [error, fail] = useState('')
    const [busy, wait] = useState(false)
    async function refresh() {
      setSpace(await navigator.storage.estimate())
      persist(await navigator.storage.persisted?.())
    }
    useEffect(() => {
      void refresh().catch(() => fail(t.storage))
    }, [])
    async function update(task: () => Promise<void>) {
      wait(true)
      fail('')
      say('')
      try {
        await task()
      } catch (e) {
        fail(
          e instanceof Error && e.message === 'provider'
            ? hosted
              ? t.invalidRelay
              : t.invalid
            : t.storage,
        )
      } finally {
        wait(false)
      }
    }
    function restart(mode: 'fetch' | 'off' | { relay: string }) {
      void update(async () => {
        let next: Connection | 'off'
        try {
          next = mode === 'fetch' ? provider(base, model) : mode
        } catch {
          throw Error('provider')
        }
        if (!confirm(t.restart)) return
        await sync()
        saveProvider(next)
        await reload()
      })
    }
    const usage =
      space?.usage !== undefined && space.quota
        ? fileSize(fmt, space.usage) + ' / ' + fileSize(fmt, space.quota)
        : '…'
    return (
      <section className="card pad webSettings">
        <Setting
          title={t.disk + ' · ' + (guest.backend === 'opfs' ? 'OPFS' : 'IndexedDB')}
          body={guest.separate ? t.separateDisk : t.saved}
        >
          <span>{usage}</span>
        </Setting>
        {guest.separate && (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() =>
              void update(async () => {
                if (!confirm(t.restart)) return
                await sync()
                history.replaceState(null, '', location.pathname)
                await reload()
              })
            }
          >
            {t.originalDisk}
          </button>
        )}
        <Setting title={t.keep} body={kept ? t.kept : t.evict}>
          {navigator.storage.persist && !kept && (
            <button
              className="btn"
              disabled={busy}
              onClick={() =>
                void update(async () => {
                  if (!(await navigator.storage.persist())) say(t.denied)
                  await refresh()
                })
              }
            >
              {t.request}
            </button>
          )}
        </Setting>
        <Setting title={t.cleanup} body={t.safe}>
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              void update(async () => {
                if (!confirm(t.safe)) return
                const count = await guest.cleanup()
                await sync()
                await refresh()
                say(t.removed + ' ' + fmt.number(count))
              })
            }
          >
            {t.clean}
          </button>
        </Setting>
        {message && <p role="status">{message}</p>}
        <Setting title={t.tools} body={t.runtimes}>
          <span>Linux ARM64</span>
        </Setting>
        <Setting title="OpenCode" body={t.privacy}>
          <span>{isRelay ? new URL(mode.relay).host : guest.mode ? 'Browser Fetch' : t.off}</span>
        </Setting>
        <div className="webConnection">
          <Choices
            label={t.connection}
            chosen={hosted}
            choose={(value) => {
              pick(value)
              fail('')
            }}
            items={[
              { id: false, name: 'Browser Fetch' },
              { id: true, name: t.account },
            ]}
          />
          {hosted ? (
            <div className="webAccount">
              <p>{t.accountHint}</p>
              {isRelay && (
                <div className="flex">
                  <button type="button" className="btn primary" disabled={busy} onClick={signIn}>
                    {t.login}
                  </button>
                  <button type="button" className="btn" disabled={busy} onClick={() => restart('off')}>
                    {t.disconnect}
                  </button>
                </div>
              )}
              <details open={!isRelay}>
                <summary>{t.changeConnection}</summary>
                <RelayOptions
                  t={t}
                  suggested={guest.wisp}
                  active={isRelay ? mode.relay : undefined}
                  busy={busy}
                  choose={(relay) => restart({ relay })}
                />
              </details>
            </div>
          ) : (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault()
                restart('fetch')
              }}
            >
              <p>{t.connectHint}</p>
              <label>
                {t.endpoint}
                <input
                  type="url"
                  required
                  autoComplete="off"
                  value={base}
                  onChange={(e) => url(e.target.value)}
                  placeholder="http://localhost:11434/v1"
                />
              </label>
              <label>
                {t.model}
                <input
                  required
                  autoComplete="off"
                  value={model}
                  onChange={(e) => select(e.target.value)}
                  placeholder="qwen3:8b"
                />
              </label>
              <div className="flex">
                <button className="btn primary" disabled={busy || !base.trim() || !model.trim()}>
                  {t.connect}
                </button>
                {(guest.mode || config) && (
                  <button type="button" className="btn" disabled={busy} onClick={() => restart('off')}>
                    {t.disconnect}
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
    )
  }
}

// A connection change restarts Linux. Resume the same wizard or app afterwards.
export function clientSetup(
  guest: Awaited<ReturnType<typeof boot>>,
  sync: () => Promise<void>,
  reload: () => Promise<void>,
): ProjectHost['clientSetup'] {
  const active = guest.mode && 'relay' in guest.mode ? guest.mode.relay : undefined
  const fetchMode = guest.mode && 'base' in guest.mode
  return {
    installed: guest.online,
    usesAccount: !!active,
    desktopOnly: (locale) => text(locale).desktopOnly,
    Connection,
    sync,
  }
  function Connection({ change, returnTo, connected, offline }: ClientSetupProps) {
    const { locale, t: label } = useI18n()
    const t = text(locale)
    const [busy, wait] = useState(false)
    const [error, fail] = useState(false)
    async function connect(relay: string) {
      if (relay === active) return connected()
      if (!confirm(t.restart)) return
      wait(true)
      try {
        await sync()
        saveProvider({ relay })
        sessionStorage.setItem('resumeProjectSetup', returnTo ? JSON.stringify(returnTo) : 'yes')
        await reload()
      } catch {
        fail(true)
        wait(false)
      }
    }
    return (
      <>
        <div className="obRuns">
          <RelayOptions t={t} suggested={guest.wisp} active={active} choose={connect} busy={busy} />
          {error && <p role="alert">{t.storage}</p>}
        </div>
        <div className="obActs">
          <button className="btn ghost obLarge" disabled={busy} onClick={change}>
            {label('setup.getChange')}
          </button>
          {offline && (
            <button className="btn ghost obLarge" disabled={busy} onClick={offline}>
              {t.skip}
            </button>
          )}
          {fetchMode && (
            <button className="btn primary obLarge" disabled={busy} onClick={connected}>
              {t.keepFetch}
            </button>
          )}
        </div>
      </>
    )
  }
}
