import { describe, expect, it } from "vitest";
import type { Envelope, EventsBody, FiltersBody } from "@/lib/activenet/types";
import { foldText } from "@/models/filters";
import {
  audienceForLabel,
  audienceLabel,
  audiencesByActivity,
  bookOf,
  mergeSessions,
  titleAges,
  normalizeEvents,
  parseSessionId,
  packSessions,
  roomName,
  sessionId,
  unpackSessions,
  type Session,
} from "@/models/session";
import { fixture } from "./fixtures";

const events1 = fixture<Envelope<EventsBody>>("events.1.json").body;
const events2 = fixture<Envelope<EventsBody>>("events.2.json").body;
const events3 = fixture<Envelope<EventsBody>>("events.3.json").body;

describe("roomName", () => {
  it.each([
    [
      "Churchill Mdws CC Gym 2,3 (Full Court)",
      "Churchill Meadows Community Centre",
      "Gym 2,3 (Full Court)",
    ],
    ["Huron Park RC Gym A,B", "Huron Park Recreation Centre", "Gym A,B"],
    ["Miss Seniors' Cntr Lucy Turnbull N", "Mississauga Seniors' Centre", "Lucy Turnbull N"],
    ["Miss Valley CC Arena - Rink", "Mississauga Valley Community Centre", "Arena - Rink"],
    ["Port Credit Mem Arena Rink", "Port Credit Memorial Arena", "Rink"],
    ["Iceland Arena Rink 3", "Iceland Arena", "Rink 3"],
    ["Mattamy SP Dome - Half Field 2-3", "Mattamy Sports Park", "Dome - Half Field 2-3"],
    [
      "MSEC SPORTSPLEX Fitness Centre",
      "Mississauga Sports and Ent. Centre SportsPlex",
      "Fitness Centre",
    ],
    ["Lorne Park Library - Program Rm", "Lorne Park Library", "Program Rm"],
    ["Churchill Mdws Library - Program Rm C", "Churchill Meadows Library", "Program Rm C"],
    [
      "Central Library – Community Connections",
      "Hazel McCallion Central Library",
      "Community Connections",
    ],
    [
      "Miss Valley Library - Cent Lions Club Rm",
      "Mississauga Valley Library",
      "Cent Lions Club Rm",
    ],
    ["Frank McKechnie Library Children's Area", "Frank McKechnie Library", "Children's Area"],
  ])("%s -> %s", (facility, centre, expected) => {
    expect(roomName(facility, centre)).toBe(expected);
  });

  it("keeps names it doesn't recognise", () => {
    expect(roomName("Gym A", "Malton Community Centre")).toBe("Gym A");
    expect(roomName("Clarkson CC Gym", "Malton Community Centre")).toBe("Clarkson CC Gym");
  });
});

describe("titleAges and audienceLabel", () => {
  it.each([
    ["Drop In Basketball 16+", "Ages 16+", "adult"],
    ["Drop In 55+ Hockey Shinny", "Ages 55+", "older"],
    ["Drop In Youth Basketball Pick Up (10-13)", "Ages 10–13", "youth"],
    ["Drop In Hockey Stick & Puck 14-17 years", "Ages 14–17", "teen"],
    ["Drop In Hockey Stick & Puck with Adult (3-8 yrs)", "Ages 3–8", "preschool"],
    ["Drop In Adult Basketball", "Adults", "adult"],
    ["Drop In Basketball Shoot Around for Older Adults", "Older adults", "older"],
    ["Parent & Tot Swim", "Preschool", "preschool"],
    ["Family Storytime", "Families", "family"],
  ])("%s -> %s", (title, label, audience) => {
    expect(titleAges(title)).toMatchObject({ label, audience });
  });

  it("finds no ages in titles that don't state them", () => {
    for (const title of ["Drop In 20/20/20", "Fit, Balance and Strength Level 1", "Lane Swim"])
      expect(titleAges(title)).toBeNull();
  });

  it("colours a registered program's ages by group", () => {
    expect(audienceForLabel("Ages 4½–12")).toBe("youth");
    expect(audienceForLabel("Ages 4y 9m–14")).toBe("youth");
    expect(audienceForLabel("Ages 3–5")).toBe("preschool");
    expect(audienceForLabel("Ages 6m–3y 2m")).toBe("preschool");
    expect(audienceForLabel("Ages 18+")).toBe("adult");
    expect(audienceForLabel("Ages 55+")).toBe("older");
    expect(audienceForLabel("All ages")).toBe("all");
    expect(audienceForLabel("Some other text")).toBeNull();
  });

  it("shows ages only where sure: the title's, else the group's name, never a guessed range", () => {
    expect(audienceLabel({ title: "Drop In Basketball 16+", audience: "youth" })).toBe("Ages 16+");
    expect(audienceLabel({ title: "Drop In 55+ Hockey Shinny", audience: "older" })).toBe(
      "Ages 55+",
    );
    // Older adults can be 55+ or 60+; Adults and Teens likewise vary. No pill rather than a guess.
    expect(audienceLabel({ title: "Drop In Adult Basketball", audience: "adult" })).toBeNull();
    expect(audienceLabel({ title: "Seniors' Centre Billiards", audience: "older" })).toBeNull();
    expect(audienceLabel({ title: "Teen Social", audience: "teen" })).toBeNull();
    expect(audienceLabel({ title: "Baby Storytime", audience: "preschool" })).toBe("Preschool");
    expect(audienceLabel({ title: "Chess Club", audience: "all" })).toBe("All ages");
    expect(audienceLabel({ title: "Lane Swim", audience: null })).toBeNull();
  });
});

describe("bookOf", () => {
  // As the City sends it (activity 163507).
  const description =
    '<font size="4">  Love it or hate it, come and discuss it! See the reading lists at <span><a href="http://mississaugalibrary.ca/bookclubs" target="_self">mississaugalibrary.ca/bookclubs</a></span>. New participants are always welcome!    </font>    <div><font size="4"><br></font></div><div><font size="4">December 2 | How to Age Disgracefully by Clare Pooley </font></div>';

  it("reads the book on the session's date", () => {
    expect(bookOf(description, "2026-12-02 19:00:00")).toBe(
      "How to Age Disgracefully by Clare Pooley",
    );
    expect(
      bookOf(
        "<div>January 11 |  Poet&#8217;s Square by Courtney Gustafson</div>",
        "2027-01-11 14:00:00",
      ),
    ).toBe("Poet’s Square by Courtney Gustafson");
  });

  it("says nothing for another date, another shape, or no description", () => {
    expect(bookOf(description, "2026-12-09 19:00:00")).toBeUndefined();
    expect(
      bookOf("<div>Book: Harry Potter and the Chamber of Secrets</div>", "2026-12-16 18:00:00"),
    ).toBeUndefined();
    expect(bookOf("<div>December 2 | Holiday party</div>", "2026-12-02 18:00:00")).toBeUndefined();
    expect(bookOf(undefined, "2026-12-02 18:00:00")).toBeUndefined();
  });

  it("is kept on library sessions, searchable and through the cache", () => {
    const body: EventsBody = {
      center_events: [
        {
          center_id: 291,
          center_name: "Burnhamthorpe Library",
          total: 1,
          events: [
            {
              title: "Book Club",
              start_time: "2026-12-02 19:00:00",
              end_time: "2026-12-02 20:00:00",
              event_item_id: 163507,
              activity_detail_url: null,
              facilities: [],
              description,
            },
          ],
        },
      ],
    };
    const [session] = normalizeEvents(body, 2);
    expect(session.book).toBe("How to Age Disgracefully by Clare Pooley");
    expect(session.searchText).toContain("disgracefully");
    expect(unpackSessions(packSessions([session]))).toEqual([session]);
    expect(normalizeEvents(body, 1)[0].book).toBeUndefined();
  });
});

describe("normalizeEvents", () => {
  it("turns calendar 3 events into enroll sessions", () => {
    const sessions = normalizeEvents(events3, 3);
    const raw = events3.center_events[0].events.find(
      (e) => e.event_item_id === sessions[0].activityId,
    )!;
    expect(sessions[0]).toEqual({
      id: sessionId("enroll", raw.event_item_id, raw.start_time),
      type: "enroll",
      title: raw.title,
      centreId: events3.center_events[0].center_id,
      centreName: events3.center_events[0].center_name,
      facility: expect.any(String),
      start: raw.start_time,
      end: raw.end_time,
      activityId: raw.event_item_id,
      url: raw.activity_detail_url,
      searchText: foldText(`${raw.title} ${sessions[0].centreName} ${sessions[0].facility}`),
      // "Drop In Adult Pickleball": the title says who it's for.
      audience: "adult",
    });
    expect(sessions[0].facility).not.toMatch(/\bCC\b/);
  });

  it("gives each calendar 1 session a unique id although activities repeat", () => {
    const sessions = normalizeEvents(events1, 1);
    expect(sessions).toHaveLength(events1.center_events[0].events.length);
    expect(new Set(sessions.map((s) => s.id)).size).toBe(sessions.length);
    expect(new Set(sessions.map((s) => s.activityId)).size).toBeLessThan(sessions.length);
    expect(sessions.every((s) => s.type === "dropin")).toBe(true);
  });

  it("turns calendar 2 events into library sessions with their own ids", () => {
    const sessions = normalizeEvents(events2, 2);
    expect(sessions).toHaveLength(events2.center_events[0].events.length);
    expect(sessions.every((s) => s.type === "library" && s.id.startsWith("l"))).toBe(true);
    expect(new Set(sessions.map((s) => s.id)).size).toBe(sessions.length);
    // A library activity repeats, like a drop-in.
    expect(new Set(sessions.map((s) => s.activityId)).size).toBeLessThan(sessions.length);
    expect(sessions[0].facility).not.toMatch(/^Burnhamthorpe Library/);
  });

  it("gives library sessions who they're for, from the calendar's filters", () => {
    const audiences = audiencesByActivity(fixture<Envelope<FiltersBody>>("filters.2.json").body);
    const sessions = normalizeEvents(events2, 2, audiences);
    expect(sessions.every((s) => s.audience !== null)).toBe(true);
    const baby = sessions.find((s) => s.title.includes("Baby Storytime"));
    expect(baby?.audience).toBe("preschool");
    expect(sessions.find((s) => s.title.includes("Family LEGO"))?.audience).toBe("family");
    // Anything not shaped as expected is skipped.
    expect(audiencesByActivity({ activity: "x", activity_sub_category: [{ id: 1 }] }).size).toBe(0);
  });

  it("sorts by start time and drops unsafe links", () => {
    const body: EventsBody = structuredClone(events3);
    body.center_events[0].events.reverse();
    body.center_events[0].events[0].activity_detail_url = "https://evil.example/x";
    const sessions = normalizeEvents(body, 3);
    const starts = sessions.map((s) => s.start);
    expect(starts).toEqual([...starts].sort());
    expect(sessions.filter((s) => s.url === null)).toHaveLength(1);
  });

  it("joins several rooms and skips duplicates", () => {
    const body: EventsBody = structuredClone(events3);
    const event = body.center_events[0].events[0];
    const facility = event.facilities[0];
    event.facilities = [
      { ...facility, facility_name: "Burnhamthorpe CC Gym A" },
      { ...facility, facility_name: "Burnhamthorpe CC Gym B" },
      { ...facility, facility_name: "Burnhamthorpe CC Gym A" },
    ];
    body.center_events[0].events.push(structuredClone(event));
    const sessions = normalizeEvents(body, 3);
    const session = sessions.find((s) => s.activityId === event.event_item_id)!;
    expect(session.facility).toBe("Gym A, Gym B");
    expect(sessions.filter((s) => s.activityId === event.event_item_id)).toHaveLength(1);
  });
});

describe("mergeSessions", () => {
  it("merges both calendars into one sorted list without duplicates", () => {
    const dropIn = normalizeEvents(events1, 1);
    const enroll = normalizeEvents(events3, 3);
    const merged: Session[] = mergeSessions(dropIn, enroll, enroll);
    expect(merged).toHaveLength(dropIn.length + enroll.length);
    for (let i = 1; i < merged.length; i++) {
      expect(merged[i - 1].start <= merged[i].start).toBe(true);
    }
  });
});

describe("packSessions", () => {
  it("round-trips through unpackSessions and is smaller", () => {
    const sessions = mergeSessions(normalizeEvents(events1, 1), normalizeEvents(events3, 3));
    const packed = packSessions(sessions);
    expect(packed.length).toBeLessThan(sessions.length);
    expect(unpackSessions(packed)).toEqual(sessions);
    expect(JSON.stringify(packed).length).toBeLessThan(JSON.stringify(sessions).length);
  });
});

describe("parseSessionId", () => {
  it("reads back what sessionId wrote", () => {
    const start = "2026-12-05 19:30:00";
    expect(parseSessionId(sessionId("library", 167139, start))).toEqual({
      type: "library",
      activityId: 167139,
      start,
    });
  });

  it("is null for anything else", () => {
    for (const id of [undefined, "", "x1-202612051930", "d1-2026120519", "d-202612051930"]) {
      expect(parseSessionId(id)).toBeNull();
    }
  });
});
