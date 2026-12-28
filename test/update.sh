#!/usr/bin/env bash
# docker/update.sh with a pretended Docker and GitHub: what it installs, what it refuses and what it brings back.
# Run by test/update.test.js on Linux.
set -euo pipefail
cd "$(dirname "$0")/.."
script=$PWD/docker/update.sh
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
export ROOT=$root MELDBOT_LOCK=$root/lock MELDBOT_STATE=$root/state MELDBOT_RELEASES=https://releases.test MELDBOT_BACKUP=$PWD/docker/backup.sh MELDBOT_KEY=$root/release.pub
folder=$root/meldbot
mkdir -p "$root/bin" "$root/tags" "$root/images"

# Images are files in tags/ that hold an identifier. `broken` makes one version unhealthy, `writing` keeps agents busy.
cat > "$root/bin/docker" <<'TEXT'
#!/usr/bin/env bash
set -euo pipefail
echo "$*" >> "$ROOT/log"
file() { echo "$ROOT/tags/${1//[\/:]/_}"; }
id() { if [ -f "$ROOT/images/$1" ]; then echo "$1"; else cat "$(file "$1")"; fi; }
case "$1 ${2:-}" in
  "inspect "*) echo "$ROOT/meldbot" ;;
  "image inspect") if [[ $4 == *RepoTags* ]]; then grep -lx "$(id "$5")" "$ROOT"/tags/* | wc -l; else id "$5"; fi ;;
  "tag "*) one=$(id "$2"); echo "$one" > "$(file "$3")" ;;
  "rmi "*) rm "$ROOT/images/$2" ;;
  "build "*) new=built-$(cat "$5"/* | sha256sum | cut -c1-8); touch "$ROOT/images/$new"; echo "$new" > "$(file "$4")" ;;
  "compose up") cat "$(file meldbot/server)" > "$ROOT/running" ;;
  "compose exec")
    if [[ $* == *busy.js* ]]; then [ ! -e "$ROOT/writing" ] || exit 75
    else [ "$(cat "$ROOT/running")" != "$(cat "$ROOT/broken" 2>/dev/null)" ]; fi ;;
  "compose logs") echo "the logs" ;;
  "compose stop") echo stopped > "$ROOT/running" ;;
  "compose start") cat "$(file meldbot/server)" > "$ROOT/running" ;;
  "volume inspect") echo "$ROOT/data" ;;
  *) echo "unexpected: docker $*" >&2; exit 1 ;;
esac
TEXT
cat > "$root/bin/systemctl" <<'TEXT'
#!/usr/bin/env bash
case "$*" in
  "is-active --quiet meldbot-phone.service") [ -e "$ROOT/phone" ] ;;
  "try-restart meldbot-phone.service")
    cat "$ROOT/running" >> "$ROOT/restarts"
    [ ! -e "$ROOT/phone-error" ] ;;
  *) echo "$*" >> "$ROOT/unexpected"; exit 1 ;;
esac
TEXT
cat > "$root/bin/curl" <<'TEXT'
#!/usr/bin/env bash
if [[ $* == *url_effective* ]]; then printf 'https://releases.test/tag/%s' "$(cat "$ROOT/latest")"
elif [ -d "$ROOT/release" ]; then cp "$ROOT/release/$(basename "${@: -1}")" "${@: -1}" 2>/dev/null
else cp "$ROOT/install.sh" "${@: -1}"; fi
TEXT
# The installer of the new release, which replaces the folder the way docker/get.sh does.
cat > "$root/install.sh" <<'TEXT'
echo "$MELDBOT_SOURCE $MELDBOT_UNATTENDED" >> "$ROOT/installs"
sed -i "s/\"version\": .*/\"version\": \"$(cut -c2- "$ROOT/latest")\",/" "$ROOT/meldbot/package.json"
touch "$ROOT/images/new"; echo new > "$ROOT/tags/meldbot_server"; echo new > "$ROOT/tags/meldbot_computer"
[ ! -e "$ROOT/writing" ] || exit 75
echo new > "$ROOT/running"
[ "$(cat "$ROOT/broken" 2>/dev/null)" != new ]
TEXT
printf '#!/bin/sh\n' > "$root/bin/sleep"
chmod +x "$root"/bin/*
export PATH=$root/bin:$PATH

reset() {
  rm -rf "$folder" "$root"/{state,installs,broken,writing,log,data} "$root"/tags/* "$root"/images/*
  mkdir -p "$folder/docker/computer"
  printf '{\n  "name": "meldbot",\n  "version": "1.9.0",\n  "type": "module"\n}\n' > "$folder/package.json"
  echo secret > "$folder/.env"
  touch "$folder/docker/install.sh"
  echo compose > "$folder/compose.yaml"; echo server > "$folder/docker/server.Dockerfile"; echo computer > "$folder/docker/computer/Dockerfile"
  touch "$root/images/old-server" "$root/images/old-computer"
  for tag in meldbot_server meldbot_server_base; do echo old-server > "$root/tags/$tag"; done
  for tag in meldbot_computer meldbot_computer_base; do echo old-computer > "$root/tags/$tag"; done
  echo old-server > "$root/running"
  mkdir -p "$root"/data/{images,staging,files/images}; chmod 700 "$root/data"
  echo chats > "$root/data/meldbot.db"; echo latest > "$root/data/meldbot.db-wal"; echo hidden > "$root/data/.key"
  echo picture > "$root/data/images/one"; echo staged > "$root/data/staging/two"; echo note > "$root/data/files/images/three"
}
fail() { echo "FAILED: $1"; echo "${out:-}"; cat "$root/log" 2>/dev/null; exit 1; }
# expect NAME EXIT_CODE TEXT COMMAND...
expect() {
  local name=$1 want=$2 text=$3 code=0
  shift 3
  out=$("$@" 2>&1) || code=$?
  [ "$code" = "$want" ] || fail "$name: exit code $code"
  [[ $out == *"$text"* ]] || fail "$name: no \"$text\""
}
status() { same "the status for the app" "$(cat "$root/state/updates/status")" "$1"; }
same() { [ "$2" = "$3" ] || fail "$1: \"$2\" is not \"$3\""; }
update() { bash "$script"; }
asked() { MELDBOT_REQUEST=$root/request bash "$script"; }
recipe=$(printf 'compose\nserver\ncomputer\n' | sha256sum | cut -d' ' -f1)
# send CONTENTS [NOW] [RECIPE]
send() { { printf 'meldbot-dev %d 3 %s %d\n' "${#1}" "${3:-$recipe}" "${2:-0}"; printf '%spc!' "$1"; } | bash "$script" dev; }

reset; echo v1.9.0 > "$root/latest"; touch "$root/phone"
expect "the same release" 0 "1.9.0 is up to date" update
reset; echo v1.8.7 > "$root/latest"
expect "an older release" 0 "1.9.0 is up to date" update
status "current 1.9.0"
reset; echo latest > "$root/latest"
expect "no version in the address" 1 "has no version" update
status error
[ ! -e "$root/installs" ] || fail "something was installed without need"

[ ! -e "$root/restarts" ] || fail "a restart without an update"
rm "$root/phone"
reset; echo v1.10.0 > "$root/latest"
expect "a newer release" 0 "1.10.0 is running" update
status "done 1.10.0"
same "where it came from" "$(cat "$root/installs")" "https://releases.test/download/v1.10.0 1"
[ ! -e "$folder.old" ] || fail "the old folder was left behind"

[ ! -e "$root/restarts" ] || fail "started an inactive preview"
touch "$root/phone"
reset; touch "$root/request" "$root/phone-error"
expect "a failed phone restart after a requested update" 0 "could not restart the phone preview" asked
status "done 1.10.0"
same "the server when the preview restarted" "$(cat "$root/restarts")" new
rm "$root/phone-error" "$root/restarts"

ssh-keygen -q -t ed25519 -N '' -f "$root/mine"
ssh-keygen -q -t ed25519 -N '' -f "$root/other"
publish() {
  rm -rf "$root/release"; mkdir "$root/release"
  cp "$root/install.sh" "$root/release/"; echo code > "$root/release/meldbot-server.tgz"
  (cd "$root/release" && { echo "meldbot $1"; sha256sum install.sh meldbot-server.tgz; } > meldbot.sums && ssh-keygen -q -Y sign -f "$root/$2" -n meldbot-release meldbot.sums 2>/dev/null)
}
refused() {
  expect "$1" 1 "$2" update
  status error
  [ ! -e "$root/installs" ] || fail "$1: it was installed"
  same "the version running after $1" "$(cat "$root/running")" old-server
}
cp "$root/mine.pub" "$root/release.pub"
reset; publish 1.10.0 mine
expect "a signed release" 0 "1.10.0 is running" update
[[ $(cat "$root/installs") == file://* ]] || fail "it was downloaded again after the check"
same "restart after a signed release" "$(cat "$root/restarts")" new
rm "$root/restarts"
reset; publish 1.10.0 other
refused "a release signed with another key" "signature of Meldbot 1.10.0 is wrong"
publish 1.10.0 mine; rm "$root/release/meldbot.sums.sig"
refused "a release without a signature" "is not signed"
publish 1.10.0 mine; echo changed > "$root/release/meldbot-server.tgz"
refused "a release with a changed file" "are not the signed ones"
publish 1.9.5 mine
refused "an older signed release under a newer number" "are not the signed ones"
rm -r "$root/release" "$root/release.pub"

reset; mkdir "$folder/src"
expect "a copy of the project" 1 "copy of the project" update
[ ! -e "$root/installs" ] || fail "a copy of the project was replaced"

reset; echo new > "$root/broken"
expect "a release that does not start" 1 "so 1.9.0 is back" update
same "the version running after a failure" "$(cat "$root/running")" old-server
same "the settings after a failure" "$(cat "$folder/.env")" secret
grep -q 1.9.0 "$folder/package.json" || fail "the old folder is not back"
expect "the same broken release again" 0 "is skipped" update
status "failed 1.10.0"
same "the number of attempts" "$(wc -l < "$root/installs")" 1
touch "$root/request"
expect "the same broken release when asked for" 1 "so 1.9.0 is back" asked
same "the number of attempts when asked" "$(wc -l < "$root/installs")" 2
[ ! -e "$root/request" ] || fail "the request was left, so systemd would repeat it"
[ ! -e "$root/restarts" ] || fail "restart after a rejected or rolled back release"
echo v1.10.1 > "$root/latest"; rm "$root/broken"
expect "the release that fixes it" 0 "1.10.1 is running" update

reset; echo v1.10.0 > "$root/latest"; touch "$root/writing"
expect "a release while agents write" 0 "waits for the next time" update
status "later 1.10.0"
same "no restart while agents write" "$(cat "$root/restarts")" new
same "the version running while agents write" "$(cat "$root/running") $(cat "$root/tags/meldbot_server")" "old-server old-server"
rm "$root/writing"
expect "the next time" 0 "1.10.0 is running" update

reset
rm "$root/restarts"
expect "a version in progress" 0 "This version is running" send one
[[ $out != *Note:* ]] || fail "a note about nothing"
same "the copy of the chats" "$(cat "$root"/state/backups/*/meldbot.db)" chats
same "everything in the copy" "$(cd "$root"/state/backups/* && find . -type f | LC_ALL=C sort | xargs)" "./.key ./files/images/three ./meldbot.db ./meldbot.db-wal"
same "who can open the copy" "$(stat -c %a "$root"/state/backups/*)" 700
same "the pictures on the server" "$(cat "$root/data/images/one" "$root/data/staging/two" | xargs)" "picture staged"
first=$(cat "$root/running"); [[ $first == built-* ]] || fail "it does not run"
same "restart after a dev deploy" "$(cat "$root/restarts")" "$first"
expect "another one" 0 "This version is running" send two
[ -e "$root/images/old-server" ] || fail "the base is gone"
[ ! -e "$root/images/$first" ] || fail "the replaced image was left behind"
expect "changes that need an install" 0 "add --full" send three 0 "$(printf 0%.0s $(seq 64))"
before=$(cat "$root/running")
touch "$root/writing"
expect "a version in progress while agents write" 1 "add --now" send four
same "the version running then" "$(cat "$root/running")" "$before"
expect "interrupting them" 0 "This version is running" send four 1
rm "$root/writing"

before=$(cat "$root/running")
echo "built-$( (cd "$root" && mkdir probe && printf five > probe/app.tgz && sed -n "/server\/Dockerfile/,/^TEXT/p" "$script" | sed '1d;$d' > probe/Dockerfile && cat probe/*) | sha256sum | cut -c1-8)" > "$root/broken"
rm "$root/restarts"
expect "a version in progress that does not start" 1 "the previous one is back" send five
same "the version running after it" "$(cat "$root/running")" "$before"

[ ! -e "$root/restarts" ] || fail "restart after a dev rollback"
for day in 01 02 03 04 05 06; do mkdir -p "$root/state/backups/2020-01-$day-000000"; done
expect "a version when there are many copies" 0 "This version is running" send six
same "the number of copies" "$(find "$root/state/backups" -mindepth 1 -maxdepth 1 | wc -l)" 5
before=$(cat "$root/running")
rm -rf "$root/state/backups"; touch "$root/state/backups"
expect "a version when the chats cannot be copied" 1 "nothing was changed" send seven
same "the version running without a copy" "$(cat "$root/running")" "$before"

same "no restart after a failed backup" "$(cat "$root/restarts")" "$before"
rm "$root/restarts"
mkdir "$root/sent"; cp "$root/install.sh" "$root/sent/"; touch "$root/sent/meldbot-server.tgz"
full() { bash "$script" full "$root/sent"; }
reset; echo v1.9.0 > "$root/latest"
expect "a full install of a version in progress" 0 "This version is running" full
same "where the full install came from" "$(cat "$root/installs")" "file://$root/sent 1"
[ ! -e "$folder.old" ] || fail "the old folder was left behind by a full install"
reset; echo new > "$root/broken"
expect "a full install that does not start" 1 "the previous one is back" full
same "the version running after a failed full install" "$(cat "$root/running")" old-server
same "the settings after a failed full install" "$(cat "$folder/.env")" secret
reset; touch "$root/writing"
expect "a full install while agents write" 1 "add --now" full
same "the version running while they write" "$(cat "$root/running")" old-server
rm "$root/writing"; mkdir "$folder/src"
expect "a full install over a copy of the project" 1 "copy of the project" full
expect "a full install of nothing" 1 "no version to install" bash "$script" full "$root/nowhere"
rm -r "$folder/src"

cut() { printf 'meldbot-dev 100 3 %s 0\nshort' "$recipe" | bash "$script" dev; }
expect "a broken connection" 1 "connection broke" cut
unset -f cut
wrong() { echo 'rm -rf /' | bash "$script" dev; }
expect "something else" 1 "not a version sent by" wrong
busy() { (exec 8> "$MELDBOT_LOCK"; flock 8; bash "$script"); }
expect "two updates at once" 1 "another update is running" busy
# The container may leave anything under that name.
reset; echo v1.9.0 > "$root/latest"; mkdir "$root/precious"; touch "$root/precious/file"; ln -s "$root/precious" "$root/request"
expect "a link instead of a request" 0 "up to date" asked
[ -e "$root/precious/file" ] && [ ! -L "$root/request" ] || fail "the link was followed"
same "only a successful full install restarts the preview" "$(cat "$root/restarts")" new
[ ! -e "$root/unexpected" ] || fail "unexpected systemctl command"
echo "All update checks passed."
