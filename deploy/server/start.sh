#!/bin/sh
# Starts the site behind its firewall rules. Run at every boot (the rules don't survive one):
# compose.yaml's `restart: on-failure` keeps Docker from starting the site by itself first.
# If the rules can't be added, the site stays off and the backup host serves it.
set -eu
cd "$(dirname "$0")"

# At boot, Docker can take a few minutes.
tries=0
until docker info >/dev/null 2>&1 && iptables -n -L DOCKER-USER >/dev/null 2>&1; do
  tries=$((tries + 1))
  [ "$tries" -lt 60 ] || { echo "Docker isn't running: the site was not started." >&2; exit 1; }
  sleep 5
done

COMMIT=$(cat ../../COMMIT 2>/dev/null || echo local)
export COMMIT
docker compose create --no-build # makes the network the rules are for
sh ./firewall.sh
docker compose start
