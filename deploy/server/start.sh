#!/bin/sh
# Starts the site behind its firewall rules. Run at every boot (the rules don't survive one):
# compose.yaml's `restart: on-failure` keeps Docker from starting the site by itself first.
# If the rules can't be added, the site stays off and the backup host serves it.
set -eu
cd "$(dirname "$0")"
. ./lib.sh
lock 600

# At boot, Docker can take a few minutes.
tries=0
until docker info >/dev/null 2>&1 && iptables -n -L DOCKER-USER >/dev/null 2>&1; do
  tries=$((tries + 1))
  [ "$tries" -lt 60 ] || { echo "Docker isn't running: the site was not started." >&2; exit 1; }
  sleep 5
done

slot=$(active)
if ! image_id "mississauga-drop-in:$slot" >/dev/null; then # the first time
  image_id "$IMAGE" >/dev/null || docker pull "$IMAGE"
  docker tag "$IMAGE" "mississauga-drop-in:$slot"
fi
echo "$slot" >"$STATE/active"
rm -f "$STATE/retire-after"
write_proxy "$slot"

docker compose create --no-build "web-$slot" proxy tunnel # makes the network the rules are for
sh ./firewall.sh
docker compose start "web-$slot" proxy tunnel
