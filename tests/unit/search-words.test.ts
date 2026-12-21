import { describe, expect, it } from "vitest";
import { filterSessions, foldText } from "@/models/filters";
import { suggestQuery } from "@/models/search-words";
import type { Audience, Session } from "@/models/session";

const session = (title: string, audience: Audience | null = null): Session => ({
  id: title,
  type: "dropin",
  title,
  centreId: 290,
  centreName: "Burnhamthorpe Community Centre",
  facility: "Gym A",
  start: "2026-11-15 19:00:00",
  end: "2026-11-15 20:00:00",
  activityId: 1,
  url: null,
  audience,
  searchText: foldText(`${title} Burnhamthorpe Community Centre Gym A`),
});

const sessions = [
  session("Lane Swim"),
  session("Fun Swim", "family"),
  session("Fun Skate", "all"),
  session("Figure Skating"),
  session("Table Tennis Adult", "adult"),
  session("Adult Pickleball", "adult"),
  session("Youth Basketball", "youth"),
  session("Older Adult Yoga", "older"),
  session("Aqua Cycle"),
  session("Total Body Workout"),
];
const find = (q: string) =>
  filterSessions(sessions, { q }, "2026-11-15 12:00:00").map((s) => s.title);

describe("everyday search words", () => {
  it("finds what the City calls something else", () => {
    expect(find("swimming")).toEqual(["Lane Swim", "Fun Swim"]);
    expect(find("Ice Skating")).toEqual(["Fun Skate", "Figure Skating"]);
    expect(find("ping-pong")).toEqual(["Table Tennis Adult"]);
    expect(find("spinning")).toEqual(["Aqua Cycle"]);
    expect(find("workouts")).toEqual(["Total Body Workout"]);
  });

  it("finds the words on the ages pills, by group", () => {
    expect(find("kids")).toEqual(["Fun Swim", "Youth Basketball"]);
    expect(find("families")).toEqual(["Fun Swim"]);
    expect(find("all ages")).toEqual(["Fun Skate"]);
    expect(find("seniors")).toEqual(["Older Adult Yoga"]);
    expect(find("toddlers")).toEqual([]); // not "Total Body"
  });

  it("still needs every word, but not the filler", () => {
    expect(find("kids swimming")).toEqual(["Fun Swim"]);
    expect(find("drop-in swimming")).toEqual(["Lane Swim", "Fun Swim"]);
    expect(find("yoga classes for seniors")).toEqual(["Older Adult Yoga"]);
    expect(find("swimming yoga")).toEqual([]);
    // Filler alone is searched as typed.
    expect(find("class")).toEqual([]);
  });
});

describe("suggestQuery", () => {
  it("corrects a misspelled word to one the sessions have", () => {
    expect(suggestQuery(sessions, "pickelball")).toBe("pickleball");
    expect(suggestQuery(sessions, "Burnamthorpe swim")).toBe("burnhamthorpe swim");
  });

  it("corrects to an everyday word too", () => {
    expect(suggestQuery(sessions, "swiming")).toBe("swimming");
  });

  it("says nothing without a close word, or when every word is known", () => {
    expect(suggestQuery(sessions, "zzzzqq")).toBeNull();
    expect(suggestQuery(sessions, "pickelball zzzzqq")).toBeNull();
    expect(suggestQuery(sessions, "yoga swim")).toBeNull();
    expect(suggestQuery(sessions, "xyz")).toBeNull();
  });
});
