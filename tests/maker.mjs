// The maker of a client and its installer, for the tests on a computer without any client.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const win = process.platform === 'win32'
/** Stands in for the client. Enter in its terminal signs somebody in, and any other key gives up. */
const client = `
const fs = require('fs'), path = require('path'), args = process.argv.slice(2).join(' ')
const file = path.join(process.env.FLEDGENT_HOME, 'signed')
if (args === 'auth list --format json') console.log(fs.existsSync(file) ? '[{"id":"somebody@example.com"}]' : '[]')
else if (args === 'auth login') {
  process.stdin.setRawMode(true)
  process.stdin.once('data', (key) => {
    if (String(key) === '\\r') fs.writeFileSync(file, '')
    console.log(fs.existsSync(file) ? 'Signed in' : 'Given up')
    process.exit()
  })
  // Only now a key arrives as it is. Before, the terminal makes a new line of Enter.
  console.log('Press Enter')
} else process.exit(3)
`
/** Stands in for the installer. Its command gets it with curl, and \`broken\` is a computer without a network. */
export function maker(w) {
  // Without the Bash of the app, Git Bash runs the command, and that one finds the real curl first.
  if (win && !fs.existsSync('dist/bash/usr/bin/bash.exe'))
    throw new Error('dist/bash is missing, so this would run a real installer. Run npm run build first')
  // Whatever happens, nothing of a test gets to a real maker.
  for (const name of ['http_proxy', 'https_proxy', 'HTTPS_PROXY', 'ALL_PROXY'])
    w.env[name] = 'http://127.0.0.1:9'
  // The home of this test is empty, so the app may look there.
  delete w.env.FLEDGENT_ONLY_PATH
  const at = '"$HOME/.opencode/bin'
  const put = (file, text) =>
    `mkdir -p "$(dirname ${at}/${file}")"\ncat > ${at}/${file}" <<'END'\n${text}\nEND\n`
  const pkg = JSON.stringify({ name: 'opencode-ai', bin: { opencode: 'x.js' } })
  const script = win
    ? put('opencode.cmd', '@exit 1') +
      put('node_modules/opencode-ai/package.json', pkg) +
      put('node_modules/opencode-ai/x.js', client)
    : put('opencode', '#!/usr/bin/env node\n' + client) + `chmod +x ${at}/opencode"\n`
  w.put('script.sh', script + 'echo "It is installed"\n')
  const broken = w.dir('broken')
  const own = w.base.replaceAll('\\', '/')
  w.put(
    'bin/curl',
    `#!/bin/sh\n[ "$*" = "-fsSL https://opencode.ai/v2/install" ] || exit 9\n[ -d '${own}/broken' ] && { echo 'No network' >&2; exit 6; }\ncat '${own}/script.sh'\n`,
    0o755,
  )
  /** The user runs the installer in a terminal of their own. */
  w.install = () =>
    execFileSync(
      win ? path.resolve('dist/bash/usr/bin/bash.exe') : 'bash',
      [path.join(w.base, 'script.sh')],
      {
        env: {
          ...w.env,
          HOME: own,
          PATH: (win ? path.resolve('dist/bash/usr/bin') + ';' : '') + w.env.PATH,
        },
        windowsHide: true,
      },
    )
  return () => fs.rmdirSync(broken)
}
