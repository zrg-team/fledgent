import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { waitInFrame } from './app/useOpening'
import { firstTexts, I18nProvider } from './i18n/I18nProvider'
import { calmDown } from './lib/calm'
import { fetchKept } from './lib/kept/kept'
import { mac } from './lib/keys'
import { orAnew } from './lib/part'
import { watchSight } from './lib/sight'
import { prepare } from './services/api'
import { colorClients } from './theme/clients'
import { showTheme } from './theme/store'
import './styles/index.css'

// Before the first picture, so that no other theme shows up for a moment.
showTheme()
colorClients()
const frame = waitInFrame()
// Scrollbars look different there, see base.css.
document.documentElement.toggleAttribute('data-mac', mac)
// The pictures of the apps move only for a moment or under the pointer. The signs of a session are on
// every page and as small as a figure, so they share its pictures. On the map of what runs, the most
// things move at once, and the light on a line makes the browser draw the whole diagram.
watchSight()
// The pages of the main menu. Those of a project follow when somebody points at it.
fetchKept('')
calmDown({ free: '.cover', figures: '.avatar, .bit, .beat, .dot, .slWho', crowd: '.rnBoard, .rnLive' })
async function start() {
  await Promise.all([firstTexts(), prepare(), frame])
  sessionStorage.removeItem('fledgent-anew')
  createRoot(document.getElementById('root')!).render(
    <I18nProvider>
      <App />
    </I18nProvider>,
  )
}
start().catch(orAnew)
