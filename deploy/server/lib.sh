# Shared by start.sh and update.sh, which run it from this folder.
IMAGE=${IMAGE:-ghcr.io/shivam183/mississauga-drop-in:latest}
STATE=state
mkdir -p "$STATE/proxy"

# One at a time. $1: how many seconds to wait for the other to finish.
lock() {
  exec 9>"$STATE/lock"
  flock -w "$1" 9
}

active() { cat "$STATE/active" 2>/dev/null || echo a; }
other() { [ "$1" = a ] && echo b || echo a; }
image_id() { docker image inspect -f '{{.Id}}' "$1" 2>/dev/null; }
commit() { docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$1" | cut -c1-7; }
# Deletes a slot's image, unless it's also the newest one or a container still uses it.
remove_image() {
  gone=$(image_id "mississauga-drop-in:$1") || return 0
  [ "$gone" != "$(image_id "$IMAGE")" ] || return 0
  # The slot's name first: Docker won't delete an image by its id while it has two names.
  docker rmi "mississauga-drop-in:$1" >/dev/null 2>&1 || return 0
  docker rmi "$gone" >/dev/null 2>&1 || true # its other name, from the registry
}
log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*"; }

# Tells you, if there's a notify.sh here (git-ignored). It gets the message as $1.
notify() {
  log "$1"
  [ ! -f notify.sh ] || sh ./notify.sh "$1" >/dev/null 2>&1 || log "notify.sh failed"
}

# Writes the proxy's settings. $1: the slot that serves. $2, optional: the one that served
# before, for the scripts and styles that pages opened before the update still ask for.
write_proxy() {
  {
    cat <<CADDY
{
	auto_https off
	persist_config off
	servers {
		trusted_proxies static private_ranges
	}
}
:8080 {
	handle /_next/static/* {
		reverse_proxy web-$1:3000 {
			lb_try_duration 10s
CADDY
    [ -z "${2:-}" ] || cat <<CADDY
			@gone status 404
			handle_response @gone {
				reverse_proxy web-$2:3000
			}
CADDY
    cat <<CADDY
		}
	}
	handle {
		reverse_proxy web-$1:3000 {
			lb_try_duration 10s
		}
	}
}
CADDY
  } >"$STATE/proxy/Caddyfile.new"
  mv "$STATE/proxy/Caddyfile.new" "$STATE/proxy/Caddyfile"
}

# Requests in progress finish on the old settings; if the new ones are wrong, the old ones stay.
reload_proxy() { docker compose exec -T proxy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1; }
