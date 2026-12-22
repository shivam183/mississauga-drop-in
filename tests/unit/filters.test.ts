import { describe, expect, it } from "vitest";
import {
  dayParts,
  filterSessions,
  foldOnNow,
  foldText,
  pageDays,
  partJumps,
  timeOfDay,
} from "@/models/filters";
import type { Session } from "@/models/session";

function session(overrides: Partial<Session>): Session {
  const s = {
    id: overrides.id ?? `x-${Math.random()}`,
    type: "dropin" as const,
    title: "Drop In Badminton",
    centreId: 290,
    centreName: "Burnhamthorpe Community Centre",
    facility: "Gym A",
    start: "2026-11-15 09:00:00",
    end: "2026-11-15 10:00:00",
    activityId: 1,
    url: null,
    audience: null,
    ...overrides,
  };
  return { searchText: foldText(`${s.title} ${s.centreName} ${s.facility}`), ...s };
}

const now = "2026-11-15 12:00:00";
const sessions: Session[] = [
  session({ id: "ended", start: "2026-11-15 09:00:00", end: "2026-11-15 11:00:00" }),
  session({ id: "running", start: "2026-11-15 11:30:00", end: "2026-11-15 13:00:00" }),
  session({
    id: "pickle",
    type: "enroll",
    title: "Drop In Adult Pickleball",
    centreId: 119,
    centreName: "Meadowvale Community Centre",
    start: "2026-11-15 19:00:00",
    end: "2026-11-15 21:00:00",
  }),
  session({
    id: "zumba",
    title: "Drop In Zumba®",
    start: "2026-11-16 13:00:00",
    end: "2026-11-16 14:00:00",
  }),
  session({
    id: "swim",
    title: "Adult Leisure Swim",
    facility: "Therapeutic Pool",
    start: "2026-11-18 06:30:00",
    end: "2026-11-18 08:00:00",
  }),
];
const ids = (list: Session[]) => list.map((s) => s.id);

describe("filterSessions", () => {
  it("drops sessions that have ended but keeps ones in progress", () => {
    expect(ids(filterSessions(sessions, {}, now))).toEqual(["running", "pickle", "zumba", "swim"]);
  });

  it("shows only the shared session, if it hasn't ended", () => {
    expect(ids(filterSessions(sessions, { sessionId: "zumba" }, now))).toEqual(["zumba"]);
    expect(ids(filterSessions(sessions, { sessionId: "ended" }, now))).toEqual([]);
  });

  it("filters by type", () => {
    expect(ids(filterSessions(sessions, { type: "enroll" }, now))).toEqual(["pickle"]);
    expect(ids(filterSessions(sessions, { type: "dropin" }, now))).not.toContain("pickle");
  });

  it("matches every word, across title, centre and room, ignoring case and symbols", () => {
    expect(ids(filterSessions(sessions, { q: "PICKLE meadowvale" }, now))).toEqual(["pickle"]);
    expect(ids(filterSessions(sessions, { q: "zumba" }, now))).toEqual(["zumba"]);
    expect(ids(filterSessions(sessions, { q: "therapeutic" }, now))).toEqual(["swim"]);
    expect(ids(filterSessions(sessions, { q: "pickle burnhamthorpe" }, now))).toEqual([]);
    expect(ids(filterSessions(sessions, { q: "  " }, now))).toHaveLength(4);
  });

  it("filters by centre, date range and time of day", () => {
    expect(ids(filterSessions(sessions, { centreIds: [119] }, now))).toEqual(["pickle"]);
    expect(ids(filterSessions(sessions, { from: "2026-11-16", to: "2026-11-17" }, now))).toEqual([
      "zumba",
    ]);
    expect(ids(filterSessions(sessions, { timesOfDay: ["morning", "evening"] }, now))).toEqual([
      "running",
      "pickle",
      "swim",
    ]);
  });

  it("keeps sessions an age can go to: the title's ages, else the group's; none if unknown", () => {
    const list = [
      session({
        id: "baby",
        start: "2026-11-16 10:00:00",
        end: "2026-11-16 11:00:00",
        audience: "preschool",
      }),
      session({
        id: "lego",
        start: "2026-11-16 11:00:00",
        end: "2026-11-16 12:00:00",
        audience: "family",
      }),
      session({
        id: "chess",
        start: "2026-11-16 12:00:00",
        end: "2026-11-16 13:00:00",
        audience: "adult",
      }),
      session({ id: "none", start: "2026-11-16 13:00:00", end: "2026-11-16 14:00:00" }),
      // The City files it as adult; the title's ages win.
      session({
        id: "hoops",
        title: "Drop In Youth Basketball Pick Up (10-13)",
        start: "2026-11-16 15:00:00",
        end: "2026-11-16 16:00:00",
        audience: "adult",
      }),
    ];
    const forAge = (age: number) => ids(filterSessions(list, { age }, now));
    expect(forAge(4)).toEqual(["baby", "lego"]);
    expect(forAge(11)).toEqual(["lego", "hoops"]);
    expect(forAge(30)).toEqual(["lego", "chess"]);
    expect(ids(filterSessions(list, {}, now))).toHaveLength(5);
  });
});

describe("helpers", () => {
  it("timeOfDay splits at noon and 5 pm", () => {
    expect(timeOfDay("2026-11-15 11:59:00")).toBe("morning");
    expect(timeOfDay("2026-11-15 12:00:00")).toBe("afternoon");
    expect(timeOfDay("2026-11-15 17:00:00")).toBe("evening");
  });

  it("foldText removes accents and symbols", () => {
    expect(foldText("Café Zumba® 55+")).toBe("cafe zumba 55");
  });
});

describe("partJumps", () => {
  const at = (day: string, ...hours: number[]) =>
    hours.map((h) => session({ start: `${day} ${String(h).padStart(2, "0")}:00:00` }));
  const list = [
    ...at("2026-11-16", 8, 9, 10, 11, 13, 18),
    ...at("2026-11-17", 9, 13, 14, 15, 19),
    ...at("2026-11-18", 18, 19, 20, 21, 22),
  ];

  it("gives each day's parts, with the cards before them on the page", () => {
    expect([...partJumps(list, [])]).toEqual([
      [
        "2026-11-16",
        [
          { part: "morning", before: 0 },
          { part: "afternoon", before: 4 },
          { part: "evening", before: 5 },
        ],
      ],
      [
        "2026-11-17",
        [
          { part: "morning", before: 6 },
          { part: "afternoon", before: 7 },
          { part: "evening", before: 10 },
        ],
      ],
      // 2026-11-18 is all evening.
    ]);
  });

  it("collapsed days have no jumps and don't count", () => {
    const jumps = partJumps(list, ["2026-11-16"]);
    expect(jumps.has("2026-11-16")).toBe(false);
    expect(jumps.get("2026-11-17")?.at(-1)).toEqual({ part: "evening", before: 4 });
  });

  it("a short day has none", () => {
    expect(partJumps(at("2026-11-16", 9, 10, 13, 18), []).size).toBe(0);
  });
});

describe("pageDays", () => {
  const all = () => filterSessions(sessions, {}, now);
  const shape = (page: ReturnType<typeof pageDays>) =>
    page.days.map((d) => [d.date, d.collapsed ? "collapsed" : ids(d.sessions)]);

  it("with nothing collapsed, groups the first `limit` sessions by day, in order", () => {
    expect(shape(pageDays(all(), 30, []))).toEqual([
      ["2026-11-15", ["running", "pickle"]],
      ["2026-11-16", ["zumba"]],
      ["2026-11-18", ["swim"]],
    ]);
    const page = pageDays(all(), 3, []);
    expect(shape(page)).toEqual([
      ["2026-11-15", ["running", "pickle"]],
      ["2026-11-16", ["zumba"]],
    ]);
    expect(page).toMatchObject({ shown: 3, more: true });
    expect(pageDays(all(), 4, [])).toMatchObject({ shown: 4, more: false });
  });

  it("collapsed days keep their heading but don't use up the page", () => {
    const page = pageDays(all(), 2, ["2026-11-15"]);
    expect(shape(page)).toEqual([
      ["2026-11-15", "collapsed"],
      ["2026-11-16", ["zumba"]],
      ["2026-11-18", ["swim"]],
    ]);
    expect(page).toMatchObject({ shown: 2, more: false });
  });

  it("a one-day page previews the next open day, past collapsed days", () => {
    const page = pageDays(all(), 2, ["2026-11-16"]);
    expect(shape(page)).toEqual([
      ["2026-11-15", ["running", "pickle"]],
      ["2026-11-16", "collapsed"],
      ["2026-11-18", ["swim"]],
    ]);
    expect(page).toMatchObject({ shown: 3, more: false });
  });

  it("a one-day page with more of that day keeps the rest behind Show more", () => {
    const page = pageDays(all(), 1, []);
    expect(shape(page)).toEqual([
      ["2026-11-15", ["running"]],
      ["2026-11-16", ["zumba"]],
    ]);
    expect(page).toMatchObject({
      shown: 2,
      more: true,
      cut: { date: "2026-11-15", left: 1, next: "2026-11-16" },
    });
  });

  it("isn't cut when the day fits, is the last one, or the page ends in a later day", () => {
    expect(pageDays(all(), 2, []).cut).toBeNull();
    expect(pageDays(all().slice(0, 2), 1, [])).toMatchObject({ more: true, cut: null });
    expect(pageDays(all(), 3, []).cut).toBeNull();
  });

  it("a page with two or more open days has no preview", () => {
    const page = pageDays(all(), 3, []);
    expect(shape(page)).toEqual([
      ["2026-11-15", ["running", "pickle"]],
      ["2026-11-16", ["zumba"]],
    ]);
  });

  it("with every day collapsed, shows only headings and nothing more to load", () => {
    const page = pageDays(all(), 30, ["2026-11-15", "2026-11-16", "2026-11-18"]);
    expect(shape(page)).toEqual([
      ["2026-11-15", "collapsed"],
      ["2026-11-16", "collapsed"],
      ["2026-11-18", "collapsed"],
    ]);
    expect(page).toMatchObject({ shown: 0, more: false });
  });
});

describe("foldOnNow", () => {
  const at = (id: string, start: string, end: string, day = "2026-11-15") =>
    session({ id, start: `${day} ${start}:00`, end: `${day} ${end}:00` });
  const long = at("long", "09:00", "15:00");
  const mid = at("mid", "11:00", "13:00");
  const short = at("short", "11:30", "12:10");
  const fresh = at("fresh", "11:50", "13:00"); // 10 minutes in
  const next = at("next", "12:30", "13:30");
  const tomorrow = at("tomorrow", "09:00", "10:00", "2026-11-16");

  it("takes sessions well under way out, most time left first", () => {
    const { onNow, rest } = foldOnNow([long, mid, short, fresh, next, tomorrow], now);
    expect(ids(onNow)).toEqual(["long", "mid", "short"]);
    expect(ids([...rest])).toEqual(["fresh", "next", "tomorrow"]);
  });

  it("leaves one or two in the list", () => {
    const list = [long, mid, fresh, next];
    expect(foldOnNow(list, now)).toEqual({ onNow: [], rest: list });
  });

  it("leaves them all when nothing else is left today", () => {
    const list = [long, mid, short, tomorrow];
    expect(foldOnNow(list, now)).toEqual({ onNow: [], rest: list });
  });
});

describe("dayParts", () => {
  it("splits a day at noon and 5 PM, leaving out empty parts", () => {
    const at = (time: string) => session({ id: time, start: `2026-11-15 ${time}:00` });
    const parts = dayParts([at("11:59"), at("12:00"), at("16:59"), at("17:00")]);
    expect(parts.map((p) => [p.part, ids(p.sessions)])).toEqual([
      ["morning", ["11:59"]],
      ["afternoon", ["12:00", "16:59"]],
      ["evening", ["17:00"]],
    ]);
    expect(dayParts([at("09:00"), at("18:00")]).map((p) => p.part)).toEqual(["morning", "evening"]);
    expect(dayParts([])).toEqual([]);
  });
});
