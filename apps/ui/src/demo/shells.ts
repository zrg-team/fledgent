import type { OpenShell, Shell, TerminalPart, TerminalSize } from '@fledgent/contracts'
import { sampleFiles } from './preview'

/** The shells of the sample. None runs, but they answer a few commands. */
export const sampleKinds: Shell[] = [
  { id: 'pwsh', name: 'PowerShell' },
  { id: 'powershell', name: 'Windows PowerShell' },
  { id: 'cmd', name: 'Command Prompt' },
  { id: 'git-bash', name: 'Git Bash' },
  { id: 'wsl-Ubuntu', name: 'Ubuntu' },
]
type Open = OpenShell & { agent: string; text: string; size: TerminalSize; line: string }

const at = '~/Projects/web-dashboard'
const signs: Record<string, string> = {
  cmd: 'C:\\Projects\\web-dashboard>',
  'git-bash': `\x1b[32mdev@home\x1b[0m \x1b[33m${at}\x1b[0m\r\n$ `,
  'wsl-Ubuntu': `\x1b[1;32mdev@home\x1b[0m:\x1b[1;34m${at}\x1b[0m$ `,
}
const signOf = (shell: string) => signs[shell] ?? 'PS C:\\Projects\\web-dashboard> '
const list: Open[] = []
const find = (id: string) => list.find((x) => x.id === id)
let last = 0

async function answer(x: Open, line: string) {
  const [name = '', ...rest] = line.trim().split(/\s+/)
  if (!name) return ''
  if (name === 'exit') return void list.splice(list.indexOf(x), 1)
  if (name === 'clear' || name === 'cls') return '\x1b[2J\x1b[3J\x1b[H'
  if (name === 'echo') return rest.join(' ') + '\r\n'
  if (name === 'pwd') return at + '\r\n'
  if (name === 'ls' || name === 'dir')
    return (await sampleFiles.list(x.agent, '')).names.join('\r\n') + '\r\n'
  return '\x1b[90m{{demo.shellSample}}\x1b[0m\r\n'
}
/** One letter or key after the other, as a terminal sends them. */
async function press(x: Open, text: string) {
  for (const key of text.replace(/\x1b(?:\[[\d;?]*[~A-Za-z]|.)/g, '')) {
    if (key === '\x7f') {
      if (x.line) x.text += '\b \b'
      x.line = x.line.slice(0, -1)
    } else if (key === '\x03') {
      x.text += '^C\r\n' + signOf(x.shell)
      x.line = ''
    } else if (key === '\r') {
      x.text += '\r\n'
      const said = await answer(x, x.line)
      x.line = ''
      if (said !== undefined) x.text += said + signOf(x.shell)
    } else if (key >= ' ') {
      x.text += key
      x.line += key
    }
  }
}

export const sampleShells = {
  has: (id: string) => id.startsWith('shell-'),
  async list(agent: string): Promise<OpenShell[]> {
    const mine = list.filter((x) => x.agent === agent)
    return mine.map(({ id, shell, name, since }) => ({ id, shell, name, since }))
  },
  async start({ agent, shell, size }: { agent: string; shell: string; size?: TerminalSize }) {
    const first = sampleKinds.find((x) => x.id === shell)!.name
    const used = list.filter((x) => x.agent === agent).map((x) => x.name)
    let name = first
    for (let n = 2; used.includes(name); n++) name = first + ' ' + n
    const id = 'shell-' + ++last
    list.push({
      ...{ id, agent, shell, name, since: Date.now(), line: '' },
      ...{ text: signOf(shell), size: size ?? { cols: 80, rows: 12 } },
    })
    return id
  },
  async read(id: string, from: number): Promise<TerminalPart> {
    let to = from
    for (;;) {
      const x = find(id)
      if (!x) return { text: '', from, to, size: { cols: 80, rows: 12 }, more: false, ended: true }
      to = x.text.length
      if (to > from)
        return { text: x.text.slice(from), from, to, size: x.size, more: false, ended: false }
      await new Promise((resolve) => setTimeout(resolve, 60))
    }
  },
  write: async (id: string, text: string) => {
    const x = find(id)
    if (x) await press(x, text)
    return null
  },
  resize: async (id: string, size: TerminalSize) => {
    Object.assign(find(id) ?? {}, { size })
    return null
  },
  async close(id: string) {
    const place = list.findIndex((x) => x.id === id)
    if (place >= 0) list.splice(place, 1)
    return null
  },
  drop(agent: string) {
    for (const x of list.filter((x) => x.agent === agent)) list.splice(list.indexOf(x), 1)
  },
}
