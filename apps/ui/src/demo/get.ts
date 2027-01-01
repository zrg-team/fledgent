import { clientFacts, clients, type Client } from '@fledgent/contracts'
import { getFacts } from '@fledgent/contracts/get'

// Tests also read the sample without a browser.
const hash = globalThis.location?.hash ?? ''

/**
 * With `#nobody` in its address the sample is a computer without any client, so that one can see how the
 * first one is installed. Nothing is installed and nobody signs in anywhere. With `#only=` and the IDs of
 * some clients it has just these, which shows how the lists look on such a computer.
 */
const [, some = ''] = /^#only=([\w,]+)$/.exec(hash) ?? []
const without = hash === '#nobody' || !!some
const installed = new Set<Client>(clients.filter((c) => some.split(',').includes(c))),
  signedIn = new Set<Client>()
export const isInstalled = (client: Client) => !without || installed.has(client)
export const sampleSignedIn = async (client: Client) => signedIn.has(client)
/** Nobody can run it here, so after a while it is as if somebody had. */
export async function sampleSignInLine(client: Client, service: string) {
  const get = getFacts[client],
    login = get?.services.find((x) => x.id === service)?.login ?? []
  setTimeout(() => signedIn.add(client), 9000)
  return [get?.folder.unix.replace('{home}', '~') + '/' + client, ...login].join(' ')
}

const grey = (text: string) => `\x1b[90m${text}\x1b[0m\r\n`
const good = (text: string) => `\x1b[32m✓\x1b[0m ${text}\r\n`
/** What the terminal says, and after how many milliseconds. */
export function sampleGet(
  client: Client,
  service?: string,
): { lines: [number, string][]; end: () => void } {
  const { name } = clientFacts[client]
  if (service)
    return {
      lines: [
        [300, 'Opening your browser to sign in…\r\n'],
        [500, grey('{{demo.termSample}}')],
        [2600, good('Signed in')],
      ],
      end: () => signedIn.add(client),
    }
  return {
    lines: [
      [200, `\x1b[36m$\x1b[0m ${getFacts[client]?.install.unix}\r\n`],
      [500, grey('{{demo.termSample}}')],
      [900, `Downloading ${name}…\r\n`],
      [1500, good(`${name} is installed`)],
    ],
    end: () => installed.add(client),
  }
}
