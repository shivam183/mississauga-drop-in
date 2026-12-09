import type { CalendarId, EventsBody, LocalDateTime, RawFacility } from "@/lib/activenet/types";
import { foldText } from "./filters";
import { noticeToText, safeCityUrl } from "./links";

/** "dropin" comes from calendar 1, "library" from calendar 2, "enroll" from calendar 3. */
export type SessionType = "dropin" | "library" | "enroll";

export const CALENDAR_FOR_TYPE: Record<SessionType, CalendarId> = {
  dropin: 1,
  library: 2,
  enroll: 3,
};
export const TYPE_FOR_CALENDAR: Record<CalendarId, SessionType> = {
  1: "dropin",
  2: "library",
  3: "enroll",
};

/** The site's session lists: drop-ins and enroll online on "/", library programs on "/library". */
export type Area = "dropin" | "library";
export const AREA_PATH: Record<Area, string> = { dropin: "/", library: "/library" };
export const areaOf = (type: SessionType): Area => (type === "library" ? "library" : "dropin");

/**
 * Who a program is for, as URL keys, with the labels shown: what the title says
 * (titleAges), else the City's group for the activity (its sub-category in the
 * calendar's filters). The City's "Youth" is kids and tweens (LEGO Club, Tween
 * Social, Youth Basketball (10-13)).
 */
export const AUDIENCES = {
  preschool: "Preschool",
  youth: "Kids",
  teen: "Teens",
  family: "Families",
  adult: "Adults",
  older: "Older adults",
  all: "All ages",
} as const;
export type Audience = keyof typeof AUDIENCES;

const CITY_AUDIENCE: Record<string, Audience> = {
  Preschool: "preschool",
  Youth: "youth",
  Teen: "teen",
  "Family/Group": "family",
  Adult: "adult",
  "Older Adult": "older",
  "All Ages": "all",
};

/**
 * Activity id -> audience, from a calendar's filters body (its `activity` and
 * `activity_sub_category` lists). Anything not shaped as expected is skipped.
 */
export function audiencesByActivity(body: Record<string, unknown>): Map<number, Audience> {
  const list = (key: string) =>
    (Array.isArray(body[key]) ? body[key] : []) as Array<Record<string, unknown>>;
  const groups = new Map<unknown, Audience>();
  for (const s of list("activity_sub_category")) {
    const audience = typeof s.name === "string" ? CITY_AUDIENCE[s.name.trim()] : undefined;
    if (audience) groups.set(s.id, audience);
  }
  const byActivity = new Map<number, Audience>();
  for (const a of list("activity")) {
    const audience = groups.get(a.sub_category_id);
    if (audience && Number.isInteger(a.id)) byActivity.set(a.id as number, audience);
  }
  return byActivity;
}

/**
 * The group for an age label as cards show it ("Ages 4½–12", "Ages 18+", "All
 * ages"), for its colour; null if it isn't one of those shapes.
 */
export function audienceForLabel(label: string): Audience | null {
  if (/^all ages$/i.test(label)) return "all";
  // "Ages 6m–3y 2m": a youngest age in months is under 1.
  const match = label.match(/^Ages (\d+)(m)?[^–+]*(?:–(\d+)|\+$)/);
  if (!match) return null;
  return audienceForAges(match[2] ? 0 : Number(match[1]), match[3] ? Number(match[3]) : 99);
}

/** The group for an age range: by its youngest age (a range over 17 is for adults). */
function audienceForAges(min: number, max: number): Audience {
  if (min < 6 && max <= 8) return "preschool";
  if (min < 13) return "youth";
  if (min < 18 && max <= 19) return "teen";
  return min >= 55 ? "older" : "adult";
}

// First match wins: "Older Adults" before "Adult", "Parent & Tot" before "Family".
const TITLE_GROUPS: Array<[RegExp, Audience]> = [
  [/\b(older adults?|seniors?)\b/i, "older"],
  [/\b(preschool|tots?|toddlers?|baby|babies)\b/i, "preschool"],
  [/\bteens?\b/i, "teen"],
  [/\b(youth|kids?|children|child)\b/i, "youth"],
  [/\bfamil(y|ies)\b/i, "family"],
  [/\badults?\b/i, "adult"],
];

/**
 * The ages a title states, and their group: "Drop In Basketball 16+" -> "Ages 16+",
 * "(10-13)" or "14-17 years" -> "Ages 10–13", "Adult Leisure Swim" -> Adults.
 * Null if it says none. The City files a few activities under the wrong group
 * ("Drop In Adult Basketball" as Youth), so a title wins over it.
 */
export function titleAges(
  title: string,
): { label: string; audience: Audience; min?: number; max?: number } | null {
  const plus = title.match(/\b(\d{1,2})\s*\+/);
  if (plus) {
    const min = Number(plus[1]);
    return { label: `Ages ${min}+`, audience: audienceForAges(min, 99), min, max: 99 };
  }
  // A range only in brackets or with "yrs"/"years", so "Level 1-2" or "20/20/20" aren't ages.
  const range =
    title.match(/\((\d{1,2})\s*[-–]\s*(\d{1,2})\s*(?:yrs?|years)?\)/i) ??
    title.match(/\b(\d{1,2})\s*[-–]\s*(\d{1,2})\s*(?:yrs?|years)\b/i);
  if (range && Number(range[1]) < Number(range[2])) {
    const [min, max] = [Number(range[1]), Number(range[2])];
    return { label: `Ages ${min}–${max}`, audience: audienceForAges(min, max), min, max };
  }
  const group = TITLE_GROUPS.find(([words]) => words.test(title));
  return group ? { label: AUDIENCES[group[1]], audience: group[1] } : null;
}

/** The ages each group suits, for the Age filter. Families and All ages suit anyone. */
const AUDIENCE_RANGE: Record<Audience, [min: number, max: number]> = {
  preschool: [0, 5],
  youth: [6, 12],
  teen: [13, 17],
  family: [0, 99],
  adult: [18, 99],
  older: [55, 99],
  all: [0, 99],
};

/**
 * Groups whose name is really an age range we'd have to guess: the City's "Older adults"
 * can be 55+ or 60+. Without ages in the title, cards show nothing for these.
 */
const GUESSED_AGES = new Set<Audience>(["teen", "adult", "older"]);

/**
 * Whether someone of `age` can go: within the title's stated ages, else its
 * group's (`audience` already prefers the title's group, see normalizeEvents).
 * A session with neither is left out.
 */
export function fitsAge(session: Pick<Session, "title" | "audience">, age: number): boolean {
  const fromTitle = titleAges(session.title);
  const [min, max] =
    fromTitle?.min !== undefined
      ? [fromTitle.min, fromTitle.max!]
      : session.audience
        ? AUDIENCE_RANGE[session.audience]
        : [Infinity, -Infinity];
  return age >= min && age <= max;
}

/**
 * What a card says about who it's for, only where sure: the title's ages
 * ("Ages 16+"), else the group's name ("Preschool", "Families", "All ages").
 * Null for no group, or one whose ages we'd guess (GUESSED_AGES).
 */
export function audienceLabel(session: Pick<Session, "title" | "audience">): string | null {
  const fromTitle = titleAges(session.title);
  if (fromTitle?.min !== undefined) return fromTitle.label;
  const { audience } = session;
  if (!audience || GUESSED_AGES.has(audience)) return null;
  return AUDIENCES[audience];
}

/** One scheduled occurrence of a program. Plain data, so it can be cached and serialized. */
export interface Session {
  /** Stable and unique, e.g. "e164373-202612310830". */
  id: string;
  type: SessionType;
  title: string;
  centreId: number;
  centreName: string;
  /** The room(s) without the centre prefix, e.g. "Gym A, Gym B". Empty if unknown. */
  facility: string;
  start: LocalDateTime;
  end: LocalDateTime;
  /** ActiveNet activity id. For "enroll" sessions it identifies this one session. */
  activityId: number;
  /** The City's page for the activity (https *.activecommunities.com only). */
  url: string | null;
  /** Title, centre and room folded with foldText, so searches don't redo it per query. */
  searchText: string;
  /** Who it's for (see AUDIENCES): the title's ages, else the City's group; null if neither. */
  audience: Audience | null;
  /** A book club's book, "Kindred by Octavia E. Butler" (see bookOf). */
  book?: string;
}

/**
 * Words the City uses to end a shortened centre name before the room, e.g.
 * "Huron Park RC", "Miss Seniors' Cntr", "Port Credit Mem Arena". The first
 * one wins, so "Miss Valley CC Arena" keeps "Arena" as the room.
 */
const CENTRE_SUFFIX = /^.*?\b(CC|RC|SP|Cntr|Arena|Rinks|Gymnasium|SportsPlex|Library)\s+/i;

/** Libraries put a dash before the room: "Lorne Park Library - Program Rm". */
const withoutDash = (room: string) => room.replace(/^[-–]\s*/, "");

/** "Mississauga Sports and Ent. Centre SportsPlex" -> "msecs", so "MSEC" counts as its short name. */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((w) => w && !/^(and|of|the|&)$/i.test(w))
    .map((w) => w[0].toLowerCase())
    .join("");
}

/**
 * "Churchill Mdws CC Gym 2,3 (Full Court)" at "Churchill Meadows Community
 * Centre" becomes "Gym 2,3 (Full Court)".
 */
export function roomName(facilityName: string, centreName: string): string {
  const name = facilityName.trim();
  if (name.toLowerCase().startsWith(`${centreName.toLowerCase()} `)) {
    return withoutDash(name.slice(centreName.length + 1).trim());
  }
  const match = name.match(CENTRE_SUFFIX);
  // Only strip if the prefix starts like the centre name does ("Miss" for "Mississauga"),
  // or is part of it ("Central Library" at "Hazel McCallion Central Library").
  const first = name.split(" ")[0].toLowerCase();
  const looksLikeCentre =
    centreName.toLowerCase().startsWith(first) ||
    (first.length >= 3 && initials(centreName).startsWith(first)) ||
    (!!match && centreName.toLowerCase().includes(match[0].trim().toLowerCase()));
  if (match && first && looksLikeCentre) {
    const rest = withoutDash(name.slice(match[0].length).trim());
    if (rest) return rest;
  }
  return name;
}

function facilityLabel(facilities: RawFacility[], centreName: string): string {
  const rooms = facilities.map((f) => roomName(f.facility_name, centreName)).filter(Boolean);
  return [...new Set(rooms)].join(", ");
}

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/**
 * A book club's book, from its description's line "December 2 | Kindred by Octavia
 * E. Butler", only when that date is the session's (an outdated line says nothing).
 * Library staff write these by hand; a line shaped any other way is skipped.
 */
export function bookOf(description: unknown, start: LocalDateTime): string | undefined {
  if (typeof description !== "string") return undefined;
  for (const line of description.split(/<br\s*\/?>|<\/?(?:p|div|li)\b[^>]*>/i)) {
    const match = noticeToText(line).match(/^([a-z]+)\s+(\d{1,2})\s*\|\s*(.+ by .+)$/i);
    if (
      match &&
      MONTHS.indexOf(match[1].toLowerCase()) + 1 === Number(start.slice(5, 7)) &&
      Number(match[2]) === Number(start.slice(8, 10))
    ) {
      return match[3];
    }
  }
  return undefined;
}

/** Title, centre, room and book, folded for search. */
const searchTextOf = (s: Pick<Session, "title" | "centreName" | "facility" | "book">) =>
  foldText([s.title, s.centreName, s.facility, s.book].filter(Boolean).join(" "));

export function sessionId(type: SessionType, activityId: number, start: LocalDateTime): string {
  return `${type[0]}${activityId}-${start.replace(/\D/g, "").slice(0, 12)}`;
}

/** sessionId back to its activity and start time, or null if it's not one. */
export function parseSessionId(
  id: string | undefined,
): { type: SessionType; activityId: number; start: LocalDateTime } | null {
  const m = id?.match(/^([dle])(\d{1,12})-(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/);
  const type = (Object.keys(CALENDAR_FOR_TYPE) as SessionType[]).find((t) => m?.[1] === t[0]);
  if (!m || !type) return null;
  return { type, activityId: Number(m[2]), start: `${m[3]}-${m[4]}-${m[5]} ${m[6]}:${m[7]}:00` };
}

/** Which list a sessionId belongs to (its first letter is its type's), or null if it's not one. */
export function areaOfSessionId(id: string | null): Area | null {
  const type = (Object.keys(CALENDAR_FOR_TYPE) as SessionType[]).find((t) => id?.[0] === t[0]);
  return type ? areaOf(type) : null;
}

/** Turns one events response into sessions, de-duplicated and sorted. */
export function normalizeEvents(
  body: EventsBody,
  calendar: CalendarId,
  /** Who each activity is for (audiencesByActivity), if known. */
  audiences?: ReadonlyMap<number, Audience>,
): Session[] {
  const type = TYPE_FOR_CALENDAR[calendar];
  const byId = new Map<string, Session>();
  for (const centre of body.center_events) {
    for (const event of centre.events) {
      const id = sessionId(type, event.event_item_id, event.start_time);
      if (byId.has(id)) continue;
      const title = event.title.trim();
      const centreName = centre.center_name.trim();
      const facility = facilityLabel(event.facilities, centreName);
      const book = type === "library" ? bookOf(event.description, event.start_time) : undefined;
      byId.set(id, {
        id,
        type,
        title,
        centreId: centre.center_id,
        centreName,
        facility,
        start: event.start_time,
        end: event.end_time,
        activityId: event.event_item_id,
        url: safeCityUrl(event.activity_detail_url),
        searchText: searchTextOf({ title, centreName, facility, book }),
        audience: titleAges(title)?.audience ?? audiences?.get(event.event_item_id) ?? null,
        ...(book && { book }),
      });
    }
  }
  return sortSessions([...byId.values()]);
}

/** By start time, then centre, then title. Returns a new array. */
export function sortSessions(sessions: readonly Session[]): Session[] {
  return [...sessions].sort(
    (a, b) =>
      // Fixed-width "YYYY-MM-DD HH:mm:ss", so a plain comparison sorts by time (and is much cheaper).
      (a.start < b.start ? -1 : a.start > b.start ? 1 : 0) ||
      a.centreName.localeCompare(b.centreName) ||
      a.title.localeCompare(b.title) ||
      a.id.localeCompare(b.id),
  );
}

/**
 * Sessions grouped by activity, for the remote cache (billed per 8 KB read).
 * A weekly program repeats its title, centre, room and link on every
 * occurrence, so this is about 4x smaller. id and searchText are rebuilt.
 */
export interface PackedActivity extends Omit<Session, "id" | "start" | "end" | "searchText"> {
  times: [start: LocalDateTime, end: LocalDateTime][];
}

export function packSessions(sessions: readonly Session[]): PackedActivity[] {
  const byKey = new Map<string, PackedActivity>();
  for (const s of sessions) {
    // Listed explicitly, so a new Session field fails to compile here instead of being dropped.
    const rest: Omit<PackedActivity, "times"> = {
      type: s.type,
      title: s.title,
      centreId: s.centreId,
      centreName: s.centreName,
      facility: s.facility,
      activityId: s.activityId,
      url: s.url,
      audience: s.audience,
      book: s.book,
    };
    const key = JSON.stringify(rest);
    let packed = byKey.get(key);
    if (!packed) byKey.set(key, (packed = { ...rest, times: [] }));
    packed.times.push([s.start, s.end]);
  }
  return [...byKey.values()];
}

/** Undoes packSessions: one sorted list without duplicates. */
export function unpackSessions(packed: readonly PackedActivity[]): Session[] {
  return mergeSessions(
    packed.flatMap(({ times, ...rest }) =>
      times.map(([start, end]) => ({
        ...rest,
        // Lists cached before audiences existed have none.
        audience: rest.audience ?? null,
        id: sessionId(rest.type, rest.activityId, start),
        start,
        end,
        searchText: searchTextOf(rest),
      })),
    ),
  );
}

/** Merges session lists (e.g. both calendars) into one sorted list without duplicates. */
export function mergeSessions(...lists: ReadonlyArray<readonly Session[]>): Session[] {
  const byId = new Map<string, Session>();
  for (const list of lists) for (const s of list) if (!byId.has(s.id)) byId.set(s.id, s);
  return sortSessions([...byId.values()]);
}
