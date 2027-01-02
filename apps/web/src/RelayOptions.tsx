import { ChevronRight, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { relay } from './runtime/provider'
import { checkRelay, relayChoices } from './runtime/relays'
import type { Wording } from './text'

type Props = {
  t: Wording
  suggested: string
  active?: string
  choose: (address: string) => void
  busy?: boolean
}

type Result = 'checking' | number | null
function status(t: Wording, result?: Result) {
  if (result === undefined) return t.checkRelay
  if (result === 'checking') return t.checking
  if (result === null) return t.offlineRelay
  return t.onlineRelay + ' · ' + result + ' ms'
}

export function RelayOptions({ t, suggested, active, choose, busy }: Props) {
  const [custom, edit] = useState('')
  const [error, fail] = useState('')
  const [copied, copy] = useState(false)
  const [results, update] = useState<Record<string, Result>>({})
  const [connecting, connect] = useState<string>()
  const controller = useRef<AbortController>(undefined)
  useEffect(() => {
    const job = new AbortController()
    controller.current = job
    return () => job.abort()
  }, [])
  const choices = relayChoices(location, suggested, active, t)
  const command = 'node fledgent-relay.cjs ' + location.origin
  const disabled = busy || !!connecting
  const checking = Object.values(results).includes('checking')
  // Expire a round of results without polling third-party servers.
  useEffect(() => {
    if (checking || !Object.keys(results).length) return
    const expiry = setTimeout(() => update({}), 60000)
    return () => clearTimeout(expiry)
  }, [results, checking])
  async function probe(address: string, select = false) {
    const signal = controller.current?.signal
    if (!signal || signal.aborted || disabled || results[address] === 'checking') return
    fail('')
    if (select) connect(address)
    update((old) => ({ ...old, [address]: 'checking' }))
    const ms = await checkRelay(address, signal)
    if (signal.aborted) return
    update((old) => ({ ...old, [address]: ms }))
    if (select) {
      connect(undefined)
      if (ms === null) fail(t.unreachable)
      else choose(address)
    }
  }
  function tryCustom(select: boolean) {
    try {
      const address = relay(custom).relay
      edit(address)
      void probe(address, select)
    } catch {
      fail(t.invalidRelay)
    }
  }
  return (
    <div className="webOptions">
      <div className="webRelayHead">
        <strong>{t.freeRelays}</strong>
        <button
          type="button"
          className="btn small"
          disabled={disabled || checking}
          onClick={() => choices.forEach(({ address }) => void probe(address))}
        >
          <RefreshCw size={14} /> {t.checkAll}
        </button>
      </div>
      <p className="webRelayHint">{t.relayHint}</p>
      <ul className="webRelays">
        {choices.map(({ name, address }) => {
          const result = results[address]
          const label = status(t, result)
          const waiting = disabled || result === 'checking'
          const url = new URL(address)
          return (
            <li key={address} data-active={active === address}>
              <button
                type="button"
                className="webChoice"
                disabled={waiting}
                aria-label={t.useRelay + ' ' + name}
                onClick={() => void probe(address, true)}
              >
                <span>
                  <strong>{name}</strong>
                  {active === address && <em>{t.currentRelay}</em>}
                  <small>{url.host + (url.pathname === '/' ? '' : url.pathname)}</small>
                </span>
                <ChevronRight size={16} aria-hidden />
              </button>
              <button
                type="button"
                className="webCheck"
                disabled={waiting}
                data-state={result === null ? 'down' : typeof result === 'number' ? 'up' : undefined}
                aria-label={t.checkRelay + ' ' + name}
                title={t.checkRelay + ' ' + name}
                onClick={() => void probe(address)}
              >
                <span role="status">{label}</span>
                {result !== undefined && result !== 'checking' && <RefreshCw size={13} aria-hidden />}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="webRelayHint">{t.relayPrivacy}</p>
      <details>
        <summary>{t.ownRelay}</summary>
        <p>
          {t.localSteps}{' '}
          <a className="link" href="./fledgent-relay.cjs" download="fledgent-relay.cjs">
            {t.downloadRelay}
          </a>
        </p>
        <div className="webCommand">
          <code>{command}</code>
          <button
            type="button"
            className="btn small"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(command)
                copy(true)
              } catch {
                fail(t.copyError)
              }
            }}
          >
            {copied ? t.copied : t.copy}
          </button>
        </div>
        <p>{t.localWarning}</p>
        <label>
          {t.relay}
          <input
            type="url"
            value={custom}
            autoComplete="off"
            placeholder="ws://127.0.0.1:8080/wisp/"
            disabled={disabled || results[custom] === 'checking'}
            onChange={(e) => {
              fail('')
              edit(e.target.value)
            }}
          />
        </label>
        <div className="flex">
          <button
            type="button"
            className="btn"
            disabled={disabled || !custom.trim() || results[custom] === 'checking'}
            onClick={() => tryCustom(false)}
          >
            {status(t, results[custom])}
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={disabled || !custom.trim() || results[custom] === 'checking'}
            onClick={() => tryCustom(true)}
          >
            {t.enableRelay}
          </button>
        </div>
      </details>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
