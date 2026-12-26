#!/bin/bash
# Screen, browser and tools of the agents' computer.
set -u
export DISPLAY=:1
if [ -n "${ON_DEMAND:-}" ]; then exec node /opt/computer/server.js; fi
profile="$HOME/.browser"
# Left behind when the container is killed; the browser would think it is still open elsewhere.
rm -f /tmp/.X1-lock /tmp/.X11-unix/X1 "$profile"/Singleton*
Xvfb :1 -screen 0 1366x850x24 -nolisten tcp &
until [ -S /tmp/.X11-unix/X1 ]; do sleep 0.1; done
http_proxy="$PROXY" https_proxy="$PROXY" HTTP_PROXY="$PROXY" HTTPS_PROXY="$PROXY" openbox &

# The container is the sandbox: the browser's own one needs privileges we do not want to grant.
while true; do
  chromium --no-sandbox --test-type --remote-debugging-port=9222 --user-data-dir="$profile" \
    --proxy-server="$PROXY" --no-first-run --no-default-browser-check --password-store=basic \
    --disable-background-networking --start-maximized about:blank >/dev/null 2>&1
  sleep 1
done &
exec node /opt/computer/server.js
