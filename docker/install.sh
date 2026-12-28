#!/usr/bin/env bash
# Installs or updates Meldbot on a server: bash docker/install.sh
# Installs Docker when it is missing (28 or newer is needed). Safe to run again; chats, accounts and the password stay.
# Later it updates itself (docker/update.sh), which sets MELDBOT_UNATTENDED. MELDBOT_DEV_USER may send versions in progress.
set -euo pipefail
cd "$(dirname "$0")/.."

die() { echo "Error: $*" >&2; exit 1; }
as_root=()
[ "$(id -u)" = 0 ] || as_root=(sudo)

if ! command -v docker >/dev/null; then
  echo "Installing Docker with its official script."
  script=$(mktemp)
  { curl -fsSL https://get.docker.com -o "$script" || wget -qO "$script" https://get.docker.com; } && "${as_root[@]}" sh "$script" || die "could not install Docker. See https://docs.docker.com/engine/install/"
  rm -f "$script"
fi
docker=(docker)
docker info &>/dev/null || docker=("${as_root[@]}" docker)
version=$("${docker[@]}" version --format '{{.Server.Version}}') || die "cannot talk to Docker."
# Older versions would silently leave this host reachable from the agents' computer.
[ "${version%%.*}" -ge 28 ] || die "Docker $version is too old, 28 or newer is needed."
"${docker[@]}" compose version &>/dev/null || die "install the Docker Compose plugin."

umask 077
touch .env
# Run as root, the settings still belong to the owner of this folder, who replaces it on the next update.
[ "$(id -u)" != 0 ] || chown --reference=. .env
has() { grep -q "^$1=." .env; }
put() {
  local rest
  rest=$(grep -v "^$1=" .env || true)
  printf '%s\n' ${rest:+"$rest"} "$1=$2" > .env
}
has MELDBOT_PASSWORD || put MELDBOT_PASSWORD "$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
# What the server and the vault with private tokens recognize each other by, and what the vault encrypts them with. Without the second one the saved tokens are lost.
for name in MELDBOT_VAULT_ACCESS MELDBOT_VAULT_KEY; do has $name || put $name "$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')"; done
if ! has MELDBOT_PORT; then
  port=5173
  while [ -n "$(ss -ltnH "sport = :$port")" ]; do port=$((port + 1)); done
  put MELDBOT_PORT "$port"
fi
if ! has MELDBOT_BIND; then
  # Tailscale encrypts the traffic itself. Without it only this server can connect, so put HTTPS in front.
  address=$(tailscale ip -4 2>/dev/null | head -n1 || true)
  put MELDBOT_BIND "${address:-127.0.0.1}"
  if [ -n "$address" ] && ! has MELDBOT_URL; then put MELDBOT_URL "http://$address:$(sed -n 's/^MELDBOT_PORT=//p' .env)"; fi
fi
has MELDBOT_NAME || put MELDBOT_NAME "$(hostname)"
put MELDBOT_HOST_ADDRESSES "$(hostname -I | tr ' ' '\n' | grep -E '^[0-9.]+$' | paste -sd, -)"
value() { sed -n "s/^$1=//p" .env; }
bind=$(value MELDBOT_BIND)
if [ -z "${MELDBOT_UNATTENDED:-}" ] && [ "$(value MELDBOT_URL)" = "http://$bind:$(value MELDBOT_PORT)" ] && [ "$bind" = "$(tailscale ip -4 2>/dev/null | head -n1)" ]; then
  [ -z "${MELDBOT_HTTPS:-}" ] || put MELDBOT_HTTPS "$MELDBOT_HTTPS"
  secure=
  if [ "$(value MELDBOT_HTTPS)" != 0 ]; then
    secure=$("${as_root[@]}" bash docker/https.sh "$bind" "$(value MELDBOT_PORT)") || echo "Meldbot stays at $(value MELDBOT_URL), where browsers do not allow notifications or the microphone. Run this again to retry."
  fi
  put MELDBOT_HTTPS_URL "$secure"
fi

"${docker[@]}" build --pull -t meldbot/server -f docker/server.Dockerfile .
"${docker[@]}" build --pull -t meldbot/computer docker/computer

# Nobody is watching an automatic update, so it must not cut off a reply. 75 means "try again later".
if [ -n "${MELDBOT_UNATTENDED:-}" ] && [ -z "${MELDBOT_NOW:-}" ]; then
  code=0
  "${docker[@]}" compose exec -T server node docker/busy.js 1800 || code=$?
  [ "$code" != 75 ] || exit 75
fi
# In case the new version damages the chats. Nothing may write to them meanwhile.
"${docker[@]}" compose stop server
"${as_root[@]}" bash docker/backup.sh || { "${docker[@]}" compose start server; die "could not copy the chats, so nothing was changed."; }
"${docker[@]}" compose create --no-build --remove-orphans
# Volumes keep the owner they were created with, which may be a user of an earlier version.
own() { "${docker[@]}" run --rm --network none --user 0 --entrypoint chown "${@:3}" "$1" -Rh "$2" /own; }
own meldbot/server agents:agents -v meldbot_accounts:/own/accounts -v meldbot_programs:/own/programs
own meldbot/server 61004:61004 -v meldbot_vault:/own/vault
own meldbot/computer agent:agent -v meldbot_computer:/own/home
"${docker[@]}" compose up -d --no-build

echo "Waiting for Meldbot and the agents' computer."
ready='for (const url of ["http://127.0.0.1:5173/api/info", "http://gateway:8931/health", "http://vault:8932/health"]) if (!(await fetch(url)).ok) process.exit(1)'
for _ in $(seq 60); do
  if "${docker[@]}" compose exec -T server node --input-type=module -e "$ready" &>/dev/null; then ok=1; break; fi
  sleep 2
done
[ -n "${ok:-}" ] || die "it did not start. See: ${docker[*]} compose logs"

# The agents act freely on their computer, so it runs only when it is really cut off.
check() { "${docker[@]}" compose exec -T computer node /opt/computer/check.js $(sed -n 's/^MELDBOT_HOST_ADDRESSES=//p' .env | tr ',' ' '); }
for _ in 1 2 3; do if check; then cut=1; break; fi; sleep 5; done
if [ -z "${cut:-}" ]; then
  "${docker[@]}" compose stop computer
  die "the agents' computer did not pass the check above, so it was stopped."
fi

# This version works, so versions in progress (docker/update.sh) are laid on top of it.
for name in server computer; do "${docker[@]}" tag "meldbot/$name" "meldbot/$name:base"; done

# Refreshes only the programs that were chosen earlier.
"${docker[@]}" compose exec -T server node docker/update-programs.js || echo "Could not update the programs; the current ones stay."
# Without updates Meldbot still works, so a problem with them does not stop the install.
"${as_root[@]}" bash docker/updates.sh "${MELDBOT_DEV_USER:-}" || echo "Could not turn on automatic updates."
# The access code must not end up in the system log.
[ -z "${MELDBOT_UNATTENDED:-}" ] || exit 0
"${docker[@]}" compose exec -T server node server/code.js
cat <<TEXT
Meldbot is running. Open it with the code above and choose which programs to download:
Codex (ChatGPT), Claude Code or Antigravity. You sign in to each of them there too.
TEXT

echo
"${docker[@]}" stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}' $("${docker[@]}" compose ps -q)
