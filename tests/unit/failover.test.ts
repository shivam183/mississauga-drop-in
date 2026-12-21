import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { check, handle, resetFailover, type Env } from "../../deploy/failover/worker";

const PRIMARY = "https://primary.example.com";
const BACKUP = "https://backup.example.com";
const env: Env = { PRIMARY_ORIGIN: PRIMARY, BACKUP_ORIGIN: BACKUP };
const get = (path = "/", init?: RequestInit) => new Request(`https://site.example${path}`, init);

type Reply = () => Response | Promise<Response>;
let primary: Reply;
let backup: Reply;
let alert: Reply;
let asked: Request[];

beforeEach(() => {
  resetFailover();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  primary = () => new Response("primary");
  backup = () => new Response("backup");
  alert = () => new Response("ok");
  asked = [];
  vi.stubGlobal("fetch", (input: Request | string, init?: RequestInit) => {
    const request = new Request(input, init);
    asked.push(request);
    const { origin } = new URL(request.url);
    const reply = Promise.resolve().then(
      origin === PRIMARY ? primary : origin === BACKUP ? backup : alert,
    );
    return new Promise((resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("timed out")));
      reply.then(resolve, reject);
    });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const from = async (request: Request, at?: number) => {
  const response = await handle(request, env, at);
  return [response.headers.get("X-Served-By"), await response.text()];
};

describe("failover", () => {
  it("serves from the PRIMARY, with the path and query", async () => {
    expect(await from(get("/library?q=lego"))).toEqual(["primary", "primary"]);
    expect(asked.map((r) => r.url)).toEqual([`${PRIMARY}/library?q=lego`]);
  });

  it("uses the backup when the tunnel fails or can't be reached", async () => {
    for (const status of [502, 503, 504, 522, 530]) {
      resetFailover();
      primary = () => new Response("bad", { status });
      expect(await from(get())).toEqual(["backup", "backup"]);
    }
    resetFailover();
    primary = () => Promise.reject(new Error("no connection"));
    expect(await from(get())).toEqual(["backup", "backup"]);
  });

  it("uses the backup when a page takes over 5 seconds, but waits longer for the API", async () => {
    vi.useFakeTimers();
    primary = () =>
      new Promise((resolve) => setTimeout(() => resolve(new Response("slow")), 20_000));
    const page = from(get("/"));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await page).toEqual(["backup", "backup"]);

    resetFailover();
    const api = from(get("/api/availability?ids=1"));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await api).toEqual(["primary", "slow"]);
  });

  it("skips the main server for 30 seconds after a failure, then tries it again", async () => {
    primary = () => new Response("bad", { status: 502 });
    await from(get(), 0);
    primary = () => new Response("primary");
    asked = [];
    expect(await from(get(), 29_000)).toEqual(["backup", "backup"]);
    expect(asked).toHaveLength(1);
    expect(await from(get(), 30_000)).toEqual(["primary", "primary"]);
  });

  it("leaves the app's own errors alone", async () => {
    for (const status of [404, 500]) {
      primary = () => new Response("app", { status });
      expect(await from(get("/nope"))).toEqual(["primary", "app"]);
    }
  });

  it("gets a script the main server doesn't have from the backup, without giving up on the main server", async () => {
    primary = () => new Response("missing", { status: 404 });
    expect(await from(get("/_next/static/chunks/old.js"))).toEqual(["backup", "backup"]);
    primary = () => new Response("primary");
    expect(await from(get())).toEqual(["primary", "primary"]);
  });

  it("keeps redirects on the site", async () => {
    primary = () =>
      new Response(null, { status: 308, headers: { Location: `${PRIMARY}/swim?a=1` } });
    const response = await handle(get("/Swim"), env);
    expect(response.headers.get("Location")).toBe("https://site.example/swim?a=1");
    primary = () =>
      new Response(null, { status: 302, headers: { Location: "https://city.example/x" } });
    expect((await handle(get("/x"), env)).headers.get("Location")).toBe("https://city.example/x");
  });

  it("sends the Access token to the main server only", async () => {
    primary = () => new Response("bad", { status: 502 });
    await handle(get(), { ...env, ACCESS_CLIENT_ID: "id", ACCESS_CLIENT_SECRET: "secret" });
    expect(asked.map((r) => r.headers.get("CF-Access-Client-Secret"))).toEqual(["secret", null]);
  });
});

describe("server check", () => {
  const store = () => {
    const values = new Map<string, string>();
    return {
      get: async (key: string) => values.get(key) ?? null,
      put: async (key: string, value: string) => void values.set(key, value),
    };
  };
  const alerts = () => asked.filter((r) => r.url === "https://alerts.example/topic");

  it("sends one message when the main server goes down and one when it's back", async () => {
    const checked = { ...env, ALERT_URL: "https://alerts.example/topic", STATE: store() };
    await check(checked);
    expect(alerts()).toHaveLength(0);
    primary = () => new Response("bad", { status: 530 });
    await check(checked);
    await check(checked);
    expect(alerts()).toHaveLength(1);
    expect(await alerts()[0].text()).toContain("is down");
    primary = () => new Response("ok");
    await check(checked);
    expect(alerts()).toHaveLength(2);
  });

  it("asks twice before calling it down", async () => {
    let calls = 0;
    primary = () => new Response("", { status: ++calls === 1 ? 502 : 200 });
    await check({ ...env, ALERT_URL: "https://alerts.example/topic", STATE: store() });
    expect(alerts()).toHaveLength(0);
  });

  it("tries again next time when the message can't be sent", async () => {
    const checked = { ...env, ALERT_URL: "https://alerts.example/topic", STATE: store() };
    primary = () => new Response("bad", { status: 530 });
    alert = () => new Response("no", { status: 500 });
    await expect(check(checked)).rejects.toThrow("Alert not sent");
    alert = () => new Response("ok");
    await check(checked);
    expect(alerts()).toHaveLength(2);
  });
});
