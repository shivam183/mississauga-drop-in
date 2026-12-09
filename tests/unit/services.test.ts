/**
 * The schedule and availability services end to end, with the City's API
 * replaced by recorded fixtures and Next's cache functions stubbed out.
 */
import { revalidateTag } from "next/cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheLife } from "next/cache";
import { setActiveNetClient } from "@/lib/activenet";
import { createActiveNetClient } from "@/lib/activenet/client";
import { createThrottle } from "@/lib/activenet/throttle";
import type { Envelope, EventsBody, EventsQuery } from "@/lib/activenet/types";
import { getActivity, getCentreContact } from "@/lib/activity";
import { getAvailability, MAX_AVAILABILITY_IDS } from "@/lib/availability";
import { CENTRES_BY_TYPE } from "@/lib/centres";
import { CENTRES_PER_REQUEST, getAreaSchedule, getSchedule } from "@/lib/schedule";
import { toEnrollState } from "@/models/availability";
import { fixture } from "./fixtures";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));

// 3:00 pm in Toronto on the day the fixtures were captured.
const NOW = new Date("2026-11-14T20:00:00Z");

/** Calendar 3 sessions at centre 290 matching the recorded detail/buttonstatus fixtures. */
function enrollEvents(): Envelope<EventsBody> {
  const envelope = fixture<Envelope<EventsBody>>("events.3.json");
  const template = envelope.body.center_events[0].events[0];
  const at = (id: number, start: string, end: string) => ({
    ...structuredClone(template),
    event_item_id: id,
    start_time: start,
    end_time: end,
  });
  envelope.body.center_events[0].events = [
    at(166860, "2026-11-14 16:30:00", "2026-11-14 18:30:00"), // enroll now (fixture)
    at(164542, "2026-11-14 17:15:00", "2026-11-14 19:15:00"), // full (fixture)
    at(164373, "2026-12-31 08:30:00", "2026-12-31 10:30:00"), // opens later (fixture)
    at(164222, "2026-11-14 11:30:00", "2026-11-14 13:30:00"), // already over
  ];
  envelope.body.center_events[0].total = 4;
  return envelope;
}

const DETAIL: Record<number, string> = {
  166860: "detail.3.open.json",
  164542: "detail.3.full.json",
  164373: "detail.3.open.json",
};
const BUTTON: Record<number, string> = {
  166860: "buttonstatus.3.enroll.json",
  164542: "buttonstatus.3.full.json",
  164373: "buttonstatus.3.opens.json",
};

/** Registered programs, made from the full drop-in fixtures with these fields changed. */
const PROGRAMS: Record<number, Record<string, unknown>> = {
  153735: {
    activity_type: "Registered Program",
    first_date: "2027-01-04",
    last_date: "2027-02-01",
    space_message: "Waiting List registration is open. 2 persons are on waiting list.",
  },
  // Over: ended before NOW.
  153736: {
    activity_type: "Registered Program",
    first_date: "2026-09-01",
    last_date: "2026-10-01",
  },
};
for (const id of Object.keys(PROGRAMS).map(Number)) {
  DETAIL[id] = "detail.3.full.json";
  BUTTON[id] = "buttonstatus.3.full.json";
}

let failing: { calendar?: number; activityId?: number } = {};
const requests: string[] = [];

const fakeFetch = vi.fn<typeof fetch>(async (input, init) => {
  const url = String(input);
  requests.push(url);
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  if (url.endsWith("/multicenter/events")) {
    const query = JSON.parse(String(init?.body)) as EventsQuery;
    if (query.calendar_id === failing.calendar) return json({}, 503);
    const envelope =
      query.calendar_id === 3
        ? enrollEvents()
        : fixture<Envelope<EventsBody>>(`events.${query.calendar_id}.json`);
    envelope.body.center_events = envelope.body.center_events.filter((c) =>
      query.center_ids.includes(c.center_id),
    );
    return json(envelope);
  }
  if (url.includes("/onlinecalendar/filters")) {
    const { calendar_id } = JSON.parse(String(init?.body)) as { calendar_id: string };
    return json(fixture(`filters.${calendar_id}.json`));
  }

  const id = Number(url.match(/\/(\d+)\?/)?.[1]);
  if (id === failing.activityId) return json({}, 500);
  const file = url.includes("/buttonstatus/") ? BUTTON[id] : DETAIL[id];
  if (!file) return json({}, 404);
  const envelope = fixture<{
    headers: unknown;
    body: { detail?: Record<string, unknown>; button_status?: Record<string, unknown> };
  }>(file);
  if (envelope.body.detail) envelope.body.detail.activity_id = id;
  const program = PROGRAMS[id];
  if (program && envelope.body.detail) Object.assign(envelope.body.detail, program);
  if (program && envelope.body.button_status) {
    // As the City answers a full program with a waitlist: "+ Waiting List" to the enroll page.
    envelope.body.button_status.action_link = {
      href: `https://anc.ca.apm.activecommunities.com/activemississauga/activity/search/enroll/${id}?locale=en-US`,
      label: "+ Waiting List",
      type: 4,
    };
  }
  return json(envelope);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  failing = {};
  requests.length = 0;
  fakeFetch.mockClear();
  setActiveNetClient(
    createActiveNetClient({ fetch: fakeFetch, throttle: createThrottle({ minIntervalMs: 0 }) }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  setActiveNetClient();
});

describe("getCentreContact", () => {
  it("reads a centre's address from one of its drop-ins; none for a centre with no sessions", async () => {
    const { sessions } = await getSchedule();
    const dropIn = sessions.find((s) => s.centreId === 290 && s.type === "dropin")!;
    DETAIL[dropIn.activityId] = "detail.1.json";
    const contact = await getCentreContact(290);
    expect(contact?.address).toBeTruthy();
    expect(requests.some((u) => u.includes(`/activity/detail/${dropIn.activityId}?`))).toBe(true);
    expect(await getCentreContact(999_999)).toBeNull();
  });
});

describe("getSchedule", () => {
  it("loads both calendars in batches and merges them", async () => {
    const { sessions, failedCentres } = await getSchedule();
    const batches =
      Math.ceil(CENTRES_BY_TYPE.dropin.length / CENTRES_PER_REQUEST) +
      Math.ceil(CENTRES_BY_TYPE.enroll.length / CENTRES_PER_REQUEST);
    expect(requests.filter((u) => u.endsWith("/multicenter/events"))).toHaveLength(batches);
    expect(failedCentres).toEqual([]);
    expect(new Set(sessions.map((s) => s.type))).toEqual(new Set(["dropin", "enroll"]));
    const starts = sessions.map((s) => s.start);
    expect(starts).toEqual([...starts].sort());
    // Kept until 7 am Toronto time, then refreshed.
    expect(cacheLife).toHaveBeenLastCalledWith(
      expect.objectContaining({ revalidate: expect.any(Number) }),
    );
  });

  it("loads the library list on its own, and both lists for an activity lookup", async () => {
    const library = await getAreaSchedule("library");
    const events = requests.filter((u) => u.endsWith("/multicenter/events"));
    expect(events).toHaveLength(Math.ceil(CENTRES_BY_TYPE.library.length / CENTRES_PER_REQUEST));
    expect(library.sessions.length).toBeGreaterThan(0);
    expect(library.sessions.every((s) => s.type === "library")).toBe(true);
    // Who each is for comes from one filters request, alongside the batches.
    expect(requests.filter((u) => u.includes("/onlinecalendar/filters"))).toHaveLength(1);
    expect(library.sessions.every((s) => s.audience !== null)).toBe(true);

    // A library activity's details find its sessions in the library list.
    const libraryId = library.sessions[0].activityId;
    const activity = await getActivity(libraryId);
    expect(activity?.sessions.length).toBeGreaterThan(0);
    expect(
      activity?.sessions.every((s) => s.activityId === libraryId && s.type === "library"),
    ).toBe(true);
  });

  it("reports the centres of a batch that failed and keeps the rest", async () => {
    failing = { calendar: 3 };
    const { sessions, failedCentres } = await getSchedule();
    expect(failedCentres.map((c) => c.id).sort()).toEqual(
      CENTRES_BY_TYPE.enroll.map((c) => c.id).sort(),
    );
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((s) => s.type === "dropin")).toBe(true);
    // A list with failures is cached briefly, so the failed centres are retried in 15
    // minutes (not every minute: each retry rewrites the whole list to the shared cache).
    expect(cacheLife).toHaveBeenLastCalledWith(expect.objectContaining({ revalidate: 900 }));
  });
});

describe("getAvailability", () => {
  it("returns a status per session, and the right Enroll button for each", async () => {
    const result = await getAvailability([166860, 164542, 164373]);
    expect(result.unknownIds).toEqual([]);
    expect(result.failedIds).toEqual([]);
    const now = "2026-11-14 15:00:00";
    expect(toEnrollState(result.statuses[166860], now).state).toBe("enroll");
    expect(result.statuses[166860].spaces).toEqual({ level: "open", count: 8 });
    expect(toEnrollState(result.statuses[164542], now).state).toBe("full");
    expect(toEnrollState(result.statuses[164373], now)).toMatchObject({
      state: "opens",
      opensAt: "2026-12-30 07:00:00",
    });
    expect(result.statuses[166860].checkedAt).toBe(NOW.toISOString());
  });

  it("a fresh lookup also expires the cached spots, so others don't keep the older count", async () => {
    vi.mocked(revalidateTag).mockClear();
    await getAvailability([166860]);
    expect(revalidateTag).not.toHaveBeenCalled();
    const result = await getAvailability([166860], { fresh: true });
    expect(result.statuses[166860]).toBeDefined();
    expect(revalidateTag).toHaveBeenCalledWith("spots-166860", { expire: 0 });
  });

  it("only looks up upcoming enroll-online sessions", async () => {
    const result = await getAvailability([166860, 164222, 999999]);
    expect(result.unknownIds).toEqual([164222, 999999]);
    expect(Object.keys(result.statuses)).toEqual(["166860"]);
    expect(requests.some((u) => /\/(164222|999999)\?/.test(u))).toBe(false);
  });

  it("programs: a full one with a waitlist; drop-ins and programs that are over are unknown", async () => {
    const result = await getAvailability([153735, 153736, 164542], { programs: true });
    expect(result.unknownIds).toEqual([153736, 164542]);
    expect(result.statuses[153735].waitlist).toBe(2);
    expect(toEnrollState(result.statuses[153735], "2026-11-14 15:00:00")).toEqual({
      state: "waitlist",
      url: expect.stringContaining("/enroll/153735"),
      waiting: 2,
    });
    // No schedule needed: programs aren't in it.
    expect(requests.some((u) => u.endsWith("/multicenter/events"))).toBe(false);
    // The over program's button status is never asked for.
    expect(requests.some((u) => u.includes("/buttonstatus/153736"))).toBe(false);
  });

  it("reports failed lookups without failing the others", async () => {
    failing = { activityId: 164542 };
    const result = await getAvailability([166860, 164542]);
    expect(result.failedIds).toEqual([164542]);
    expect(result.statuses[166860]).toBeDefined();
  });

  it("rejects bad or too many ids before calling the City", async () => {
    await expect(getAvailability([1.5])).rejects.toThrow(RangeError);
    await expect(
      getAvailability(Array.from({ length: MAX_AVAILABILITY_IDS + 1 }, (_, i) => i + 1)),
    ).rejects.toThrow(RangeError);
    expect(fakeFetch).not.toHaveBeenCalled();
  });
});

describe("getActivity (details popup)", () => {
  const detailRequests = () => requests.filter((u) => u.includes("/activity/detail/"));

  it("returns the upcoming sessions and the City's details", async () => {
    const activity = await getActivity(166860);
    expect(activity?.sessions.map((s) => s.activityId)).toEqual([166860]);
    expect(activity?.info).toMatchObject({ name: "Adult Pickleball", ages: "18+" });
    expect(activity?.now).toBe("2026-11-14 15:00:00");
  });

  it("an enroll session reads its info through the spots cache, so the two share one City call", async () => {
    await getActivity(166860);
    expect(cacheLife).toHaveBeenCalledWith("spots");
    expect(cacheLife).not.toHaveBeenCalledWith("info");
    expect(detailRequests()).toHaveLength(1);
  });

  it("never asks the City about ids that aren't upcoming sessions", async () => {
    for (const id of [999999, 164222 /* already over */, 0, -5, Number.NaN, 1.5]) {
      expect(await getActivity(id), String(id)).toBeNull();
    }
    expect(detailRequests()).toEqual([]);
  });

  it("keeps a shared session that's over, while the schedule holds it", async () => {
    const { sessions } = await getAreaSchedule("dropin");
    const over = sessions.find((s) => s.activityId === 164222)!;
    const activity = await getActivity(164222, over.id);
    expect(activity?.sessions.map((s) => s.id)).toEqual([over.id]);
    expect(await getActivity(164222, `${over.id.slice(0, -1)}9`)).toBeNull();
  });

  it("a shared session that's gone needs no City details", async () => {
    const activity = await getActivity(166860, "e166860-202001011000");
    expect(activity?.sessions.length).toBeGreaterThan(0);
    expect(activity?.info).toBeNull();
    expect(detailRequests()).toEqual([]);
  });

  it("can't tell a shared session is gone when the schedule didn't fully load", async () => {
    failing = { calendar: 3 };
    await expect(getActivity(166860, "e166860-202611141630")).rejects.toThrow(/incomplete/);
  });

  it("still shows the sessions when the City's details fail", async () => {
    failing = { activityId: 164373 };
    const activity = await getActivity(164373);
    expect(activity?.sessions).toHaveLength(1);
    expect(activity?.info).toBeNull();
  });
});
