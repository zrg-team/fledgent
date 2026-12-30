// The window that opens from the .dmg on a Mac. Tauri only puts the app into it, so this adds the
// picture that says what to do, and a button that opens the right page of the settings.
//   node scripts/mac-window.mjs            after a build, and only on a Mac
//   node scripts/mac-window.mjs draw       makes the pictures, on a computer with Chrome
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const from = path.resolve('apps/desktop/mac'),
  built = 'apps/desktop/src-tauri/target/release/bundle/dmg'
/** As large as `window.html`, and the title of the window comes on top. */
const size = { width: 720, height: 568, title: 32 }
/** Where the middle of each icon is, see `window.html`. */
const places = {
  'Fledgent.app': [200, 158],
  Applications: [520, 158],
  'Open Settings.webloc': [361, 378],
}
/** Security, where macOS shows Open Anyway. The link also works in a file that was just downloaded. */
const settings = 'x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Security'

const link = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>URL</key><string>${settings}</string></dict></plist>
`
/** The Finder keeps this in the .DS_Store of the volume. */
export const layout = (disk, at = [200, 90]) => `tell application "Finder"
  tell disk "${disk}"
    open
    tell container window
      set current view to icon view
      set toolbar visible to false
      set statusbar visible to false
      set the bounds to {${[...at, at[0] + size.width, at[1] + size.height + size.title].join(', ')}}
    end tell
    set how to the icon view options of container window
    set arrangement of how to not arranged
    set icon size of how to 96
    set text size of how to 13
    set background picture of how to file ".background:window.png"
${Object.entries(places)
  .map(([name, at]) => `    set position of item "${name}" to {${at.join(', ')}}`)
  .join('\n')}
    set extension hidden of item "Fledgent.app" to true
    set extension hidden of item "Open Settings.webloc" to true
    close
    open
    delay 2
    close
  end tell
  delay 2
end tell`

const run = (file, ...args) =>
  execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })

/** The Finder and the search of the system often still look at it. */
function detach(volume) {
  for (let i = 0; i < 10; i++) {
    if (!spawnSync('hdiutil', ['detach', volume]).status) return
    execFileSync('sleep', ['2'])
  }
  run('hdiutil', 'detach', volume, '-force')
}
export function dress(file) {
  const work = mkdtempSync(path.join(tmpdir(), 'fledgent-window-')),
    open = path.join(work, 'open.dmg'),
    done = path.join(work, 'done.dmg')
  try {
    run('hdiutil', 'convert', file, '-format', 'UDRW', '-o', open)
    // The file system has no room for more until it gets some.
    const now = +run('hdiutil', 'resize', '-limits', open).trim().split(/\s+/)[1]
    run('hdiutil', 'resize', '-sectors', String(now + 16 * 2048), open)
    const told = run('hdiutil', 'attach', open, '-readwrite', '-noverify', '-noautoopen')
    const volume = told.match(/\/Volumes\/.*$/m)[0].trim()
    try {
      const button = path.join(volume, 'Open Settings.webloc')
      run('mkdir', '-p', path.join(volume, '.background'))
      run('cp', path.join(from, 'window.png'), path.join(volume, '.background/window.png'))
      writeFileSync(button, link)
      const icon = `ObjC.import('AppKit')
        $.NSWorkspace.sharedWorkspace.setIconForFileOptions($.NSImage.alloc.initWithContentsOfFile(${JSON.stringify(path.join(from, 'settings.png'))}), ${JSON.stringify(button)}, 0)`
      if (run('osascript', '-l', 'JavaScript', '-e', icon).trim() !== 'true')
        throw Error('no icon for the button')
      run('osascript', '-e', layout(path.basename(volume)))
      run('sync')
      if (!existsSync(path.join(volume, '.DS_Store'))) throw Error('the Finder has not kept the window')
    } finally {
      detach(volume)
    }
    run('hdiutil', 'convert', open, '-format', 'UDZO', '-imagekey', 'zlib-level=9', '-o', done)
    run('hdiutil', 'verify', '-quiet', done)
    run('mv', done, file)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

/** Tells the size of a picture for screens with twice as many dots. */
export function dense(png) {
  const table = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
    return n >>> 0
  })
  const part = Buffer.alloc(21)
  part.writeUInt32BE(9)
  part.write('pHYs', 4)
  // Dots in a meter: 144 in an inch.
  part.writeUInt32BE(5669, 8)
  part.writeUInt32BE(5669, 12)
  part[16] = 1
  let sum = ~0
  for (const x of part.subarray(4, 17)) sum = table[(sum ^ x) & 255] ^ (sum >>> 8)
  part.writeUInt32BE(~sum >>> 0, 17)
  // After the signature and the head, which always have the same length.
  return Buffer.concat([png.subarray(0, 33), part, png.subarray(33)])
}
function draw() {
  const chrome = [
    process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
  ].find((file) => file && existsSync(file))
  if (!chrome) throw Error('Set CHROME to the program of Chrome')
  const work = mkdtempSync(path.join(tmpdir(), 'fledgent-draw-'))
  const shoot = (name, to, width, height, scale) => {
    const args = [
      '--headless=new',
      '--hide-scrollbars',
      '--allow-file-access-from-files',
      '--no-first-run',
    ]
    args.push(`--user-data-dir=${path.join(work, 'chrome')}`, `--window-size=${width},${height}`)
    args.push(`--force-device-scale-factor=${scale}`, '--default-background-color=00000000')
    const shot = path.join(work, to)
    execFileSync(
      chrome,
      [...args, `--screenshot=${shot}`, String(pathToFileURL(path.join(from, name)))],
      {
        stdio: 'ignore',
      },
    )
    return readFileSync(shot)
  }
  try {
    writeFileSync(
      path.join(from, 'window.png'),
      dense(shoot('window.html', 'window.png', size.width, size.height, 2)),
    )
    writeFileSync(path.join(from, 'settings.png'), shoot('settings.svg', 'settings.png', 512, 512, 1))
  } finally {
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}

if (process.argv[1] && import.meta.url === String(pathToFileURL(path.resolve(process.argv[1])))) {
  const [what] = process.argv.slice(2)
  if (what === 'draw') draw()
  else if (process.platform === 'darwin') {
    const files = what
      ? [what]
      : readdirSync(built)
          .filter((x) => x.endsWith('.dmg'))
          .map((x) => path.join(built, x))
    for (const file of files) {
      try {
        dress(file)
        console.log(`${path.basename(file)} says how to install it`)
      } catch (problem) {
        // Without the picture people can still install it, so a release does not fail because of this.
        console.log(`::warning::${path.basename(file)} has only the plain window: ${problem.message}`)
      }
    }
  }
}
