# Installs the app like a person does. Only for a throw-away Mac.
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
curl -sSL -o work/F.dmg https://github.com/zrg-team/fledgent/releases/download/v0.15.0/Fledgent_0.15.0_aarch64.dmg &
wait
ls -l work/F.dmg; time node scripts/mac-window.mjs work/F.dmg; ls -l work/F.dmg
xattr -w com.apple.quarantine "0081;$(printf %x $(date +%s));Safari;$(uuidgen)" work/F.dmg
open work/F.dmg; sleep 7; shot window
ls -laO@ /Volumes/Fledgent
osascript -e 'tell application "System Events" to tell appearance preferences to set dark mode to true'; sleep 4; shot window-dark
osascript -e 'tell application "System Events" to tell appearance preferences to set dark mode to false'; sleep 3
ditto /Volumes/Fledgent/Fledgent.app /Applications/Fledgent.app
xattr -w com.apple.quarantine "0181;$(printf %x $(date +%s));Safari;$(uuidgen)" /Applications/Fledgent.app
open /Applications/Fledgent.app & sleep 7; shot warning; work/click "$last" Done; sleep 3; shot after-done
ls -d /Applications/Fledgent.app
osascript -e 'tell application "Finder" to activate'; sleep 1; shot again
work/click "$last" "Open Settings" 2; sleep 7; shot settings
work/click "$last" "Open Anyway"; sleep 5; shot confirm
work/click "$last" "Open Anyway" 1 last; sleep 6; shot password
pgrep -lx fledgent; sleep 6; shot end
exit 0
