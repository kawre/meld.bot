#!/usr/bin/env bash
# Run by install.sh as root: gives Meldbot an HTTPS address inside the Tailscale network and prints it. usage: bash docker/https.sh ADDRESS PORT
set -euo pipefail
address=$1
target=http://$1:$2

say() { echo "$*" >&2; }
served() {
  { tailscale serve status 2>/dev/null || true; } | awk -v target="$target" '
    /^[a-z]+:\/\// { url = /^https:.*\(tailnet only\)/ ? $1 : ""; next }
    url && !found && $2 == "/" && $3 == "proxy" && $4 == target { print url; found = 1 }'
}
works() {
  local host=${1#https://} port=443
  if [[ $host == *:* ]]; then port=${host##*:}; host=${host%:*}; fi
  for _ in 1 2 3; do
    ! curl -sS -o /dev/null --max-time 40 --resolve "$host:$port:$address" "$1/" >&2 || return 0
    sleep 3
  done
  return 1
}

url=$(served)
added=
if [ -z "$url" ]; then
  for port in 443 8443 8444 8445 8446 10443; do
    if [ -z "$(ss -ltnH "sport = :$port")" ]; then added=$port; break; fi
  done
  [ -n "$added" ] || { say "No port is free for HTTPS."; exit 1; }
  say "Turning on HTTPS with Tailscale. The first certificate can take a minute."
  timeout 60 tailscale serve --bg --https="$added" "$target" </dev/null >&2 || true
  url=$(served)
  [ -n "$url" ] || { say "Tailscale did not turn on HTTPS. Allow it with the link above, if there is one, or turn on MagicDNS and HTTPS Certificates at https://login.tailscale.com/admin/dns."; exit 1; }
fi
if ! works "$url"; then
  [ -z "$added" ] || tailscale serve --https="$added" off </dev/null &>/dev/null || true
  say "The HTTPS address $url does not work."
  exit 1
fi
echo "$url"
