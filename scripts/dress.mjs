import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

export const BUNDLE = 'Fledgent.app'
/**
 * A Mac only shows notifications of a program that lies in a bundle, with the name and the picture of
 * that. So the icon in the menu bar gets a second copy in one, see `BUNDLE` in `engines/tray/src/main.rs`.
 */
export function dress(dir) {
  if (process.platform !== 'darwin') return
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
  const what = {
    CFBundleIdentifier: 'app.fledgent.desktop.tray',
    CFBundleName: 'Fledgent',
    CFBundleDisplayName: 'Fledgent',
    CFBundleExecutable: 'fledgent-tray',
    CFBundleIconFile: 'icon',
    CFBundlePackageType: 'APPL',
    CFBundleInfoDictionaryVersion: '6.0',
    CFBundleShortVersionString: version,
    CFBundleVersion: version,
    LSMinimumSystemVersion: '10.15',
  }
  const lines = Object.entries(what).map(([key, x]) => `  <key>${key}</key><string>${x}</string>\n`)
  const place = dir + BUNDLE,
    inside = place + '/Contents'
  rmSync(place, { recursive: true, force: true })
  for (const part of ['MacOS', 'Resources']) mkdirSync(`${inside}/${part}`, { recursive: true })
  cpSync(dir + 'fledgent-tray', inside + '/MacOS/fledgent-tray')
  cpSync('apps/desktop/src-tauri/icons/icon.icns', inside + '/Resources/icon.icns')
  // It has no place in the Dock.
  writeFileSync(
    inside + '/Info.plist',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
${lines.join('')}  <key>LSUIElement</key><true/>
</dict>
</plist>
`,
  )
  // Without a certificate it says at least that nothing has been changed since the build.
  execFileSync('codesign', ['--force', '--sign', '-', place], { stdio: 'inherit' })
}
