#!/bin/sh
# Runs a test on a desktop nobody sees: pretend-desktop.sh TEST PROGRAM
exec dbus-run-session -- xvfb-run -a -s "-screen 0 1366x768x24" sh -c '
  xfwm4 --compositor="${COMPOSITOR:-off}" 2>/dev/null &
  sleep 2
  python3 "$@"
  result=$?
  kill $!
  exit $result
' sh "$@"
