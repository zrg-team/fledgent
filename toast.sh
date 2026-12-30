# Shows a notification of the icon like a person sees it. Only for a throw-away Mac.
mkdir -p seen work runtime
exec > >(tee seen/log.txt) 2>&1
t() { perl -e 'alarm shift; exec @ARGV' "$@"; }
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
let found = (look.results ?? []).filter { let s = $0.topCandidates(1)[0].string; return a[2].hasPrefix("=") ? s == String(a[2].dropFirst()) : s.contains(a[2]) }
guard let x = a.count > 4 ? found.max(by: { $0.boundingBox.midY < $1.boundingBox.midY }) : found.first else { print("not found:", a[2]); print((look.results ?? []).map { $0.topCandidates(1)[0].string }); exit(1) }
let b = x.boundingBox, p = CGPoint(x: b.midX * screen.width, y: (1 - b.midY) * screen.height)
func send(_ t: CGEventType, _ n: Int64) { let e = CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left); e?.setIntegerValueField(.mouseEventClickState, value: n); e?.post(tap: .cghidEventTap); usleep(60000) }
send(.mouseMoved, 0); usleep(300000); send(.mouseMoved, 0)
if a.count > 3 && a[3] == "0" { print("over", a[2], p); exit(0) }
send(.leftMouseDown, 1); send(.leftMouseUp, 1)
if a.count > 3 && a[3] == "2" { send(.leftMouseDown, 2); send(.leftMouseUp, 2) }
print("clicked", a[2], p)
S
swiftc -O -o work/click work/click.swift &
cargo build --release --locked --manifest-path engines/tray/Cargo.toml --target-dir target 2>&1 | tail -2
cp target/release/fledgent-tray runtime/
wait
node --input-type=module -e "import { dress } from './scripts/dress.mjs'; dress('runtime/')"
codesign -dvv runtime/Fledgent.app 2>&1 | head -5
P=/System/Library/LaunchAgents/com.apple.notificationcenterui.plist
ls $P; launchctl print-disabled gui/$(id -u) | grep -i notif
launchctl enable gui/$(id -u)/com.apple.notificationcenterui.agent
launchctl bootstrap gui/$(id -u) $P; launchctl load -w $P; sleep 3; pgrep -lf -i notificationcenter
mkdir -p "/Applications/Host.app/Contents/Resources/runtime"
cp -R runtime/ /Applications/Host.app/Contents/Resources/runtime/
t 110 node toast.mjs
exit 0
