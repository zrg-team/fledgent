set -e
cd "$(mktemp -d)"
cat > in.sh <<'X'
dbus-monitor --session "interface='org.freedesktop.Notifications',member='Notify'" > notes.txt 2>/dev/null &
sleep 1
for t in "Needs your answer" "Has finished"; do
gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications --method org.freedesktop.Notifications.Notify Fledgent 0 "" "Add a column" "$t" "['default','Open']" "{'desktop-entry': <'fledgent'>}" 5000 2>/dev/null || true
done
sleep 1; kill %1
X
which dbus-monitor gdbus dbus-run-session
dbus-run-session -- bash in.sh
cat notes.txt
