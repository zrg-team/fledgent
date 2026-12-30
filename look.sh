# Which shortcut opens the settings with a double-click, and the last step. Only for a throw-away Mac.
mkdir -p seen work
exec > >(tee seen/log.txt) 2>&1
t() { perl -e 'alarm shift; exec @ARGV' "$@"; }
n=0; shot() { n=$((n+1)); last="seen/$n-$1.png"; t 10 screencapture -x "$last"; echo "shot $n $1"; }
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
mkdir work/d
ls -d "/System/Applications/System Settings.app" /System/Library/PreferencePanes/Security.prefPane; ls -d /System/Library/ExtensionKit/Extensions/*ecurity*
ln -s "/System/Applications/System Settings.app" "work/d/Settings one"
ln -s /System/Library/PreferencePanes/Security.prefPane "work/d/Pane two"
ln -s /System/Library/PreferencePanes/Security.prefPane "work/d/Pane three.prefPane"
ln -s /System/Library/ExtensionKit/Extensions/SecurityPrivacyExtension.appex "work/d/Part four.appex"
hdiutil create -quiet -srcfolder work/d -volname Links work/L.dmg
xattr -w com.apple.quarantine "0081;$(printf %x $(date +%s));Safari;$(uuidgen)" work/L.dmg; open work/L.dmg; sleep 5; shot links
closeall() { killall "System Settings" 2>/dev/null; pkill -x UserNotificationCenter; sleep 1; }
for x in "Settings one" "Pane two" "Pane three" "Part four"; do
  t 10 osascript -e 'tell application "Finder" to activate'; sleep 1; t 10 screencapture -x work/x.png; t 20 work/click work/x.png "$x" 2 | tail -1; sleep 5; shot "$x"
  echo "== $x: $(pgrep -x 'System Settings' >/dev/null && echo opens || echo NOTHING)"; closeall
done
t 10 hdiutil attach -nobrowse work/F.dmg | tail -1
ditto /Volumes/Fledgent/Fledgent.app /Applications/Fledgent.app
xattr -w com.apple.quarantine "0181;$(printf %x $(date +%s));Safari;$(uuidgen)" /Applications/Fledgent.app
open /Applications/Fledgent.app & sleep 6; shot warning; t 20 work/click "$last" Done; sleep 2
t 10 open 'x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Security'; sleep 5; shot settings
t 20 work/click "$last" "Open Anyway"; sleep 4; shot confirm
# The upper one is in the question.
sed -i '' 's/found.last : found.first/found.max { $0.boundingBox.midY < $1.boundingBox.midY } : found.first/' work/click.swift; swiftc -o work/click2 work/click.swift
t 20 work/click2 "$last" "Open Anyway" 1 upper; sleep 5; shot after-confirm
ps -axo pid,stat,etime,comm | grep -i 'fledgent' | grep -v grep; sleep 6; shot end
exit 0
