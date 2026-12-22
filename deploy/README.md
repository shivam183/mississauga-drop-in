# Hosting on your own server, with a backup

The site runs in Docker on your own server. A Cloudflare Worker in front serves it from there, and from a
second host (Forkrail or Vercel) when the main server can't be reached.

```
Visitors ──► Cloudflare Worker ──► tunnel ──► main server    (normal)
                              └──► Forkrail or Vercel        (when the main server fails)
```

| File                                                         | What it does                                                        |
| ------------------------------------------------------------ | ------------------------------------------------------------------- |
| [`Dockerfile`](../Dockerfile)                                | The site as one small server                                        |
| [`server/compose.yaml`](server/compose.yaml)                 | The site, a proxy and a Cloudflare Tunnel, on their own network     |
| [`server/firewall.sh`](server/firewall.sh)                   | Keeps both off the private network and the main server's other apps |
| [`server/update.sh`](server/update.sh)                       | Installs new versions without downtime                              |
| [`failover/worker.ts`](failover/worker.ts), `wrangler.jsonc` | The switch to the backup, and the alert when it happens             |

None of these steps restarts the main server or touches its other containers.

## 1. Get the files

Put this folder (`deploy`) on the main server. The site's image comes from GitHub's registry, where
[`image.yml`](../.github/workflows/image.yml) publishes one for every merge to `main`. The package has
to be public, or the server signed in to `ghcr.io`.

To build it yourself instead: `docker build -t my-site .`, then put `IMAGE=my-site PULL=no` in front of
the commands below.

## 2. Create the tunnel

In Cloudflare, Zero Trust → Networks → Tunnels, create one with a public hostname of your choice,
pointing to `http://proxy:8080`. Copy `deploy/server/.env.example` to `deploy/server/.env` and paste in
its token. Never commit that file.

## 3. Start it, closed off from the private network

[`start.sh`](server/start.sh) adds the firewall rules, then starts the site, the proxy and the tunnel:

```sh
sh deploy/server/start.sh
```

Check it. The first must fail and the second must work:

```sh
docker compose -f deploy/server/compose.yaml exec proxy wget -T 5 -qO- http://<your router>
docker compose -f deploy/server/compose.yaml exec proxy wget -T 5 -qO /dev/null https://example.com
```

Have the server run `start.sh` at every boot: the rules don't survive one, and without them the site
doesn't start.

## Updates, without downtime

Have the server run [`update.sh`](server/update.sh) every 5 minutes, as root. When there's a new image, it:

1. starts it beside the version that's serving, in the free one of `web-a` and `web-b`;
2. loads the main pages from it, which also fills its cache. They have to load, and list sessions if the
   current version's do;
3. points the proxy at it. Requests in progress finish on the old version;
4. keeps the old version for 10 minutes, for pages that are still open, then removes it and its image.

If a step fails, the old version keeps serving, and that image isn't tried again. To try it again,
delete `deploy/server/state/rejected`. To go back to an older version, revert the merge on GitHub.

To get a message about each update, add `deploy/server/notify.sh` (git-ignored). It gets the text as `$1`.

Updates replace only the site. Changes to this folder (the scripts, the firewall, the proxy, the tunnel)
are copied over by hand, so a merge can't change what runs on the server itself.

## 4. Try the Worker at its test address

```sh
cd deploy/failover
npx wrangler kv namespace create STATE   # add the id it prints to wrangler.jsonc
npx wrangler secret put PRIMARY_ORIGIN   # the tunnel's address, https://...
npx wrangler secret put ALERT_URL        # an ntfy topic, such as https://ntfy.sh/<something long and random>
npx wrangler deploy
```

It answers at a `workers.dev` address. `X-Served-By` says `primary` or `backup`. Stop the tunnel
container, and only that one, to see it switch.

To let only the Worker open the tunnel's address, protect it with a Cloudflare Access service
token and set `ACCESS_CLIENT_ID` and `ACCESS_CLIENT_SECRET` the same way.

## 5. Move the site

Add the route to `wrangler.jsonc` and deploy again. The DNS record must be proxied (orange cloud).

```jsonc
"routes": [{ "pattern": "mississaugadropin.com/*", "zone_name": "mississaugadropin.com" }]
```

To go back, remove the route.

## Keeping it running

- **Update both hosts together**, from the same commit. A page open across a switch reloads itself.
- **The backup is for short outages.** Forkrail's free plan includes 10 GB-hours of function time a
  month, a few hours of traffic. When Vercel is back, change `BACKUP_ORIGIN` to its address.
- **No Vercel Analytics on the main server.** Its script exists only on Vercel and Forkrail.
