#!/usr/bin/env bash
# Run by install.sh as root: turns on automatic updates. usage: bash docker/updates.sh [USER]
# USER may then send versions in progress with `npm run deploy`, without the sudo password.
set -euo pipefail
cd "$(dirname "$0")/.."
user=${1:-}

if [ ! -d /run/systemd/system ]; then
  echo "This system has no systemd, so Meldbot does not update by itself."
  exit
fi
install -d -m 755 /usr/local/lib/meldbot
# Replaced in one step, because an update may be running from the old file.
install -m 755 docker/update.sh /usr/local/lib/meldbot/update.new
mv /usr/local/lib/meldbot/update.new /usr/local/lib/meldbot/update
install -m 755 docker/backup.sh /usr/local/lib/meldbot/backup
[ ! -f docker/release.pub ] || install -m 644 docker/release.pub /usr/local/lib/meldbot/release.pub

if [ -n "$user" ]; then
  [[ $user =~ ^[a-z_][a-z0-9_-]*$ ]] && id "$user" >/dev/null || { echo "Error: there is no user $user." >&2; exit 1; }
  rule=$(mktemp)
  echo "$user ALL=(root) NOPASSWD: /usr/local/lib/meldbot/update dev" > "$rule"
  visudo -cqf "$rule"
  install -m 440 "$rule" /etc/sudoers.d/meldbot-dev
  rm -f "$rule"
  echo "$user can now send versions in progress with npm run deploy."
fi

state=/var/lib/meldbot/updates
# A copy of the project is updated by hand: a release would replace the whole folder.
if [ -e .git ] || [ -e src ]; then
  systemctl disable --now meldbot-update.timer meldbot-update.path &>/dev/null || true
  rm -f "$state/status"
  echo "This is a copy of the project, so it does not update by itself."
  exit
fi

# Meldbot asks for an update with this file, in its database folder.
request=$(docker volume inspect -f '{{.Mountpoint}}' meldbot_data)/update
cat > /etc/systemd/system/meldbot-update.service <<TEXT
[Unit]
Description=Update Meldbot to the newest release
Wants=network-online.target
After=network-online.target docker.service
StartLimitIntervalSec=0

[Service]
Type=oneshot
Environment=HOME=/root "MELDBOT_REQUEST=$request"
ExecStart=/usr/local/lib/meldbot/update
TimeoutStartSec=2h
TEXT
cat > /etc/systemd/system/meldbot-update.path <<TEXT
[Unit]
Description=Update Meldbot when somebody asks for it in the app

[Path]
PathExists=$request

[Install]
WantedBy=multi-user.target
TEXT
cat > /etc/systemd/system/meldbot-update.timer <<'TEXT'
[Unit]
Description=Look for a new Meldbot release every hour

[Timer]
OnActiveSec=10min
OnUnitInactiveSec=1h
RandomizedDelaySec=5min

[Install]
WantedBy=timers.target
TEXT
chmod 644 /etc/systemd/system/meldbot-update.{service,path,timer}
systemctl daemon-reload
systemctl enable meldbot-update.path &>/dev/null
systemctl restart meldbot-update.path
# The interface shows the button only when this file is there.
install -d -m 755 /var/lib/meldbot "$state"
[ -e "$state/status" ] || echo idle > "$state/status"
chmod 644 "$state/status"

if grep -qs '^MELDBOT_AUTO_UPDATE=0$' .env; then
  systemctl disable --now meldbot-update.timer &>/dev/null || true
  echo "Automatic updates are off. The Update button in the server settings still works."
  exit
fi
systemctl enable meldbot-update.timer &>/dev/null
# While an update runs this very script, the timer is already counting.
systemctl is-active -q meldbot-update.timer || systemctl start meldbot-update.timer
echo "Meldbot will update itself to new releases. To turn this off, put MELDBOT_AUTO_UPDATE=0 in $PWD/.env and run docker/updates.sh again."
