#!/bin/sh
# Keeps the site's containers off the private network and the server itself: they can reach each
# other and the internet, nothing else. Run as root after Docker starts, and again at every boot.
# Running it twice changes nothing.
#
#   sh firewall.sh          add the rules
#   sh firewall.sh remove   take them out
set -eu

BRIDGE=br-dropin
CHAIN=DROPIN-SITE

command -v iptables >/dev/null || { echo "iptables not found" >&2; exit 1; }

unhook() {
  while iptables -D DOCKER-USER -i "$BRIDGE" -j "$CHAIN" 2>/dev/null; do :; done
  while iptables -D INPUT -i "$BRIDGE" -j DROP 2>/dev/null; do :; done
}

if [ "${1:-}" = remove ]; then
  unhook
  iptables -F "$CHAIN" 2>/dev/null || true
  iptables -X "$CHAIN" 2>/dev/null || true
  echo "Removed."
  exit 0
fi

iptables -n -L DOCKER-USER >/dev/null 2>&1 || { echo "No DOCKER-USER chain: is Docker running?" >&2; exit 1; }

iptables -N "$CHAIN" 2>/dev/null || iptables -F "$CHAIN"
iptables -A "$CHAIN" -o "$BRIDGE" -j RETURN # each other
for net in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 100.64.0.0/10 169.254.0.0/16; do
  iptables -A "$CHAIN" -d "$net" -j DROP
done
iptables -A "$CHAIN" -j RETURN # the internet

unhook
iptables -I DOCKER-USER -i "$BRIDGE" -j "$CHAIN" # other containers and the private network
iptables -I INPUT -i "$BRIDGE" -j DROP           # the server's own services
echo "The site's containers can reach only each other and the internet."
