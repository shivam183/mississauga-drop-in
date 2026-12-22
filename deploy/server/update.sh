#!/bin/sh
# Installs the newest version of the site without downtime. Run it every few minutes.
# The new version starts beside the old one, has to serve the main pages (which also fills its
# cache), and only then gets the visitors. If it can't, the old one never stops serving.
set -eu
cd "$(dirname "$0")"
. ./lib.sh
KEEP_OLD=${KEEP_OLD:-600} # seconds the old version stays, for pages that are still open
lock 0 || exit 0          # one is still running

old=$(active)
new=$(other "$old")

running() { [ -n "$(docker compose ps -q --status running "$1" 2>/dev/null)" ]; }
firewalled() {
  iptables -C DOCKER-USER -i br-dropin -j DROPIN-SITE 2>/dev/null &&
    iptables -C INPUT -i br-dropin -j DROP 2>/dev/null
}

# Starting the site is start.sh's job, and if you stopped it, it stays stopped.
running "web-$old" && running proxy || exit 0
firewalled || { log "The firewall rules are missing: not updating. Run start.sh."; exit 1; }

# Remove the version before this one, once its time is up.
if [ -f "$STATE/retire-after" ] && [ "$(date +%s)" -ge "$(cat "$STATE/retire-after")" ]; then
  write_proxy "$old"
  reload_proxy
  docker compose stop "web-$new" >/dev/null 2>&1
  docker compose rm -f "web-$new" >/dev/null 2>&1
  remove_image "$new"
  rm "$STATE/retire-after"
  log "Stopped the previous version and deleted its image."
fi

if [ "${PULL:-yes}" = yes ]; then
  if docker pull -q "$IMAGE" >/dev/null 2>&1; then
    rm -f "$STATE/failed-pulls"
  else
    failed=$(($(cat "$STATE/failed-pulls" 2>/dev/null || echo 0) + 1))
    echo "$failed" >"$STATE/failed-pulls"
    [ "$failed" -ne 36 ] || notify "The site can't check for updates (36 tries). The current version is still up."
    exit 0
  fi
fi

id=$(image_id "$IMAGE")
[ "$id" != "$(image_id "mississauga-drop-in:$old")" ] || exit 0
[ "$id" != "$(cat "$STATE/rejected" 2>/dev/null)" ] || exit 0
version=$(commit "$IMAGE")
log "Trying $version in web-$new."

before=$(image_id "mississauga-drop-in:$new" || true)
docker tag "$IMAGE" "mississauga-drop-in:$new"

reject() {
  docker compose logs --tail 20 "web-$new" 2>&1 || true
  docker compose stop "web-$new" >/dev/null 2>&1 || true
  docker compose rm -f "web-$new" >/dev/null 2>&1 || true
  echo "$id" >"$STATE/rejected"
  notify "Update $version was not installed: $1. The site is still up, on $(commit "mississauga-drop-in:$old")."
  exit 1
}

page() { docker compose exec -T "$1" wget -T 60 -qO- "http://127.0.0.1:3000$2" 2>/dev/null; }

# The page loads, and lists sessions if the current version's does (the City's site may be down).
page_ok() {
  html=$(page "web-$new" "$1") || return 1
  case $html in *"<article"*) return 0 ;; esac
  case $(page "web-$old" "$1") in *"<article"*) return 1 ;; esac
}

# The version before might still be up for open pages: this one takes its place.
rm -f "$STATE/retire-after"
write_proxy "$old"
reload_proxy
docker compose up -d --no-deps --no-build --force-recreate "web-$new" >/dev/null 2>&1 || reject "it didn't start"

tries=0
until page "web-$new" /api/centres >/dev/null; do
  tries=$((tries + 1))
  [ "$tries" -lt 30 ] || reject "it didn't answer"
  sleep 2
done
for path in / /library /registered; do
  tries=0
  until page_ok "$path"; do
    tries=$((tries + 1))
    [ "$tries" -lt 3 ] || reject "$path didn't load"
    sleep 10
  done
done

write_proxy "$new" "$old"
if ! reload_proxy || ! docker compose exec -T proxy wget -T 10 -qO /dev/null http://127.0.0.1:8080/; then
  write_proxy "$old"
  reload_proxy || true
  reject "the proxy couldn't switch to it"
fi
echo "$new" >"$STATE/active"
echo $(($(date +%s) + KEEP_OLD)) >"$STATE/retire-after"
rm -f "$STATE/rejected"
[ -z "$before" ] || docker rmi "$before" >/dev/null 2>&1 || true # two versions old
notify "The site was updated to $version."
