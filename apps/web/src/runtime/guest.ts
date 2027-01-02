import { checkSupport, createKernel, dataDiskInfo, type WorkerKernel } from 'unkernel/web'
import { canUseOpfs, diskName, ownDisk, rememberDisk, selectDisk } from '../disk/select'
import { transport } from './http'

declare const WEB_WISP: string
type Stage = 'boot' | 'engines' | 'python' | 'opencode' | 'starting'
type Report = (stage: Stage, percent?: number) => void
const base = '/home/user/.local/share/fledgent-runtime'
const envPath = '/usr/local/bin:/usr/bin:/bin'

async function shell(vm: WorkerKernel, script: string, ...args: string[]) {
  const result = await vm.exec('/bin/sh', ['-ec', script, 'sh', ...args])
  if (result.exitCode !== 0) throw Error(result.stderr || 'backend')
  return result.stdout.trim()
}

// The guest sees an installation only after the entire archive has been extracted.
async function install(
  vm: WorkerKernel,
  name: 'engines' | 'python' | 'opencode',
  hash: string,
  report: Report,
) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('backend')
  const dest = base + '/' + name + '-' + hash.slice(0, 16)
  if (await shell(vm, 'if test -f "$1/.ready"; then echo ready; fi', dest)) return dest
  report(name, 0)
  const response = await fetch('./' + name + '.tgz')
  if (!response.ok || !response.body) throw Error('download')
  const size = Number(response.headers.get('content-length'))
  const cmd = [
    'tmp=$(mktemp -d "$1/install-XXXXXX")',
    'trap \'rm -rf "$tmp"\' EXIT',
    'tar -xzf - -C "$tmp"',
    name === 'engines'
      ? 'chmod +x "$tmp"/fledgent-*'
      : name === 'python'
        ? 'chmod +x "$tmp/bin/python3"'
        : 'chmod +x "$tmp/package/bin/opencode"',
    'touch "$tmp/.ready"',
    'mv -T "$tmp" "$2"',
  ].join('\n')
  const child = await vm.spawn('/bin/sh', ['-ec', cmd, 'sh', base, dest], { pty: false })
  const stderr = new Response(child.stderr).text()
  const done = child.ended
  let total = 0,
    last = 0
  const progress = new TransformStream<Uint8Array, Uint8Array>({
    transform(bytes, controller) {
      controller.enqueue(bytes)
      total += bytes.byteLength
      const percent = Math.floor((total * 100) / size)
      if (size && percent > last) report(name, (last = percent))
    },
  })
  const [, , status, error] = await Promise.all([
    response.body.pipeThrough(progress).pipeTo(child.stdin),
    child.stdout.cancel(),
    done,
    stderr,
  ])
  if (status.type !== 'exit' || status.code !== 0) throw Error(error || 'download')
  return dest
}

async function start(
  vm: WorkerKernel,
  report: Report,
  allowClient: boolean,
  failed: (e: unknown) => void,
) {
  const manifest = await (await fetch('./guest.json', { cache: 'no-store' })).json()
  await shell(vm, 'mkdir -p "$1" /home/user/projects', base)
  const bin = await install(vm, 'engines', manifest.engines, report)
  const python = await install(vm, 'python', manifest.python, report)
  let client = ''
  if (allowClient && WEB_WISP) {
    try {
      client = await install(vm, 'opencode', manifest.opencode, report)
    } catch {
      failed(Error('client'))
    }
  }
  report('starting')
  if (!(await vm.sync())) throw Error('storage')
  const env = {
    PATH: [client && client + '/package/bin', python + '/bin', bin, envPath].filter(Boolean).join(':'),
    FLEDGENT_PYTHON: python + '/bin/python3',
    OPENCODE_DISABLE_AUTOUPDATE: 'true',
  }
  const server = await vm.spawn(bin + '/fledgent-app', ['ui', '--no-browser'], { pty: false, env })
  void server.stdin.close().catch(failed)
  void server.stderr.cancel().catch(failed)
  void server.ended.then(() => failed(Error('backend')), failed)
  const reader = server.stdout.getReader()
  const decoder = new TextDecoder()
  let line = ''
  while (!line.includes('\n')) {
    const { value, done } = await reader.read()
    if (done || line.length > 256) throw Error('backend')
    line += decoder.decode(value, { stream: true })
  }
  void reader.cancel().catch(failed)
  const request = transport(vm, line.split('\n')[0])
  await request('/lock', '{}').then((r) => {
    if (!r.ok) throw Error('backend')
  })
  return { vm, bin, request, online: !!client }
}

export function boot(report: Report, allowClient: boolean, failed: (e: unknown) => void) {
  return ownDisk(async () => {
    report('boot')
    if (!(await checkSupport()).ok) throw Error('unsupported')
    const backend = await selectDisk(
      localStorage,
      canUseOpfs,
      async (driver) => (await dataDiskInfo({ name: diskName, backend: driver })).complete,
    )
    const vm = await createKernel({
      worker: true,
      memoryMiB: 2048,
      onDiskError: () => failed(Error('storage')),
      kernel: new URL('./unkernel.wasm', location.href).href,
      distro: new URL('./debian.erofs', location.href).href,
      disks: [{ kind: 'data', template: 'bundled', name: diskName, backend, size: 4 * 1024 ** 3 }],
      ...(WEB_WISP && allowClient
        ? { net: { kind: 'net' as const, backend: { kind: 'wisp' as const, servers: WEB_WISP } } }
        : {}),
    })
    try {
      await vm.exec('/bin/true')
      if (!vm.disks.some((d) => d.persistent && d.backend === backend && !d.detached))
        throw Error('diskMissing')
      rememberDisk(localStorage, backend)
      return await start(vm, report, allowClient, failed)
    } catch (e) {
      vm.stop()
      throw e
    }
  })
}
