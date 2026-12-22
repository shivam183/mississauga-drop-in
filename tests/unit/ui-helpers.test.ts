import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addDays,
  displayTitle,
  formatCheckedAt,
  listOr,
  formatDate,
  formatDateTime,
  formatShortDateTime,
  formatDayHeading,
  formatTimeRange,
  shareWhen,
  shortRoom,
  startsLabel,
  weekendOf,
} from "@/lib/format";
import {
  activeFilterCount,
  EMPTY_SEARCH,
  hrefWith,
  MAX_COLLAPSED,
  MAX_LIMIT,
  PAGE_SIZE,
  parseSearchParams,
  toFilters,
  toQueryString,
  withCollapsed,
  withDefaults,
} from "@/lib/params";
import { ALL_CENTRES, centreBySlug, centrePath, centreSlug } from "@/lib/centres";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";
import { ACTIVITIES, activityBySlug, activityFor, iconFor, iconTint } from "@/models/activities";

describe("iconTint", () => {
  it("gives each activity family its colour, and none to the rest", () => {
    expect(iconTint(iconFor("Adult Lane Swim"))).toBe("water");
    expect(iconTint(iconFor("Public Skating"))).toBe("ice");
    expect(iconTint(iconFor("Drop In Adult Pickleball"))).toBe("racquet");
    expect(iconTint(iconFor("Basketball 16+"))).toBe("ball");
    expect(iconTint(iconFor("Gentle Yoga"))).toBe("fitness");
    expect(iconTint(iconFor("Winter Break Camp"))).toBe("camp");
    expect(iconTint(iconFor("Family Storytime"))).toBe("camp");
    expect(iconTint(iconFor("Family LEGO"))).toBe("ball");
    expect(iconTint(iconFor("Euchre"))).toBeUndefined();
    expect(iconFor("Your Cup of Tea: Unpacking the Global Products We Consume", "library")).toBe(
      "📚",
    );
    expect(iconFor("Your Cup of Tea: Unpacking the Global Products We Consume")).toBeUndefined();
    expect(iconTint(undefined)).toBeUndefined();
  });
});

describe("format", () => {
  it("formats time ranges", () => {
    expect(formatTimeRange("2026-11-14 19:00:00", "2026-11-14 21:00:00")).toBe("7:00 PM – 9:00 PM");
    expect(formatTimeRange("2026-11-14 19:30:00", "2026-11-14 21:00:00")).toBe("7:30 PM – 9:00 PM");
    expect(formatTimeRange("2026-11-14 11:30:00", "2026-11-14 13:00:00")).toBe(
      "11:30 AM – 1:00 PM",
    );
    expect(formatTimeRange("2026-11-14 10:00:00", "2026-11-14 12:00:00")).toBe(
      "10:00 AM – 12:00 PM",
    );
    expect(formatTimeRange("2026-11-14 00:15:00", "2026-11-14 12:00:00")).toBe(
      "12:15 AM – 12:00 PM",
    );
  });

  it("gives shared text the date, never Today", () => {
    // Read the next day, "Today" would point at the wrong day.
    expect(shareWhen("2026-11-16 07:45:00", "2026-11-16 09:45:00")).toBe(
      "Mon Nov 16, 7:45 AM – 9:45 AM",
    );
  });

  it("formats dates and day headings", () => {
    expect(formatDate("2026-11-14")).toBe("Sat Nov 14");
    expect(formatDayHeading("2026-11-14", "2026-11-14")).toBe("Today · Sat Nov 14");
    expect(formatDayHeading("2026-11-15", "2026-11-14")).toBe("Tomorrow · Sun Nov 15");
    expect(formatDayHeading("2026-11-16", "2026-11-14")).toBe("Mon Nov 16");
    expect(formatDateTime("2026-12-30 07:00:00")).toBe("Wed Dec 30, 7:00 AM");
    expect(formatShortDateTime("2026-12-30 07:00:00")).toBe("Dec 30, 7:00 AM");
    expect(formatShortDateTime("2026-12-30 19:30:00")).toBe("Dec 30, 7:30 PM");
  });

  it("labels sessions that are on now or start within the hour", () => {
    const now = "2026-11-14 18:30:00";
    const label = (start: string, end: string, at = now) => startsLabel(start, end, at);
    expect(label("2026-11-14 18:00:00", "2026-11-14 19:00:00")).toEqual({
      text: "On now",
      tone: "now",
    });
    // Just started for its first 10 minutes.
    expect(label("2026-11-14 18:20:00", "2026-11-14 19:00:00")?.text).toBe("Just started");
    expect(label("2026-11-14 18:19:00", "2026-11-14 19:00:00")?.text).toBe("On now");
    expect(label("2026-11-14 18:35:00", "2026-11-14 19:00:00")).toEqual({
      text: "Starts in 5 min",
      tone: "soon",
    });
    expect(label("2026-11-14 18:45:00", "2026-11-14 19:00:00")?.tone).toBe("soon");
    expect(label("2026-11-14 18:46:00", "2026-11-14 19:00:00")?.tone).toBe("later");
    expect(label("2026-11-14 19:30:00", "2026-11-14 20:00:00")).toEqual({
      text: "Starts in 60 min",
      tone: "later",
    });
    expect(label("2026-11-14 19:31:00", "2026-11-14 20:00:00")).toBeNull();
    expect(label("2026-11-14 17:00:00", "2026-11-14 18:30:00")).toBeNull();
    // Across midnight.
    expect(label("2026-11-15 00:10:00", "2026-11-15 01:00:00", "2026-11-14 23:50:00")?.text).toBe(
      "Starts in 20 min",
    );
  });

  it("shortens a room list only when one entry covers the rest", () => {
    expect(shortRoom("Gym A, Gym A,B, Gym B")).toBe("Gym A,B");
    expect(
      shortRoom(
        "Petrescue Hall 1, Petrescue Hall 1,2,3, Petrescue Hall 2, Petrescue Hall 2,3, Petrescue Hall 3",
      ),
    ).toBe("Petrescue Hall 1,2,3");
    expect(shortRoom("Harold Kennedy (A,B), Harold Kennedy A (S), Harold Kennedy B (N)")).toBe(
      "Harold Kennedy (A,B)",
    );
    expect(shortRoom("Senior Rm, Youth Rm, Youth/Senior Rm")).toBe("Youth/Senior Rm");
    for (const room of [
      "Gym A, Gym B",
      "Dome - Field 2, Dome - Field 3",
      "Gym A, Gym Applewood Heights, Gym B",
      "Multi-Purpose N, Multi-Purpose Rm, Multi-Purpose S",
      "Gym 2,3 (Full Court)",
      "Arena - Rink",
    ])
      expect(shortRoom(room)).toBe(room);
  });

  it("does date arithmetic across months", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    // 2026-11-23 is a Monday.
    expect(weekendOf("2026-11-23")).toEqual(["2026-11-28", "2026-11-29"]);
    expect(weekendOf("2026-11-28")).toEqual(["2026-11-28", "2026-11-29"]);
    expect(weekendOf("2026-11-29")).toEqual(["2026-11-29", "2026-11-29"]);
    expect(weekendOf("2026-12-31")).toEqual(["2027-01-02", "2027-01-03"]);
  });

  it("formats when a count was checked, in Toronto time", () => {
    expect(formatCheckedAt("2026-11-14T20:42:00Z")).toBe("3:42 PM");
    expect(listOr([])).toBe("");
    expect(listOr(["fewer words"])).toBe("fewer words");
    expect(listOr(["fewer words", "another day"])).toBe("fewer words or another day");
    expect(listOr(["a", "b", "c"])).toBe("a, b or c");
  });

  it("drops the 'Drop In' prefix from titles", () => {
    expect(displayTitle("Drop In Adult Pickleball")).toBe("Adult Pickleball");
    expect(displayTitle("Drop-In Zumba®")).toBe("Zumba®");
    expect(displayTitle("Adult Leisure Swim")).toBe("Adult Leisure Swim");
  });
});

describe("params", () => {
  it("reads a shared session id, and any change leaves it", () => {
    const state = parseSearchParams({ session: "e164373-202611160745" });
    expect(state.session).toBe("e164373-202611160745");
    expect(toFilters(state).sessionId).toBe("e164373-202611160745");
    expect(toQueryString(state)).toBe("?session=e164373-202611160745");
    expect(hrefWith("/", state, { q: "swim" })).toBe("/?q=swim");
    for (const bad of ["x1-202611160745", "e1-2026", "e1-202611160745x", "../etc"]) {
      expect(parseSearchParams({ session: bad }).session).toBeNull();
    }
  });

  it("reads an age of 1 to 99, like /registered; anything else is all ages", () => {
    expect(parseSearchParams({ age: "6" }).age).toBe(6);
    expect(toQueryString(parseSearchParams({ age: "6" }))).toBe("?age=6");
    for (const bad of ["0", "100", "6.5", "teen", "-1"])
      expect(parseSearchParams({ age: bad }).age).toBeNull();
  });

  it("reads library sessions, types and libraries", () => {
    const state = parseSearchParams({
      session: "l163165-202611281030",
      type: "library",
      centre: "Burnhamthorpe Library",
    });
    expect(state.session).toBe("l163165-202611281030");
    expect(state.type).toBe("library");
    expect(state.centreIds).toEqual([291]);
  });

  it("parses valid params", () => {
    const state = parseSearchParams({
      q: "  pickle   ball ",
      type: "enroll",
      centre: ["290", "119,999999"],
      from: "2026-11-20",
      to: "2026-11-16",
      time: "evening,bogus,morning",
      age: "6",
      limit: "100",
    });
    expect(state).toEqual({
      q: "pickle ball",
      type: "enroll",
      centreIds: [119, 290],
      from: "2026-11-16",
      to: "2026-11-20",
      times: ["morning", "evening"],
      age: 6,
      limit: 4 * PAGE_SIZE, // rounded up to whole pages
      session: null,
      collapsed: [],
      onNow: false,
    });
  });

  it("opens the on-now row from the URL; any other change closes it", () => {
    const state = parseSearchParams({ q: "swim", onnow: "1" });
    expect(state.onNow).toBe(true);
    expect(parseSearchParams({ onnow: "yes" }).onNow).toBe(false);
    expect(toQueryString(state)).toBe("?q=swim&onnow=1");
    expect(hrefWith("/", state, { q: "yoga" })).toBe("/?q=yoga");
    expect(hrefWith("/", state, { onNow: false })).toBe("/?q=swim");
    // Collapsing a day leaves it open.
    expect(withCollapsed("/?onnow=1", "2026-11-17", true)).toBe("/?collapsed=2026-11-17&onnow=1");
  });

  it("reads collapsed days: valid dates only, sorted, at most MAX_COLLAPSED", () => {
    const state = parseSearchParams({
      collapsed: "2026-11-17,bogus,2026-11-16,2026-02-30,2026-11-17",
      limit: "60",
    });
    expect(state.collapsed).toEqual(["2026-11-16", "2026-11-17"]);
    expect(toQueryString(state)).toBe("?limit=60&collapsed=2026-11-16%2C2026-11-17");
    const many = Array.from({ length: 20 }, (_, i) => addDays("2026-11-01", i));
    expect(parseSearchParams({ collapsed: many.join(",") }).collapsed).toEqual(
      many.slice(0, MAX_COLLAPSED),
    );
    // Any change opens every day again; Show more keeps them by passing them on.
    expect(hrefWith("/", state, { q: "swim" })).toBe("/?q=swim");
    expect(hrefWith("/", state, { limit: 90, collapsed: state.collapsed })).toBe(
      "/?limit=90&collapsed=2026-11-16%2C2026-11-17",
    );
  });

  it("reads the filter form's day picker", () => {
    expect(parseSearchParams({ day: "2026-11-16" })).toMatchObject({
      from: "2026-11-16",
      to: "2026-11-16",
    });
    // A day overrides a range; "any" clears it; "keep" keeps it.
    const range = { from: "2026-11-16", to: "2026-11-20" };
    expect(parseSearchParams({ ...range, day: "2026-11-18" })).toMatchObject({
      from: "2026-11-18",
      to: "2026-11-18",
    });
    expect(parseSearchParams({ ...range, day: "any" })).toMatchObject({ from: null, to: null });
    expect(parseSearchParams({ ...range, day: "keep" })).toMatchObject(range);
  });

  it("accepts a centre by name, as the type-ahead sends it", () => {
    expect(parseSearchParams({ centre: "burnhamthorpe  community centre " }).centreIds).toEqual([
      290,
    ]);
    expect(parseSearchParams({ centre: "Burnham" }).centreIds).toEqual([]);
  });

  it("ignores invalid values", () => {
    expect(
      parseSearchParams({
        type: "x",
        centre: "abc",
        from: "2026-02-30",
        time: "noon",
        limit: "-5",
      }),
    ).toEqual(EMPTY_SEARCH);
    expect(parseSearchParams({ limit: "99999" }).limit).toBe(MAX_LIMIT);
    expect(parseSearchParams({ q: "x".repeat(500) }).q).toHaveLength(100);
  });

  it("round-trips through the query string and leaves out defaults", () => {
    expect(toQueryString(EMPTY_SEARCH)).toBe("");
    const state = parseSearchParams({ q: "swim", centre: "290", time: "morning" });
    expect(toQueryString(state)).toBe("?q=swim&centre=290&time=morning");
    expect(
      parseSearchParams(Object.fromEntries(new URLSearchParams(toQueryString(state)))),
    ).toEqual(state);
  });

  it("builds links that change one thing and reset the result count", () => {
    const state = { ...EMPTY_SEARCH, q: "swim", limit: 2 * PAGE_SIZE };
    expect(hrefWith("/", state, { type: "dropin" })).toBe("/?q=swim&type=dropin");
    expect(hrefWith("/", state, { limit: state.limit + PAGE_SIZE })).toBe(
      `/?q=swim&limit=${3 * PAGE_SIZE}`,
    );
  });

  it("converts to model filters and counts extra filters", () => {
    const state = parseSearchParams({ centre: "290", time: "morning", from: "2026-11-16" });
    expect(toFilters(state)).toMatchObject({
      centreIds: [290],
      timesOfDay: ["morning"],
      from: "2026-11-16",
    });
    expect(activeFilterCount(state)).toBe(3);
    expect(activeFilterCount(EMPTY_SEARCH)).toBe(0);
    // Each centre and each time of day counts; a day range counts once.
    const many = parseSearchParams({
      centre: "290,119,248,261",
      time: "morning,evening",
      from: "2026-11-16",
      to: "2026-11-20",
    });
    expect(activeFilterCount(many)).toBe(7);
    expect(activeFilterCount(parseSearchParams({ type: "dropin" }))).toBe(1);
  });
});

describe("rate limit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });
  afterEach(() => vi.useRealTimers());

  it("allows `limit` hits per window per key", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    expect([limiter.allow("a"), limiter.allow("a"), limiter.allow("a")]).toEqual([
      true,
      true,
      false,
    ]);
    expect(limiter.allow("b")).toBe(true);
    vi.setSystemTime(60_000);
    expect(limiter.allow("a")).toBe(true);
  });

  it("caps the number of tracked keys", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 2 });
    limiter.allow("a");
    limiter.allow("b");
    limiter.allow("c");
    expect(limiter.allow("a")).toBe(true); // "a" was evicted, so it starts a new window
  });

  it("reads the client IP from proxy headers", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" }))).toBe(
      "203.0.113.5",
    );
    expect(clientIp(new Headers({ "x-real-ip": "203.0.113.9" }))).toBe("203.0.113.9");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("withCollapsed", () => {
  it("adds or removes one day, keeping the rest of the URL in the same order as other links", () => {
    expect(withCollapsed("/?q=swim", "2026-11-17", true)).toBe("/?q=swim&collapsed=2026-11-17");
    // The same URL Show more builds for this state (limit before collapsed).
    expect(withCollapsed("/?collapsed=2026-11-17&limit=60", "2026-11-16", true)).toBe(
      "/?limit=60&collapsed=2026-11-16%2C2026-11-17",
    );
    // Bad dates already in the URL are dropped.
    expect(withCollapsed("/?collapsed=bogus", "2026-11-17", true)).toBe("/?collapsed=2026-11-17");
    expect(withCollapsed("/?collapsed=2026-11-16%2C2026-11-17", "2026-11-16", false)).toBe(
      "/?collapsed=2026-11-17",
    );
    expect(withCollapsed("/?collapsed=2026-11-17", "2026-11-17", false)).toBe("/");
  });

  it("returns null when the URL already agrees, so a re-render doesn't navigate", () => {
    expect(withCollapsed("/?collapsed=2026-11-17", "2026-11-17", true)).toBeNull();
    expect(withCollapsed("/?q=swim", "2026-11-17", false)).toBeNull();
  });
});

describe("activity pages", () => {
  it("have unique slugs and searches that are safe in a URL path", () => {
    const slugs = ACTIVITIES.map((a) => a.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(ACTIVITIES.map((a) => a.q)).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z]+(-[a-z]+)*$/);
    for (const { icon } of ACTIVITIES) expect(icon).toBeTruthy();
  });

  it("give titles an icon: the chip's, else a keyword's at a word start, else none", () => {
    expect(iconFor("Adult Leisure Swim")).toBe("🏊");
    expect(iconFor("Learn to Skate")).toBe("⛸️");
    expect(iconFor("Figure Skating 2")).toBe("⛸️");
    expect(iconFor("March Break Camp")).toBe("🏕️");
    expect(iconFor("Boot Camp")).toBe("💪");
    expect(iconFor("Seniors' Centre Art Club")).toBe("🎨");
    expect(iconFor("Seniors' Centre Billiards/Snooker")).toBe("🎱");
    expect(iconFor("Drop In Low and Tone")).toBe("💪");
    expect(iconFor("Drop In Aqua Cycle-Therapeutic")).toBe("🏊");
    expect(iconFor("Drop In Cycle and Tone")).toBe("🚴");
    expect(iconFor("Drop In Seniors' Centre Euchre - 8 Card")).toBe("🃏");
    expect(iconFor("Drop In Hip & Knee")).toBe("💪");
    expect(iconFor("Birthday Party")).toBeUndefined();
    // Library titles.
    expect(iconFor("Handicraft Social")).toBe("🎨");
    expect(iconFor("Teen Social")).toBe("💬");
    expect(iconFor("Game On!")).toBe("🎲");
    expect(iconFor("3D Printer Introduction")).toBe("💻");
    expect(iconFor("PA Day Drop In")).toBe("🧸");
    expect(iconFor("Family Storytime")).toBe("📖");
    expect(iconFor("Stories & Crafts")).toBe("📖");
    expect(iconFor("Family LEGO")).toBe("🧱");
    expect(iconFor("English Conversation Circle")).toBe("💬");
    expect(iconFor("Tween STEAM")).toBe("🔬");
    expect(iconFor("Book Club")).toBe("📚");
    expect(iconFor("Movie Screening")).toBe("🎬");
    expect(iconFor("Crafting with Cricut")).toBe("🎨");
    expect(iconFor("Drop In Youth Sauga At Play Weight Room")).toBe("💪");
    expect(iconFor("Chair-ercise")).toBe("💪");
    expect(iconFor("Tri Splash & Dash Level 1")).toBe("🏊");
    expect(iconFor("Indoor Track Walking Program")).toBe("🏃");
    expect(iconFor("Pre Kinder Korner (3-5)")).toBe("🧸");
    expect(iconFor("Kindergym (1-2)")).toBe("🧸");
    expect(iconFor("Drop In Seniors' Centre Scrabble")).toBe("🎲");
    expect(iconFor("Little Scientists (3-5)")).toBe("🔬");
    expect(iconFor("Babysitting Skills Level 1 (12-15)")).toBe("👶");
    expect(iconFor("Bronze Medallion")).toBe("🏊");
    expect(iconFor("Line Dancing for Older Adults")).toBe("💃");
    expect(iconFor("Intermediate First Aid (CPR-C & AED)")).toBe("🩹");
    expect(iconFor("Creative Writing (9-11)")).toBe("📚");
    expect(iconFor("Digital:Stop Motion Animation (9-12)")).toBe("💻");
    expect(iconFor("Cartooning & Anime (9-13)")).toBe("🎨");
    expect(iconFor("Squash Lessons Youth- Small Group")).toBe("🎾");
    expect(iconFor("Drop In Diabetes(Sweet Success)Partnership Program")).toBeUndefined();
    expect(activityBySlug("table-tennis")?.q).toBe("table tennis");
    expect(activityBySlug("activity")).toBeUndefined();
    expect(activityFor("Adult Leisure Swim")?.slug).toBe("swim");
    expect(activityFor("Figure Skating - Adult")).toBeNull(); // "skate" matches Public Skate, not Skating
  });

  it("defaults fill only the fields the URL leaves empty", () => {
    const defaults = { q: "swim", centreIds: [290] };
    expect(withDefaults(EMPTY_SEARCH, defaults)).toMatchObject(defaults);
    const state = parseSearchParams({ q: "lane", centre: "119", type: "dropin" });
    expect(withDefaults(state, defaults)).toEqual(state);
    expect(withDefaults(parseSearchParams({ type: "enroll" }), { q: "yoga" })).toMatchObject({
      q: "yoga",
      type: "enroll",
    });
  });
});

describe("centre pages", () => {
  it("have unique, URL-safe slugs that lead back to the centre", () => {
    const slugs = ALL_CENTRES.map((c) => centreSlug(c.name));
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(centreSlug("Mississauga Seniors' Centre")).toBe("mississauga-seniors-centre");
    expect(centreSlug("Mississauga Sports and Ent. Centre SportsPlex")).toBe(
      "mississauga-sports-and-ent-centre-sportsplex",
    );
    expect(centreBySlug("churchill-meadows-community-centre")?.id).toBe(261);
    expect(centreBySlug("261")).toBeUndefined();
    expect(centrePath(261)).toBe("/centres/churchill-meadows-community-centre");
    expect(centrePath(999999)).toBeNull();
  });
});
