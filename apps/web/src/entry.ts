import { savedProvider, saveProvider } from './runtime/provider'
import { indexedDBOnly, diskName } from './disk/select'
import { session } from './runtime/session'
import { matchLocale } from '@fledgent/i18n'
import { paintTheme, readTheme } from '../../ui/src/theme/appearance'
import { savedLocale } from '../../ui/src/i18n/storage'
import { provideHost, type ProjectHost } from '../../ui/src/services/host'
import { preview, canPreview } from './projects/preview'
import { transfers } from './projects/transfer'
import { boot } from './runtime/guest'
import { text, type Wording } from './text'
import './web.css'

// The shared UI service starts only once the guest can handle requests.
paintTheme(readTheme())
const locale = savedLocale() ?? matchLocale(navigator.languages)
document.documentElement.lang = locale
const t = text(locale)
const panel = document.getElementById('webBoot')!
const label = panel.querySelector('p')!
const meter = panel.querySelector('progress')!
const amount = panel.querySelector('span')!
const hint = panel.querySelector('small')!
const [retry, offline] = panel.querySelectorAll('button')
const useIdb = panel.querySelector('a')!
useIdb.textContent = t.openIdb
declare const WEB_WISP: string
const disabled = 'fledgent-files-only'
retry.textContent = t.retry
retry.onclick = () => {
  sessionStorage.removeItem(disabled)
  location.reload()
}
offline.textContent = t.filesOnly
offline.onclick = () => {
  sessionStorage.setItem(disabled, 'yes')
  location.reload()
}
function report(key: keyof Wording, percent?: number) {
  if (panel.dataset.error) return
  if (panel.dataset.stage !== key) {
    label.textContent = t[key]
    hint.textContent =
      key === 'waitingDisk' ? t.waitingHint : key === 'boot' || key === 'starting' ? t.local : t.reuse
    panel.dataset.stage = key
  }
  amount.textContent = percent === undefined ? '' : percent + '%'
  offline.hidden = key !== 'opencode'
  if (percent === undefined) meter.removeAttribute('value')
  else meter.value = percent
}
let closing = false
function error(e: unknown) {
  if (closing) return
  const key = e instanceof Error ? e.message : 'backend'
  const reason =
    key === 'diskLocked' ||
    key === 'diskMissing' ||
    key === 'unsupported' ||
    key === 'storage' ||
    key === 'stopped' ||
    key === 'client'
      ? key
      : 'backend'
  if (panel.hidden) panel.dataset.notice = ''
  panel.hidden = false
  label.setAttribute('role', 'alert')
  const offerIdb =
    (reason === 'diskLocked' || reason === 'diskMissing') &&
    !indexedDBOnly(location.search) &&
    localStorage.getItem(diskName + '.driver') !== 'idb'
  useIdb.hidden = hint.hidden = !offerIdb
  if (offerIdb) hint.textContent = t.idbHint
  amount.hidden = true
  label.textContent = t[reason]
  panel.dataset.error = reason
  meter.hidden = true
  retry.hidden = false
  offline.hidden = reason !== 'client' && reason !== 'backend'
}

async function start() {
  report('boot')
  if (location.search === '?sample') {
    await import('../../ui/src/main')
    panel.hidden = true
    return
  }
  if (!navigator.locks || !window.isSecureContext) throw Error('unsupported')
  const allowClient = !sessionStorage.getItem(disabled)
  sessionStorage.removeItem(disabled)
  if (allowClient && savedProvider() === undefined) {
    const { firstConnection } = await import('./FirstConnection')
    panel.hidden = true
    const relay = await firstConnection(t, WEB_WISP).finally(() => {
      panel.hidden = false
    })
    saveProvider(relay ? { relay } : 'off')
  }
  const guest = await boot(report, allowClient, error)
  const { sync, request, lock } = session(guest, t, error)
  // Settings has already flushed the disk. Wait for the worker to close its
  // exclusive handles before a new document starts another kernel.
  async function reload() {
    if (closing) return
    closing = true
    report('boot')
    panel.hidden = false
    await guest.vm.stop()
    location.reload()
  }
  window.addEventListener('pagehide', () => {
    if (closing) return
    closing = true
    void lock()
      .catch(() => {})
      .finally(() => guest.vm.stop())
  })
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && closing) location.reload()
  })
  document.addEventListener('visibilitychange', () => {
    if (!closing && document.hidden) void sync().catch(() => {})
  })
  void guest.vm.exited.then(() => error(Error('stopped')))
  const [{ actions }, { webSettings, clientSetup }] = await Promise.all([
    import('./projects/Actions'),
    import('./Settings'),
  ])
  const resumeSetup = resumeClientSetup()
  provideHost({
    resumeSetup,
    clientSetup: clientSetup(guest, sync, reload),
    request,
    runUnavailable: guest.online ? undefined : (locale) => text(locale).offline,
    canPreview,
    preview: preview(t.preview),
    projectFolder: '/home/user/projects',
    setupClient: 'opencode',
    Settings: webSettings(guest, sync, reload),
    ...actions(transfers({ ...guest, sync })),
  })
  await import('../../ui/src/main')
  if (!panel.dataset.error) panel.hidden = true
}
void start().catch(error)

// Consume the destination once. A reload never submits a request or creates a project.
function resumeClientSetup(): ProjectHost['resumeSetup'] {
  const saved = sessionStorage.getItem('resumeProjectSetup')
  sessionStorage.removeItem('resumeProjectSetup')
  if (!saved) return
  if (saved === 'yes') return 'project'
  try {
    const target = JSON.parse(saved)
    if (target?.settings === true) return { settings: true }
    if (typeof target?.agent === 'string') return { agent: target.agent }
    if (typeof target?.app === 'string')
      return {
        app: target.app,
        example: typeof target.example === 'string' ? target.example : undefined,
      }
  } catch {
    // Ignore incomplete navigation state.
  }
  return undefined
}
