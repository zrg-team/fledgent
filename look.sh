# Which kind of link opens the settings, and what comes after it. Only for a throw-away Mac.
mkdir -p seen work
exec > >(tee seen/log.txt) 2>&1
n=0; shot() { n=$((n+1)); last="seen/$n-$1.png"; screencapture -x "$last"; echo "shot $n $1"; }
cat > work/click.swift <<'S'
// Looks for words in a picture of the screen and clicks on them.
import AppKit
import Vision
let a = CommandLine.arguments
let picture = NSImage(contentsOfFile: a[1])!.cgImage(forProposedRect: nil, context: nil, hints: nil)!
let look = VNRecognizeTextRequest(); look.recognitionLevel = .accurate
try VNImageRequestHandler(cgImage: picture).perform([look])
let screen = CGDisplayBounds(CGMainDisplayID())
let found = (look.results ?? []).filter { $0.topCandidates(1)[0].string.contains(a[2]) }
guard let x = a.count > 4 ? found.last : found.first else { print("not found:", a[2]); print((look.results ?? []).map { $0.topCandidates(1)[0].string }); exit(1) }
let b = x.boundingBox, p = CGPoint(x: b.midX * screen.width, y: (1 - b.midY) * screen.height)
func send(_ t: CGEventType, _ n: Int64) { let e = CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left); e?.setIntegerValueField(.mouseEventClickState, value: n); e?.post(tap: .cghidEventTap); usleep(60000) }
send(.mouseMoved, 0); send(.leftMouseDown, 1); send(.leftMouseUp, 1)
if a.count > 3 && a[3] == "2" { send(.leftMouseDown, 2); send(.leftMouseUp, 2) }
print("clicked", a[2], p)
S
swiftc -O -o work/click work/click.swift & 
node -v; curl -sSL -o work/F.dmg https://github.com/zrg-team/fledgent/releases/download/v0.15.0/Fledgent_0.15.0_aarch64.dmg &
wait
mkdir work/d; S='x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Security'
link() { printf '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>URL</key><string>%s</string></dict></plist>\n' "$S" > "work/d/$1"; }
icon() { osascript -l JavaScript -e "ObjC.import('AppKit'); \$.NSWorkspace.sharedWorkspace.setIconForFileOptions(\$.NSImage.alloc.initWithContentsOfFile('$PWD/apps/desktop/mac/settings.png'), '$PWD/work/d/$1', 0)"; }
hex() { printf '%s' "$1" | xxd -p | tr -d '\n'; }
link a.webloc
link b.webloc; icon b.webloc
printf "data 'url ' (256) { \$\"%s\" };\n" "$(hex "$S")" > work/url.r
printf "data 'TEXT' (256) { \$\"%s\" };\n" "$(hex "$S")" > work/text.r
cat > work/drag.r <<'R'
data 'drag' (128) { $"0000 0001 0000 0000 0000 0000 0000 0002 5445 5854 0000 0100 0000 0000 0000 0000 7572 6C20 0000 0100 0000 0000 0000 0000" };
R
link c.webloc; icon c.webloc; xcrun Rez -append work/url.r work/text.r work/drag.r -o work/d/c.webloc; echo "Rez $?"
link d.inetloc; link e.inetloc; icon e.inetloc
ls -la@ work/d
printf '[InternetShortcut]\nURL=%s\n' "$S" > work/d/u.url
hdiutil create -quiet -srcfolder work/d -volname Links work/L.dmg &
node scripts/mac-window.mjs work/F.dmg & wait
for f in L F; do xattr -w com.apple.quarantine "0081;$(printf %x $(date +%s));Safari;$(uuidgen)" work/$f.dmg; open work/$f.dmg; sleep 4; done; shot windows
result() { echo "== $1: $(pgrep -x 'System Settings' >/dev/null && echo opens || echo NOTHING)"; killall "System Settings" 2>/dev/null; screencapture -x work/x.png; work/click work/x.png "OK" >/dev/null 2>&1 && echo "   there was a message"; sleep 1; }
twice() { osascript -e "tell application \"Finder\"
activate
close every window
open disk \"$1\"
end tell"; sleep 2; screencapture -x work/x.png; work/click work/x.png "$2" 2 | tail -1; sleep 4; [ -n "$3" ] && shot "$3"; result "double-click on $2 of $1"; }
twice Fledgent "Open Settings" first
twice Fledgent "Open Settings" second
osascript -e 'tell application "Finder" to open item "Open Settings.webloc" of disk "Fledgent"'; sleep 4; result "script, Open Settings"
open "/Volumes/Fledgent/Open Settings.webloc"; sleep 4; result "open, Open Settings"
for x in a.webloc b.webloc c.webloc d.inetloc e.inetloc u.url; do twice Links $x; done
for x in a.webloc c.webloc d.inetloc u.url; do open /Volumes/Links/$x; sleep 4; result "open, $x"; done
open "$S"; sleep 4; result "open, the address itself"
osascript -e 'tell application "Finder"
activate
select item "Open Settings.webloc" of disk "Fledgent"
end tell' ; osascript -e 'tell application "System Events" to key code 125 using command down'; sleep 4; shot keys; result "keys"
exit 0
