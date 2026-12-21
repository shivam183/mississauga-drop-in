/**
 * Serves mississaugadropin.com from the main server, and from the backup host when the main server is down.
 * It also checks the main server every 5 minutes and can send a message when that changes.
 * See deploy/README.md.
 */
export interface Env {
  /** The main server's tunnel address. */
  PRIMARY_ORIGIN: string;
  /** Forkrail or Vercel's own address for the site. */
  BACKUP_ORIGIN: string;
  /** Optional: where to POST a line of text when the main server goes down or comes back (an ntfy topic). */
  ALERT_URL?: string;
  /** Optional: a Cloudflare Access service token, so only this Worker can open the tunnel's address. */
  ACCESS_CLIENT_ID?: string;
  ACCESS_CLIENT_SECRET?: string;
  /** Remembers whether the last check found the main server up. */
  STATE?: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string): Promise<void>;
  };
}

/** A page's headers come in well under a second; the City's API can take many. */
const PAGE_TIMEOUT_MS = 5_000;
const API_TIMEOUT_MS = 35_000;
/** After a failure, go straight to the backup for this long, so visitors don't each wait. */
const SKIP_PRIMARY_MS = 30_000;
/** A static route: up even when the City's site isn't. */
const HEALTH_PATH = "/api/centres";

/** Per Worker instance; each finds out for itself. */
let skipPrimaryUntil = 0;

/** For tests. */
export function resetFailover() {
  skipPrimaryUntil = 0;
}

/** The tunnel or the main server failed, not the app: a gateway error, or Cloudflare's own 520 to 530. */
const isDown = (status: number) =>
  (status >= 502 && status <= 504) || (status >= 520 && status <= 530);

function ask(request: Request, origin: string, extra: Record<string, string> = {}) {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  for (const [name, value] of Object.entries(extra)) headers.set(name, value);
  const to = new URL(url.pathname + url.search, origin);
  return new Request(to, {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    redirect: "manual",
  });
}

function access(env: Env): Record<string, string> {
  return env.ACCESS_CLIENT_ID && env.ACCESS_CLIENT_SECRET
    ? {
        "CF-Access-Client-Id": env.ACCESS_CLIENT_ID,
        "CF-Access-Client-Secret": env.ACCESS_CLIENT_SECRET,
      }
    : {};
}

/** Fetches with a limit on the wait for headers only: a page can stream for longer. */
async function fetchWithin(request: Request, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** The origin's answer as the site's own: says who served it, and redirects stay on the site. */
function answer(response: Response, request: Request, origin: string, servedBy: string): Response {
  const out = new Response(response.body, response);
  out.headers.set("X-Served-By", servedBy);
  const location = out.headers.get("Location");
  if (location) {
    const to = new URL(location, origin);
    if (to.origin === new URL(origin).origin)
      out.headers.set("Location", new URL(to.pathname + to.search + to.hash, request.url).href);
  }
  return out;
}

export async function handle(request: Request, env: Env, now = Date.now()): Promise<Response> {
  const { pathname } = new URL(request.url);
  const backup = async () =>
    answer(await fetch(ask(request, env.BACKUP_ORIGIN)), request, env.BACKUP_ORIGIN, "backup");
  const canRetry = request.method === "GET" || request.method === "HEAD";

  if (canRetry && now < skipPrimaryUntil) return backup();
  try {
    const response = await fetchWithin(
      ask(request, env.PRIMARY_ORIGIN, access(env)),
      pathname.startsWith("/api/") ? API_TIMEOUT_MS : PAGE_TIMEOUT_MS,
    );
    if (canRetry && isDown(response.status))
      throw new Error(`main server answered ${response.status}`);
    // A page the backup served, opened before the main server came back, asks for the backup's files.
    if (canRetry && response.status === 404 && pathname.startsWith("/_next/static/"))
      return backup();
    return answer(response, request, env.PRIMARY_ORIGIN, "primary");
  } catch (error) {
    if (!canRetry) throw error;
    console.warn("Using the backup:", error instanceof Error ? error.message : error);
    skipPrimaryUntil = now + SKIP_PRIMARY_MS;
    return backup();
  }
}

/** Is the main server up? Asks twice, so one dropped request isn't an outage. */
async function primaryIsUp(env: Env): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const url = new URL(HEALTH_PATH, env.PRIMARY_ORIGIN);
      const response = await fetchWithin(
        new Request(url, { headers: access(env) }),
        PAGE_TIMEOUT_MS,
      );
      if (response.ok) return true;
    } catch {
      // Ask again.
    }
  }
  return false;
}

/** Sends a message when the main server goes down or comes back, once each. */
export async function check(env: Env): Promise<void> {
  if (!env.STATE) return;
  const state = (await primaryIsUp(env)) ? "up" : "down";
  const before = (await env.STATE.get("primary")) ?? "up";
  if (state === before) return;
  if (env.ALERT_URL) {
    const sent = await fetch(env.ALERT_URL, {
      method: "POST",
      body:
        state === "down"
          ? "mississaugadropin.com: the main server is down. Visitors are on the backup, which has a monthly limit."
          : "mississaugadropin.com: the main server is back.",
    });
    // Not saved, so the next check tries again.
    if (!sent.ok) throw new Error(`Alert not sent: ${sent.status}`);
  }
  await env.STATE.put("primary", state);
}

const worker = {
  fetch: (request: Request, env: Env) => handle(request, env),
  scheduled: (_event: unknown, env: Env) => check(env),
};
export default worker;
