#!/usr/bin/env bash
# Copies the chats, settings and agents' files before an update, and keeps the last 5 copies. Run as root with the server
# stopped, so that nothing changes meanwhile. docker/updates.sh installs it as /usr/local/lib/meldbot/backup.
set -euo pipefail
umask 077
data=$(docker volume inspect -f '{{.Mountpoint}}' meldbot_data 2>/dev/null) || exit 0
[ -e "$data/meldbot.db" ] || exit 0
to=${MELDBOT_STATE:-/var/lib/meldbot}/backups
install -d -m 700 "$to"
rm -rf "$to/new"
install -d "$to/new"
find "$data" -mindepth 1 -maxdepth 1 ! -name images ! -name staging -exec cp -a -t "$to/new" {} +
chown --reference="$data" "$to/new"
chmod --reference="$data" "$to/new"
name=$to/$(date +%Y-%m-%d-%H%M%S)
# Two within a second.
[ ! -e "$name" ] || rm -rf "$name"
mv "$to/new" "$name"
find "$to" -mindepth 1 -maxdepth 1 -type d -name '20*' | sort | head -n -5 | while IFS= read -r old; do rm -rf "$old"; done
echo "The chats were copied to $name."
