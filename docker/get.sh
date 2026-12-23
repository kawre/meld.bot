#!/usr/bin/env bash
# Installs or updates Meldbot on a Linux server. Run it there with:
#   curl -fsSL https://github.com/kawre/meld.bot/releases/latest/download/install.sh | sudo bash
# It downloads Meldbot, starts it with docker/install.sh and shows a QR code to connect with.
set -euo pipefail

die() { echo "Error: $*" >&2; exit 1; }

# A function, so that a download cut in half runs nothing.
main() {
  local source=${MELDBOT_SOURCE:-https://github.com/kawre/meld.bot/releases/latest/download}
  [ "$(uname -s)" = Linux ] || die "Meldbot can be installed only on Linux."
  [ "$(id -u)" = 0 ] || die "run it with sudo."

  # An automatic update holds this lock itself while it runs this script.
  if [ -z "${MELDBOT_UNATTENDED:-}" ]; then
    exec 9> /run/meldbot-update.lock
    flock -n 9 || die "Meldbot is updating itself right now. Try again in a few minutes."
  fi

  # An update stays where the previous install is, so it keeps the settings and the access code.
  local folder
  folder=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' meldbot-server-1 2>/dev/null) || folder=
  [ -n "$folder" ] && [ -f "$folder/docker/install.sh" ] || folder=/opt/meldbot
  [ ! -e "$folder" ] || [ -f "$folder/docker/install.sh" ] || die "$folder already exists and holds something else."

  if ! grep -qs '^MELDBOT_URL=.' "$folder/.env" && [ -z "$(tailscale ip -4 2>/dev/null)" ]; then
    die "Tailscale is not connected on this server. Without it chats would travel unencrypted. Run: curl -fsSL https://tailscale.com/install.sh | sh && sudo tailscale up"
  fi

  echo "Downloading Meldbot."
  rm -rf "$folder.new"
  mkdir -p -m 700 "$folder.new"
  curl -fsSL "$source/meldbot-server.tgz" | tar -xzf - --no-same-owner -C "$folder.new" || die "could not download Meldbot."
  [ ! -e "$folder/.env" ] || cp -p "$folder/.env" "$folder.new/.env"
  rm -rf "$folder"
  mv "$folder.new" "$folder"
  bash "$folder/docker/install.sh" </dev/null
}
main
