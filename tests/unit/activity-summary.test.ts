import { describe, expect, it } from "vitest";
import { listOf, summarizeActivity } from "@/models/activity-summary";
import { foldText } from "@/models/filters";
import type { Session } from "@/models/session";

function session(overrides: Partial<Session>): Session {
  const s = {
    id: `x-${Math.random()}`,
    type: "dropin" as const,
    title: "Drop In Basketball",
    centreId: 1,
    centreName: "Alpha Community Centre",
    facility: "Gym",
    start: "2026-12-15 19:00:00", // a Tuesday
    end: "2026-12-15 21:00:00",
    activityId: 1,
    url: null,
    audience: null,
    ...overrides,
  };
  return { searchText: foldText(`${s.title} ${s.centreName} ${s.facility}`), ...s };
}

const now = "2026-12-14 12:00:00";

describe("summarizeActivity", () => {
  const sessions = [
    session({}),
    session({ title: "Youth Basketball (10-13)", centreId: 2, centreName: "Beta Centre" }),
    session({ centreId: 2, centreName: "Beta Centre", start: "2026-12-17 19:00:00" }),
    session({ centreId: 2, centreName: "Beta Centre", start: "2026-12-19 10:00:00" }),
    session({ title: "Drop In Badminton" }),
    session({ start: "2026-12-14 09:00:00", end: "2026-12-14 10:00:00" }), // ended
  ];
  const summary = summarizeActivity(sessions, "basketball", now);

  it("counts only upcoming sessions that match the search", () => {
    expect(summary.count).toBe(4);
  });

  it("puts the centres with the most sessions first", () => {
    expect(summary.centres.map((c) => [c.name, c.count])).toEqual([
      ["Beta Centre", 3],
      ["Alpha Community Centre", 1],
    ]);
  });

  it("gives the busiest weekdays in week order, and the most common titles", () => {
    expect(summary.busiestDays).toEqual(["Tuesdays", "Thursdays", "Saturdays"]);
    expect(summary.titles).toEqual(["Drop In Basketball", "Youth Basketball (10-13)"]);
  });

  it("is empty when nothing matches", () => {
    expect(summarizeActivity(sessions, "curling", now)).toEqual({
      count: 0,
      centres: [],
      busiestDays: [],
      titles: [],
    });
  });
});

describe("listOf", () => {
  it("joins with commas and a last 'and'", () => {
    expect(listOf([])).toBe("");
    expect(listOf(["a"])).toBe("a");
    expect(listOf(["a", "b"])).toBe("a and b");
    expect(listOf(["a", "b", "c"])).toBe("a, b and c");
  });
});
