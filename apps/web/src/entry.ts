import { session } from './runtime/session'
import { matchLocale } from '@fledgent/i18n'
import { savedLocale } from '../../ui/src/i18n/storage'
import { provideHost } from '../../ui/src/services/host'
import { transfers } from './projects/transfer'
import { boot } from './runtime/guest'
import { text, type Wording } from './text'
import './web.css'

const t = text(savedLocale() ?? matchLocale(navigator.languages))
const panel = document.getElementById('webBoot')!
const label = panel.querySelector('p')!
const meter = panel.querySelector('progress')!
const [retry, offline] = panel.querySelectorAll('button')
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
  label.textContent = t[key]
  offline.hidden = key !== 'opencode'
  if (percent === undefined) meter.removeAttribute('value')
  else meter.value = percent
}
function error(e: unknown) {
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
  label.textContent = t[reason]
  panel.hidden = false
  panel.setAttribute('role', 'alert')
  panel.dataset.error = reason
  meter.hidden = true
  retry.hidden = false
  offline.hidden = reason !== 'client' && reason !== 'backend'
}

async function start() {
  if (!navigator.locks || !window.isSecureContext) throw Error('unsupported')
  const allowClient = !sessionStorage.getItem(disabled)
  sessionStorage.removeItem(disabled)
  const guest = await boot(report, allowClient, error)
  const { sync, request, lock } = session(guest, t, error)
  const { actions } = await import('./projects/Actions')
  provideHost({
    request,
    runUnavailable: guest.online ? undefined : (locale) => text(locale).offline,
    canPreview: false,
    ...actions(transfers({ ...guest, sync }), guest.online),
  })
  window.addEventListener('pagehide', () => void lock().catch(() => {}))
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void sync().catch(() => {})
  })
  void guest.vm.exited.then(() => error(Error('stopped')))
  await import('../../ui/src/main')
  if (!panel.dataset.error) panel.hidden = true
}
void start().catch(error)
