import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
fs.mkdirSync('seen', { recursive: true }); fs.mkdirSync('work', { recursive: true })
const ps = (text) => { const x = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', text], { encoding: 'utf8', timeout: 25000 }); return (x.stdout + x.stderr).trim() }
let n = 0
const shot = (name) => ps(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$all = [Windows.Forms.SystemInformation]::VirtualScreen
$map = New-Object Drawing.Bitmap $all.Width, $all.Height
[Drawing.Graphics]::FromImage($map).CopyFromScreen($all.Location, [Drawing.Point]::Empty, $all.Size)
$map.Save('${path.resolve('seen/' + ++n + '-' + name + '.png')}')`)
const state = () => console.log('state', ps(`Add-Type -Namespace W -Name S -MemberDefinition '[DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int s);'
$s = 0; [void][W.S]::SHQueryUserNotificationState([ref]$s); $s`))
state()
console.log(ps(`Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\CloudStore\\Store\\DefaultAccount\\Current' -ErrorAction SilentlyContinue | Where-Object Name -match 'quiet' | ForEach-Object Name
Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings' -ErrorAction SilentlyContinue | Format-List | Out-String
Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications' -ErrorAction SilentlyContinue | Format-List | Out-String
Get-ItemProperty 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\Explorer','HKCU:\\SOFTWARE\\Policies\\Microsoft\\Windows\\Explorer' -ErrorAction SilentlyContinue | Format-List | Out-String`))
console.log(ps(`New-Item 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications' -Force | Out-Null
Set-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications' ToastEnabled 1 -Type DWord
New-Item 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings' -Force | Out-Null
Set-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings' NOC_GLOBAL_SETTING_TOASTS_ENABLED 1 -Type DWord
Stop-Process -Name explorer -Force; Start-Sleep 5; (Get-Process explorer -ErrorAction SilentlyContinue).Id`))
const keys = `Add-Type -Namespace W -Name K -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, IntPtr e);'
[W.K]::keybd_event(0x5B,0,0,[IntPtr]::Zero); [W.K]::keybd_event(0x4E,0,0,[IntPtr]::Zero); [W.K]::keybd_event(0x4E,0,2,[IntPtr]::Zero); [W.K]::keybd_event(0x5B,0,2,[IntPtr]::Zero); Start-Sleep 3`
const escape = 'Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait("{ESC}")'
console.log(ps(keys))
shot('centre')
console.log(ps(`Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$root = [Windows.Automation.AutomationElement]::RootElement
$all = $root.FindAll([Windows.Automation.TreeScope]::Children, [Windows.Automation.Condition]::TrueCondition)
foreach ($w in $all) { "window: " + $w.Current.Name + " | " + $w.Current.ClassName
  if ($w.Current.ClassName -match 'ControlCenter|CoreWindow|XamlExplorerHost|Shell' -or $w.Current.Name -match 'otification') {
    foreach ($x in $w.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition)) {
      if ($x.Current.Name) { "   " + $x.Current.ControlType.ProgrammaticName + " | " + $x.Current.Name }
      if ($x.Current.Name -match 'disturb') {
        $p = $null
        if ($x.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern, [ref]$p)) { "   STATE " + $p.Current.ToggleState; if ($p.Current.ToggleState -eq 'On') { $p.Toggle(); "   TOGGLED" } }
        elseif ($x.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$p)) { $p.Invoke(); "   INVOKED" }
      }
    }
  }
}`).slice(0, 5000))
await sleep(500); shot('undisturbed'); ps(escape)
const file = path.resolve('work/tray.json')
const tray = spawn(path.resolve('target/release/fledgent-tray.exe'), [], { stdio: ['pipe', 'pipe', 'inherit'] })
tray.on('exit', (code, signal) => console.log('the icon ended', code, signal))
tray.stdin.write(JSON.stringify({ app: 'C:/Windows/System32/whoami.exe', file }) + '\n')
const place = JSON.parse(await new Promise((r) => tray.stdout.once('data', (x) => r(String(x)))))
const socket = net.connect(place.port, '127.0.0.1')
socket.on('data', (x) => console.log('HEARD', String(x).trim())).on('close', () => console.log('closed')).on('error', (e) => console.log(e.code))
const say = (x) => socket.write(JSON.stringify(x) + '\n')
const one = (mood) => ({ sessions: [{ id: 'a', name: 'Add a column', project: 'shop', mood }] })
const words = { open: 'Open Fledgent', quit: 'Quit', waiting: '{title} needs your answer', working: ['1 session is working', '{count} sessions are working'], news: { waiting: 'Needs your answer', done: 'Has finished', failed: 'Closed with an error' } }
say({ key: place.key, words, now: one('working'), seen: false, notify: true })
await sleep(1500)
state()
say({ now: one('waiting') })
await sleep(3800); shot('notification')
// A real click on it, in the corner above the clock.
console.log(ps(`Add-Type -AssemblyName System.Windows.Forms
Add-Type -Namespace W -Name M -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e);'
$b = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$x = $b.Right - 200; $y = $b.Bottom - 70
[void][W.M]::SetCursorPos($x, $y); Start-Sleep -Milliseconds 300
[W.M]::mouse_event(2,0,0,0,[IntPtr]::Zero); [W.M]::mouse_event(4,0,0,0,[IntPtr]::Zero); "clicked $x $y"`))
await sleep(2500); shot('clicked'); ps(keys); shot('list'); ps(escape)
console.log(ps(`$p = Get-Process -Id ${tray.pid}; '{0:n1} MB own, {1:n1} MB in RAM, {2:n2} s' -f ($p.PrivateMemorySize64/1MB), ($p.WorkingSet64/1MB), $p.CPU`))
say({ quit: true }); await sleep(1000)
process.exit()
