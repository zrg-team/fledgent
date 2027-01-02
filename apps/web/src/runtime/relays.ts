import { relay } from './provider'

// Public listings are opt-in. Never pick a different operator on failure.
const community = [
  { name: 'Anura', address: 'wss://anura.pro/' },
  { name: 'Q13x · SE Asia', address: 'wss://se-asia.wisp.q13x.com/' },
  { name: 'Q13x · US East', address: 'wss://us-east.wisp.q13x.com/' },
  { name: 'Space', address: 'wss://gointospace.app/wisp/' },
]

export function relayChoices(
  site: Pick<Location, 'hostname' | 'host' | 'protocol'>,
  suggested: string,
  active: string | undefined,
  labels: { builtIn: string; siteRelay: string; freeDemo: string; customRelay: string },
) {
  const local = ['localhost', '127.0.0.1'].includes(site.hostname)
  const choices = [...community]
  // Mercury Workshop asks public deployments to avoid its demo service.
  if (local) choices.push({ name: labels.freeDemo, address: 'wss://wisp.mercurywork.shop/' })
  const fallback = local && site.protocol === 'http:' ? 'ws://' + site.host + '/wisp/' : ''
  if (suggested || fallback) {
    const address = relay(suggested || fallback).relay
    if (!choices.some((choice) => choice.address === address)) {
      const option = { name: address.startsWith('ws:') ? labels.builtIn : labels.siteRelay, address }
      if (address.startsWith('ws:')) choices.push(option)
      else choices.unshift(option)
    }
  }
  if (active && !choices.some((choice) => choice.address === active))
    choices.unshift({ name: labels.customRelay, address: active })
  return choices
}

// Contact only the selected relay. No streams, credentials or project data.
export function checkRelay(address: string, signal: AbortSignal): Promise<number | null> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(null)
    const start = performance.now()
    let socket: WebSocket
    try {
      socket = new WebSocket(relay(address).relay)
    } catch {
      return resolve(null)
    }
    socket.binaryType = 'arraybuffer'
    const cancel = () => finish(false)
    const timer = setTimeout(cancel, 10000)
    function finish(ok: boolean) {
      signal.removeEventListener('abort', cancel)
      clearTimeout(timer)
      socket.onclose = socket.onerror = socket.onmessage = null
      socket.close()
      resolve(ok ? Math.max(1, Math.round(performance.now() - start)) : null)
    }
    signal.addEventListener('abort', cancel, { once: true })
    socket.onclose = socket.onerror = cancel
    socket.onmessage = ({ data }) => {
      // The guest uses Wisp v1. Expect CONTINUE on stream zero.
      const bytes = new Uint8Array(data)
      finish(bytes.length === 9 && bytes[0] === 3 && bytes.slice(1, 5).every((n) => !n))
    }
  })
}
