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
| [`server/compose.yaml`](server/compose.yaml)                 | The site and its Cloudflare Tunnel, on their own network            |
| [`server/firewall.sh`](server/firewall.sh)                   | Keeps both off the private network and the main server's other apps |
| [`failover/worker.ts`](failover/worker.ts), `wrangler.jsonc` | The switch to the backup, and the alert when it happens             |

None of these steps restarts the main server or touches its other containers.

## 1. Start the site on the main server

Get the repository onto the main server, then:

```sh
git rev-parse HEAD > COMMIT
docker build --build-arg COMMIT="$(cat COMMIT)" -t mississauga-drop-in:latest .
```

## 2. Create the tunnel

In Cloudflare, Zero Trust → Networks → Tunnels, create one with a public hostname
of your choice, pointing to `http://web:3000`. Copy `deploy/server/.env.example` to
`deploy/server/.env` and paste in its token. Never commit that file.

## 3. Close off the private network, then start

[`start.sh`](server/start.sh) adds the rules, then starts the site and the tunnel:

```sh
sh deploy/server/start.sh
```

Check it. The first must fail and the second must work:

```sh
docker compose -f deploy/server/compose.yaml exec web wget -T 5 -qO- http://<your router>
docker compose -f deploy/server/compose.yaml exec web wget -T 5 -qO /dev/null https://example.com
```

Have the server run `start.sh` at every boot: the rules don't survive one, and without them the site
doesn't start.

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

- **Merging doesn't update the server.** Pull, build as in step 1, then run `start.sh` again.
- **Update both hosts together**, from the same commit. A page open across a switch reloads itself.
- **The backup is for short outages.** Forkrail's free plan includes 10 GB-hours of function time a
  month, a few hours of traffic. When Vercel is back, change `BACKUP_ORIGIN` to its address.
- **No Vercel Analytics on the main server.** Its script exists only on Vercel and Forkrail.
