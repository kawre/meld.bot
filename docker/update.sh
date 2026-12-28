#!/usr/bin/env bash
# Updates Meldbot on a server. docker/updates.sh installs it as /usr/local/lib/meldbot/update, owned by root:
#   update       the newest release, when it is newer than this one; systemd runs it every hour and when somebody
#                presses Update in Meldbot, which leaves the file MELDBOT_REQUEST
#   update dev   a version in progress from standard input, sent by `npm run deploy`
#   update full DIR   the same with the containers themselves, sent by `npm run deploy -- HOST --full`; asks for the sudo password
# A version that does not start is replaced with the previous one.
set -euo pipefail
umask 077

releases=${MELDBOT_RELEASES:-https://github.com/kawre/meld.bot/releases}
state=${MELDBOT_STATE:-/var/lib/meldbot}
backup=${MELDBOT_BACKUP:-/usr/local/lib/meldbot/backup}
key=${MELDBOT_KEY:-/usr/local/lib/meldbot/release.pub}
# The exit code of "agents are writing now", also in docker/busy.js and install.sh.
later=75

told=
# For the interface (server/updates.js). The container can only read this folder. Usage: tell STATE [VERSION]
tell() {
  told=$1
  install -d -m 755 "$state" "$state/updates"
  echo "$*" > "$state/updates/new"
  chmod 644 "$state/updates/new"
  mv "$state/updates/new" "$state/updates/status"
}
finish() {
  rm -rf "$work"
  case $told in checking | updating) tell error ;; esac
}

die() { echo "Error: $*" >&2; exit 1; }
compose() { (cd "$folder" && docker compose "$@"); }
image() { docker image inspect -f '{{.Id}}' "$1"; }

restart_phone() {
  timeout 5s systemctl is-active --quiet meldbot-phone.service 2>/dev/null || return 0
  echo "Restarting the phone preview."
  timeout 60s systemctl try-restart meldbot-phone.service ||
    echo "Warning: could not restart the phone preview. Check journalctl -u meldbot-phone.service." >&2
}

healthy() {
  local ready='for (const url of ["http://127.0.0.1:5173/api/info", "http://gateway:8931/health", "http://vault:8932/health"]) if (!(await fetch(url)).ok) process.exit(1)'
  for _ in $(seq 120); do
    if compose exec -T server node --input-type=module -e "$ready" </dev/null &>/dev/null; then return 0; fi
    sleep 0.5
  done
  return 1
}

# Puts the images from before the update back to work.
restore() {
  docker tag "$1" meldbot/server
  docker tag "$2" meldbot/computer
  compose up -d --no-build </dev/null && healthy
}

# replace SOURCE INSTALLER: a full install. Returns 75 when agents are still writing and 1 when the new version did not
# start; both times the previous one is back. 2 means that it is not. The caller looks at the result, so `set -e` does not work in here.
replace() {
  local server computer code=0
  server=$(image meldbot/server) && computer=$(image meldbot/computer) || die "the installed images are missing."
  rm -rf "$folder.old"
  cp -a "$folder" "$folder.old" || die "could not keep a copy of $folder."
  MELDBOT_SOURCE=$1 MELDBOT_UNATTENDED=1 bash "$2" </dev/null || code=$?
  if [ "$code" = 0 ]; then
    rm -rf "$folder.old"
    return 0
  fi
  rm -rf "$folder"
  mv "$folder.old" "$folder"
  if [ "$code" = "$later" ]; then
    docker tag "$server" meldbot/server
    docker tag "$computer" meldbot/computer
    return "$later"
  fi
  restore "$server" "$computer" || return 2
  return 1
}

# It replaces the whole folder, which must never happen to a copy of the project.
installed() { [ ! -e "$folder/.git" ] && [ ! -e "$folder/src" ] || die "$folder is a copy of the project, so update it yourself."; }

signed() {
  local from="$releases/download/v$1" name listed
  for name in meldbot.sums meldbot.sums.sig; do
    curl -fsSL "$from/$name" -o "$work/$name" || die "Meldbot $1 is not signed, so nothing was changed."
  done
  for name in install.sh meldbot-server.tgz; do
    curl -fsSL "$from/$name" -o "$work/$name" || die "could not download Meldbot."
  done
  echo "meldbot $(head -n 1 "$key")" > "$work/signers"
  ssh-keygen -Y verify -f "$work/signers" -I meldbot -n meldbot-release -s "$work/meldbot.sums.sig" < "$work/meldbot.sums" >/dev/null ||
    die "the signature of Meldbot $1 is wrong, so nothing was changed."
  listed=$(echo "meldbot $1"; cd "$work" && sha256sum install.sh meldbot-server.tgz)
  [ "$(cat "$work/meldbot.sums")" = "$listed" ] || die "the files of Meldbot $1 are not the signed ones, so nothing was changed."
}

release() {
  installed
  tell checking
  local latest current
  latest=$(curl -fsSLI --max-time 30 -o /dev/null -w '%{url_effective}' "$releases/latest") || die "could not check for a new release."
  latest=${latest##*/v}
  [[ $latest =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "the address of the latest release has no version."
  current=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' "$folder/package.json")
  if [ "$latest" = "$current" ] || [ "$(printf '%s\n' "$current" "$latest" | sort -V | tail -n 1)" != "$latest" ]; then
    tell current "$current"
    echo "Meldbot $current is up to date."
    return
  fi
  # Somebody who presses the button wants another try.
  if [ -z "$asked" ] && [ "$(cat "$state/failed" 2>/dev/null)" = "$latest" ]; then
    tell failed "$latest"
    echo "Meldbot $latest did not start before, so it is skipped."
    return
  fi

  tell updating "$latest"
  echo "Updating Meldbot from $current to $latest."
  local code=0 from="$releases/download/v$latest"
  if [ -e "$key" ]; then
    signed "$latest"
    from="file://$work"
  else
    curl -fsSL "$from/install.sh" -o "$work/install.sh" || die "could not download Meldbot."
  fi
  replace "$from" "$work/install.sh" || code=$?
  if [ "$code" = 0 ]; then
    rm -f "$state/failed"
    tell done "$latest"
    echo "Meldbot $latest is running."
    restart_phone
    return
  fi
  if [ "$code" = "$later" ]; then
    tell later "$latest"
    echo "Agents are still writing, so the update waits for the next time."
    return
  fi
  echo "$latest" > "$state/failed"
  [ "$code" = 1 ] || die "Meldbot $latest did not start, and neither did $current."
  tell failed "$latest"
  die "Meldbot $latest did not start, so $current is back."
}

full() {
  local from=${1:-} code=0
  [ -f "$from/install.sh" ] && [ -f "$from/meldbot-server.tgz" ] || die "there is no version to install in \"$from\"."
  installed
  echo "Building this version. Until it is ready, the current one keeps running."
  replace "file://$from" "$from/install.sh" || code=$?
  [ "$code" != "$later" ] || die "agents are still writing. Try again later, or add --now to interrupt them."
  [ "$code" != 1 ] || die "this version did not start, so the previous one is back."
  [ "$code" = 0 ] || die "this version did not start, and neither did the previous one."
  echo "This version is running."
  restart_phone
}

# What arrives here is not trusted by this host: it only becomes files inside the containers. Nothing from it runs
# outside them, and how they are cut off stays as in the installed version.
dev() {
  local header sizes recipe now server computer
  local format='^meldbot-dev ([0-9]{1,8}) ([0-9]{1,8}) ([0-9a-f]{64}) ([01])$'
  IFS= read -r -t 60 header || die "nothing arrived."
  [[ $header =~ $format ]] || die "this is not a version sent by npm run deploy."
  sizes=("${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}")
  recipe=${BASH_REMATCH[3]}
  now=${BASH_REMATCH[4]}
  mkdir "$work/server" "$work/computer"
  head -c "${sizes[0]}" > "$work/server/app.tgz"
  head -c "${sizes[1]}" > "$work/computer/app.tgz"
  [ "$(wc -c < "$work/server/app.tgz")" -eq "${sizes[0]}" ] && [ "$(wc -c < "$work/computer/app.tgz")" -eq "${sizes[1]}" ] || die "the connection broke before everything arrived."

  if [ "$recipe" != "$(cd "$folder" && cat compose.yaml docker/server.Dockerfile docker/computer/Dockerfile | sha256sum | cut -d' ' -f1)" ]; then
    echo "Note: compose.yaml or a Dockerfile differs from the installed one. To apply that too, add --full."
  fi
  # On top of the installed images, so nothing is downloaded and only the code changes.
  cat > "$work/server/Dockerfile" <<'TEXT'
FROM meldbot/server:base
RUN rm -rf /app/core /app/dist /app/docker /app/providers /app/server /app/vault
ADD app.tgz /app/
TEXT
  cat > "$work/computer/Dockerfile" <<'TEXT'
FROM meldbot/computer:base
USER root
ADD app.tgz /opt/computer/
RUN cd /opt/computer && { npm ls --omit=dev >/dev/null 2>&1 || npm ci --omit=dev --ignore-scripts --no-fund --no-audit; }
USER agent
TEXT
  server=$(image meldbot/server)
  computer=$(image meldbot/computer)
  local job
  docker build -q -t meldbot/server:next "$work/server" </dev/null >/dev/null &
  job=$!
  docker build -q -t meldbot/computer:next "$work/computer" </dev/null >/dev/null || { wait "$job" || true; die "could not prepare the agents' computer."; }
  wait "$job" || die "could not prepare the server."

  if [ "$now" = 0 ]; then
    local code=0
    compose exec -T server node docker/busy.js 120 </dev/null || code=$?
    [ "$code" != "$later" ] || die "agents are still writing. Try again later, or add --now to interrupt them."
  fi
  if [ -e "$backup" ]; then
    compose stop server </dev/null
    bash "$backup" || { compose start server </dev/null; die "could not copy the chats, so nothing was changed."; }
  fi
  docker tag meldbot/server:next meldbot/server
  docker tag meldbot/computer:next meldbot/computer
  if ! compose up -d --no-build </dev/null || ! healthy; then
    compose logs --tail 20 server computer </dev/null >&2 || true
    restore "$server" "$computer" || die "this version did not start, and neither did the previous one."
    die "this version did not start, so the previous one is back."
  fi
  # The replaced images, unless they still have a name: the first ones are also the base.
  local old
  for old in "$server" "$computer"; do
    [ "$(docker image inspect -f '{{len .RepoTags}}' "$old" 2>/dev/null)" != 0 ] || docker rmi "$old" &>/dev/null || true
  done
  echo "This version is running."
  restart_phone
}

# A function, because an update replaces this file while it runs.
main() {
  local mode=${1:-release}
  asked=
  # Before anything can fail, or systemd would start this again and again. The file comes from the container: it is
  # only removed, never read.
  if [ "$mode" = release ] && [ -n "${MELDBOT_REQUEST:-}" ] && [ -e "$MELDBOT_REQUEST" ]; then
    rm -rf "$MELDBOT_REQUEST"
    asked=1
  fi
  exec 9> "${MELDBOT_LOCK:-/run/meldbot-update.lock}"
  flock -n 9 || die "another update is running."
  folder=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' meldbot-server-1 2>/dev/null) || folder=
  [ -n "$folder" ] && [ -f "$folder/docker/install.sh" ] || die "Meldbot is not installed here."
  work=$(mktemp -d)
  trap finish EXIT
  case $mode in
    release) release ;;
    dev) dev ;;
    full) full "${2:-}" ;;
    *) die "unknown command: $mode" ;;
  esac
}
main "$@"; exit
