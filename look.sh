# What a person sees who opens the app the first time. Only for a throw-away Mac.
mkdir -p seen work && cd work
exec > >(tee ../seen/log.txt) 2>&1
n=0; shot() { n=$((n+1)); screencapture -x "../seen/$n-$1.png"; echo "shot $n $1"; }
cat > click.swift <<'S'
import CoreGraphics
import Foundation
let a = CommandLine.arguments, p = CGPoint(x: Double(a[1])!, y: Double(a[2])!)
func send(_ t: CGEventType) { CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap); usleep(80000) }
send(.mouseMoved); send(.leftMouseDown); send(.leftMouseUp)
S
swiftc -o click click.swift &
cat > windows.swift <<'S'
import CoreGraphics
for w in CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]] where (w["kCGWindowLayer"] as! Int) < 25 { print(w["kCGWindowOwnerName"] ?? "", w["kCGWindowName"] ?? "", w["kCGWindowLayer"] ?? "", w["kCGWindowBounds"] ?? "") }
S
swiftc -o windows windows.swift &
curl -sSLO https://github.com/zrg-team/fledgent/releases/download/v0.15.0/Fledgent_0.15.0_aarch64.dmg &
wait
xattr -w com.apple.quarantine "0081;$(printf %x $(date +%s));Safari;$(uuidgen)" Fledgent_0.15.0_aarch64.dmg
hdiutil attach -nobrowse Fledgent_0.15.0_aarch64.dmg | tail -1
ditto /Volumes/Fledgent/Fledgent.app /Applications/Fledgent.app
xattr -w com.apple.quarantine "0181;$(printf %x $(date +%s));Safari;$(uuidgen)" /Applications/Fledgent.app
xattr -l /Applications/Fledgent.app; spctl -a -vv /Applications/Fledgent.app
cat > "Open Settings.webloc" <<'X'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>URL</key><string>x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Security</string></dict></plist>
X
open /Applications/Fledgent.app & sleep 10; shot warning; ./windows
at() { ./windows | grep -m1 "$1" | tr -d '\n;' | sed -E 's/.*Height = ([0-9.]+).*Width = ([0-9.]+).*X = ([0-9.]+).*Y = ([0-9.]+).*/\1 \2 \3 \4/'; }
./windows > w.txt; cat w.txt | tr '\n' ' ' | grep -o 'CoreServicesUIAgent[^}]*}' | tee dialog.txt
num() { grep -oE "$1\"? = \"?[0-9.]+" dialog.txt | head -1 | grep -oE '[0-9.]+$'; }
H=$(num Height) W=$(num Width) X=$(num X) Y=$(num Y); echo "dialog $W x $H at $X $Y"
echo "$W $H $X $Y" > dialog.size
# The lowest button of the dialog, and then the ones above it, until it is gone.
for up in 38 74; do ./windows | tr '\n' ' ' | grep -q 'CoreServicesUIAgent' || break; [ $up = 74 ] && echo "second button"; ./click $(echo "$X+$W/2" | bc) $(echo "$Y+$H-$up" | bc); sleep 2; shot "clicked-$up"; ls -d /Applications/Fledgent.app; done
open "Open Settings.webloc"; sleep 7; shot settings; ./windows | tr '\n' ' ' | grep -o 'System Settings[^}]*}'
exit 0
