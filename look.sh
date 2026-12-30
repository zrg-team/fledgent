# Installs the app like a person does. Only for a throw-away Mac.
mkdir -p seen work
exec > >(tee seen/log.txt) 2>&1
t() { perl -e 'alarm shift; exec @ARGV' "$@"; }
n=0; shot() { n=$((n+1)); last="seen/$n-$1.png"; t 10 screencapture -x "$last"; echo "shot $n $1"; }
sw_vers -productVersion; uname -m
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
guard let x = a.count > 4 ? found.max(by: { $0.boundingBox.midY < $1.boundingBox.midY }) : found.first else { print("not found:", a[2]); print((look.results ?? []).map { $0.topCandidates(1)[0].string }); exit(1) }
let b = x.boundingBox, p = CGPoint(x: b.midX * screen.width, y: (1 - b.midY) * screen.height)
func send(_ t: CGEventType, _ n: Int64) { let e = CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left); e?.setIntegerValueField(.mouseEventClickState, value: n); e?.post(tap: .cghidEventTap); usleep(60000) }
send(.mouseMoved, 0); send(.leftMouseDown, 1); send(.leftMouseUp, 1)
if a.count > 3 && a[3] == "2" { send(.leftMouseDown, 2); send(.leftMouseUp, 2) }
print("clicked", a[2], p)
S
swiftc -O -o work/click work/click.swift & 
A=$([ $(uname -m) = arm64 ] && echo aarch64 || echo x64)
curl -sSL -o work/F.dmg https://github.com/zrg-team/fledgent/releases/download/v0.15.0/Fledgent_0.15.0_$A.dmg &
wait
time t 150 node scripts/mac-window.mjs work/F.dmg
xattr -w com.apple.quarantine "0081;$(printf %x $(date +%s));Safari;$(uuidgen)" work/F.dmg
open work/F.dmg; sleep 7; shot window
ditto /Volumes/Fledgent/Fledgent.app /Applications/Fledgent.app
xattr -w com.apple.quarantine "0181;$(printf %x $(date +%s));Safari;$(uuidgen)" /Applications/Fledgent.app
open /Applications/Fledgent.app & sleep 8; shot warning; t 20 work/click "$last" Done; sleep 3
t 10 osascript -e 'tell application "Finder" to activate'; sleep 1; shot again
t 20 work/click "$last" "Open Settings" 2 | tail -1; sleep 7; shot settings
cat > work/scroll.swift <<'S'
import CoreGraphics
import Foundation
CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: 620, y: 400), mouseButton: .left)?.post(tap: .cghidEventTap)
for _ in 0..<40 { CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: -120, wheel2: 0, wheel3: 0)?.post(tap: .cghidEventTap); usleep(20000) }
S
swiftc -o work/scroll work/scroll.swift; work/scroll; sleep 2; shot scrolled
t 20 work/click "$last" "Open Anyway" | tail -1; sleep 4; shot confirm
t 20 work/click "$last" "Open Anyway" 1 upper | tail -1; sleep 5; shot password
exit 0
