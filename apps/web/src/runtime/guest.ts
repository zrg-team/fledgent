import { prepare, published, readManifest, type Manifest, type Report } from './packages'
import { connect, savedProvider, type Connection } from './provider'
import { checkSupport, createKernel, dataDiskInfo, type WorkerKernel } from 'unkernel/web'
import {
  canUseOpfs,
  checkMount,
  diskName,
  ownDisk,
  rememberDisk,
  indexedDBOnly,
  openWorkspace,
  type Driver,
} from '../disk/select'
import { transport } from './http'

declare const WEB_WISP: string
async function start(
  vm: WorkerKernel,
  report: Report,
  manifest: Manifest,
  mode: Connection | undefined,
  failed: (e: unknown) => void,
) {
  const { bin, python, browser, cleanup, env: tools, opencode } = await prepare(vm, report, manifest)
  let client = ''
  let config = {}
  if (mode) {
    try {
      client = await opencode('relay' in mode)
      if ('base' in mode)
        config = await connect(vm, python + '/bin/python3', bin + '/fetch.py', mode, failed)
    } catch {
      throw Error('client')
    }
  }
  report('starting')
  if (!(await vm.sync())) throw Error('storage')
  const env = {
    ...tools,
    PATH: [client, python + '/bin', browser + '/bin', bin, '/usr/local/bin:/usr/bin:/bin']
      .filter(Boolean)
      .join(':'),
    FLEDGENT_PYTHON: python + '/bin/python3',
    ...config,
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
  return { vm, bin, env, request, cleanup, online: !!client }
}

export function boot(report: Report, allowClient: boolean, failed: (e: unknown) => void) {
  const waiting = () => report('waitingDisk')
  return ownDisk(async () => {
    report('boot')
    if (!(await checkSupport()).ok) throw Error('unsupported')
    const manifest = await readManifest()
    const saved = savedProvider()
    const mode =
      allowClient && saved !== 'off'
        ? (saved ?? (WEB_WISP ? { relay: WEB_WISP } : undefined))
        : undefined
    async function mount(backend: Driver) {
      const kernel = await createKernel({
        worker: true,
        memoryMiB: 2048,
        onDiskError: () => failed(Error('storage')),
        kernel: published('unkernel.wasm', manifest.kernel),
        // Linux reads parts of this image for as long as the tab is open. On GitHub Pages each deployment
        // gives every file a new ETag, also when nothing in it has changed.
        distro: {
          kind: 'http',
          url: published('debian.erofs', manifest.debian),
          ignoreValidator: true,
        },
        disks: [{ kind: 'data', template: 'bundled', name: diskName, backend, size: 4 * 1024 ** 3 }],
        ...(mode && 'relay' in mode
          ? { net: { kind: 'net' as const, backend: { kind: 'wisp' as const, servers: mode.relay } } }
          : {}),
      })
      try {
        await kernel.exec('/bin/true')
        checkMount(kernel.disks, backend)
        return kernel
      } catch (error) {
        await kernel.stop()
        throw error
      }
    }
    const { vm, backend, separate } = await openWorkspace(
      localStorage,
      indexedDBOnly(location.search),
      canUseOpfs,
      (backend) => dataDiskInfo({ name: diskName, backend }),
      mount,
      waiting,
      () => report('usingIdb'),
    )
    report('boot')
    try {
      rememberDisk(localStorage, backend, separate)
      return { ...(await start(vm, report, manifest, mode, failed)), backend, separate, mode, wisp: WEB_WISP }
    } catch (e) {
      await vm.stop()
      throw e
    }
  }, waiting)
}
