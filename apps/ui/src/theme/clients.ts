import { clientFacts, clients } from '@fledgent/contracts'

/** Gives everything with `data-client` the color of that client, as `--k`. */
export function colorClients() {
  const style = document.createElement('style')
  style.textContent = clients
    .map((c) => {
      const { dark, light } = clientFacts[c].color
      return `[data-client='${c}']{--k:var(--if-dark,${dark}) var(--if-light,${light})}`
    })
    .join('')
  document.head.append(style)
}
