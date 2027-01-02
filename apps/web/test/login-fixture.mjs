import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Like tests/maker.mjs, stand in only for the provider CLI. The real guest,
// login command, terminal input, auth check and disk all run normally.
export async function testClient(page) {
  const root = mkdtempSync(resolve('trial/web/login-'))
  try {
    mkdirSync(root + '/package/bin', { recursive: true })
    writeFileSync(
      root + '/package/bin/opencode',
      `#!/bin/sh
store="$HOME/.local/share/opencode"
case "$*" in
  "--version"|"version") echo 2.6.7 ;;
  "auth list --format json --standalone")
    if test -f "$store/approved"; then echo '[{"id":"test"}]'; else echo '[]'; fi ;;
  "auth login opencode --method device --standalone")
    echo 'OpenCode test account'
    echo 'https://opencode.ai/console/device?user_code=TEST-1234'
    echo 'Press Enter to simulate approval or type cancel.'
    read -r answer || exit 1
    test -z "$answer" || exit 1
    mkdir -p "$store"
    touch "$store/approved"
    echo 'Connected to OpenCode' ;;
  *) exit 2 ;;
esac
`,
    )
    const body = execFileSync('tar', ['-czf', '-', '-C', root, 'package'])
    await page.route('**/opencode.tgz', (route) => route.fulfill({ body }))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

export async function relay(page) {
  await page.routeWebSocket(/.*/, (socket) => {
    socket.send(Buffer.from([3, 0, 0, 0, 0, 128, 0, 0, 0]))
  })
}

export async function loginTerminal(page) {
  const wizard = page.locator('.ob .obMain .obGet')
  await wizard.getByRole('heading', { name: 'Sign in with OpenCode' }).waitFor()
  const terminal = wizard.locator('.terminalBox[data-ready=true][data-client=opencode]')
  await terminal.waitFor()
  assert.equal(await page.locator('.webLogin,.webProgress,.obTwo,.appPanel').count(), 0)
  assert.equal(await wizard.getByRole('button', { name: 'Sign in later' }).count(), 0)
  await terminal.locator('textarea').focus()
  return terminal
}
