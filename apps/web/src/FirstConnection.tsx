import { createRoot } from 'react-dom/client'
import { RelayOptions } from './RelayOptions'
import type { Wording } from './text'

export function firstConnection(t: Wording, suggested: string) {
  const dialog = document.createElement('dialog')
  dialog.className = 'webFirst'
  dialog.tabIndex = -1
  dialog.setAttribute('aria-labelledby', 'connectTitle')
  document.body.append(dialog)
  const root = createRoot(dialog)
  return new Promise<string | undefined>((resolve) => {
    function finish(address?: string) {
      dialog.close()
      root.unmount()
      dialog.remove()
      resolve(address)
    }
    dialog.oncancel = () => finish()
    root.render(
      <>
        <h1 id="connectTitle">{t.welcome}</h1>
        <p>{t.firstHint}</p>
        <RelayOptions t={t} suggested={suggested} choose={finish} />
        <button className="btn ghost" onClick={() => finish()}>
          {t.skip}
        </button>
      </>,
    )
    dialog.showModal()
  })
}
