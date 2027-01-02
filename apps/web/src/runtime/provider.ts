import type { VsockConnection, WorkerKernel } from 'unkernel/web'

const port = 42000
const key = 'fledgent-web-v1.opencode'
export type Provider = { base: string; model: string }

export function provider(base: string, model: string): Provider {
  const url = new URL(base.trim())
  if (
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) ||
    url.username ||
    url.password ||
    /[?#]/.test(url.href) ||
    !/^[a-zA-Z0-9][\w./:+-]{0,199}$/.test(model.trim())
  )
    throw Error('provider')
  return { base: url.href.replace(/\/+$/, ''), model: model.trim() }
}

export type Connection = Provider | { relay: string }

export function relay(address: string): { relay: string } {
  const url = new URL(address.trim())
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    (url.protocol !== 'wss:' && !(local && url.protocol === 'ws:')) ||
    url.username ||
    url.password ||
    /[?#]/.test(url.href)
  )
    throw Error('relay')
  return { relay: url.href }
}

export function savedProvider(): Connection | 'off' | undefined {
  const saved = localStorage.getItem(key)
  if (!saved) return
  if (saved === 'off') return 'off'
  try {
    const config = JSON.parse(saved)
    return 'relay' in config ? relay(config.relay) : provider(config.base, config.model)
  } catch {
    return 'off'
  }
}

export function saveProvider(config: Connection | 'off' | undefined) {
  if (!config) localStorage.removeItem(key)
  else localStorage.setItem(key, config === 'off' ? config : JSON.stringify(config))
}

// The guest supplies only a completion body. It cannot choose a destination,
// send browser credentials, add headers or follow an upstream redirect.
export async function forward(conn: VsockConnection, target: Provider) {
  const writer = conn.writable.getWriter()
  const abort = new AbortController()
  void conn.closed.then(() => abort.abort())
  const timer = setTimeout(() => {
    abort.abort()
    conn.reset()
  }, 180000)
  let started = false
  try {
    const reader = conn.readable.getReader()
    const decoder = new TextDecoder()
    let bytes = 0,
      data = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if ((bytes += value.byteLength) > 8 * 1024 ** 2) throw Error('limit')
      data += decoder.decode(value, { stream: true })
    }
    const body = JSON.parse(data + decoder.decode())
    if (body.model !== target.model || !Array.isArray(body.messages)) throw Error('body')
    const response = await fetch(target.base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: abort.signal,
    })
    const type =
      response.headers.get('content-type')?.split(';')[0] === 'text/event-stream'
        ? 'text/event-stream'
        : 'application/json'
    started = true
    await writer.write(
      'HTTP/1.0 ' +
        response.status +
        ' Provider\r\nConnection: close\r\nContent-Type: ' +
        type +
        '\r\n\r\n',
    )
    const stream = response.body?.getReader()
    if (stream)
      for (;;) {
        const { value, done } = await stream.read()
        if (done) break
        await writer.write(value)
      }
  } catch {
    abort.abort()
    if (!started)
      await writer
        .write(
          'HTTP/1.0 502 Bad Gateway\r\nConnection: close\r\nContent-Type: application/json\r\n\r\n{"error":{"message":"Browser Fetch failed. Check the endpoint, model and CORS."}}',
        )
        .catch(() => {})
  } finally {
    clearTimeout(timer)
    await writer.close().catch(() => {})
  }
}

export async function connect(
  vm: WorkerKernel,
  python: string,
  script: string,
  target: Provider,
  failed: (e: Error) => void,
) {
  const listener = vm.vsock!.listen(port, (conn) => void forward(conn, target))
  const adapter = await vm.spawn(python, ['-IB', script, String(port)], { pty: false })
  void adapter.stdin.close()
  void adapter.stderr.cancel()
  const reader = adapter.stdout.getReader()
  let line = ''
  while (!line.includes('\n')) {
    const { value, done } = await reader.read()
    if (done || line.length > 6) throw Error('client')
    line += new TextDecoder().decode(value)
  }
  void reader.cancel()
  if (!/^\d{1,5}\n$/.test(line)) throw Error('client')
  void adapter.ended.then(() => {
    listener.close()
    failed(Error('client'))
  }, failed)
  return {
    OPENCODE_DISABLE_MODELS_FETCH: '1',
    OPENCODE_CONFIG_CONTENT: JSON.stringify({
      model: 'browser/workspace',
      providers: {
        browser: {
          package: '@opencode/ai/providers/openai-compatible',
          settings: { baseURL: 'http://127.0.0.1:' + line.trim() + '/v1' },
          models: { workspace: { modelID: target.model } },
        },
      },
    }),
  }
}
