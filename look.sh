# Shows what somebody sees who has downloaded the app. Only for a throw-away Mac.
mkdir -p seen work && cd work
exec > >(tee ../seen/log.txt) 2>&1
sw_vers; spctl --status; sudo spctl --global-enable; spctl --status
n=0; shot() { n=$((n+1)); screencapture -x "../seen/$n-$1.png"; echo "shot $n $1"; }
load() { xattr -w com.apple.quarantine "0081;$(printf %x $(date +%s));Safari;$(uuidgen)" "$1"; }
curl -sSLO https://github.com/zrg-team/fledgent/releases/download/v0.15.0/Fledgent_0.15.0_aarch64.dmg
load Fledgent_0.15.0_aarch64.dmg
open Fledgent_0.15.0_aarch64.dmg; sleep 8; shot today
ls -la /Volumes/Fledgent
rm -rf src && mkdir src && ditto /Volumes/Fledgent/Fledgent.app src/Fledgent.app; hdiutil detach /Volumes/Fledgent -force
mkdir -p b/dmg b/share/create-dmg/support && cp ../bundle_dmg.sh b/dmg/ && cp ../template.applescript b/share/create-dmg/support/ && chmod +x b/dmg/bundle_dmg.sh
cat > "Open Settings.webloc" <<'X'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>URL</key><string>x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Security</string></dict></plist>
X
cp ../dark.png ../light.png .
for look in dark light; do
  b/dmg/bundle_dmg.sh --volname "Try $look" --icon Fledgent.app 180 170 --app-drop-link 480 170 --window-size 660 480 --icon-size 96 --hide-extension Fledgent.app --background $look.png --add-file "Open Settings.webloc" "$PWD/Open Settings.webloc" 330 360 $look.dmg src > $look.log 2>&1; echo "$look: $?"; tail -5 $look.log
  load $look.dmg
  open $look.dmg; sleep 6; shot "$look-in-light-mode"
done
osascript -e 'tell application "System Events" to tell appearance preferences to set dark mode to true'; sleep 4
for look in dark light; do osascript -e "tell application \"Finder\" to close every window" -e "tell application \"Finder\" to open disk \"Try $look\""; sleep 4; shot "$look-in-dark-mode"; done
osascript -e 'tell application "System Events" to tell appearance preferences to set dark mode to false'; sleep 2
xattr -l "/Volumes/Try dark/Open Settings.webloc"
osascript -e 'tell application "Finder" to open item "Open Settings.webloc" of disk "Try dark"'; sleep 8; shot link-before
osascript -e 'tell application "System Settings" to quit'; killall "System Settings"; sleep 1
osascript -e 'tell application "Finder" to duplicate item "Fledgent.app" of disk "Try dark" to folder "Applications" of startup disk with replacing'; sleep 3
xattr -l /Applications/Fledgent.app | head; spctl -a -vv /Applications/Fledgent.app
osascript -e 'tell application "Finder" to open item "Fledgent.app" of folder "Applications" of startup disk' & sleep 12; shot warning
osascript -e 'tell application "System Events" to get {name, name of every window} of every process whose visible is true'
osascript -e 'tell application "System Events" to tell process "CoreServicesUIAgent" to get entire contents of window 1'
osascript -e 'tell application "System Events" to tell process "CoreServicesUIAgent" to click button "Done" of window 1' || osascript -e 'tell application "System Events" to key code 53'
sleep 2; shot after-done
osascript -e 'tell application "Finder" to open item "Open Settings.webloc" of disk "Try dark"'; sleep 8; shot link-after
osascript -e 'tell application "System Events" to tell process "System Settings" to get name of every window'
swift -e 'import CoreGraphics
import Foundation
let e = CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: 700, y: 400), mouseButton: .left); e?.post(tap: .cghidEventTap)
for _ in 0..<30 { CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: -200, wheel2: 0, wheel3: 0)?.post(tap: .cghidEventTap); usleep(30000) }'; sleep 2; shot scrolled
osascript -e 'tell application "System Events" to tell process "System Settings"
set all to entire contents of window 1
repeat with x in all
try
if (name of x as text) contains "Anyway" then
click x
return "clicked " & (name of x as text)
end if
end try
end repeat
return "no button"
end tell'
sleep 5; shot after-open-anyway
pgrep -lx fledgent
exit 0
