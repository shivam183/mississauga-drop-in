import type { LocalDateTime } from "@/lib/activenet/types";
import { wellUnderWay } from "@/lib/format";
import { matchesTerms, parseQuery } from "./search-words";
import { fitsAge, type Session, type SessionType } from "./session";

export type TimeOfDay = "morning" | "afternoon" | "evening";

/** Start hour ranges: morning before noon, afternoon noon–5 pm, evening from 5 pm. */
export const TIME_OF_DAY_HOURS: Record<TimeOfDay, [from: number, to: number]> = {
  morning: [0, 12],
  afternoon: [12, 17],
  evening: [17, 24],
};

export interface SessionFilters {
  /** Free text; every word (or an everyday word for it, see search-words.ts) must match the title, centre, room or ages. */
  q?: string;
  type?: SessionType;
  centreIds?: readonly number[];
  /** Inclusive dates, "YYYY-MM-DD". */
  from?: string;
  to?: string;
  timesOfDay?: readonly TimeOfDay[];
  /** Someone of this age can go (see fitsAge; sessions with no ages known are left out). */
  age?: number;
  /** Only this session (Session.id), e.g. from a shared link. */
  sessionId?: string;
}

/** Lower-case and strip accents, so "Zumba®" or "Café" match plain typing. */
export function foldText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function timeOfDay(start: LocalDateTime): TimeOfDay {
  const hour = Number(start.slice(11, 13));
  return hour < TIME_OF_DAY_HOURS.morning[1]
    ? "morning"
    : hour < TIME_OF_DAY_HOURS.afternoon[1]
      ? "afternoon"
      : "evening";
}

/**
 * Applies the filters and drops sessions that have already ended. `now` is
 * Toronto local time in the API's format (see toTorontoLocal).
 */
export function filterSessions(
  sessions: readonly Session[],
  filters: SessionFilters,
  now: LocalDateTime,
): Session[] {
  const terms = filters.q ? parseQuery(filters.q) : [];
  const centres = filters.centreIds?.length ? new Set(filters.centreIds) : null;
  const times = filters.timesOfDay?.length ? new Set(filters.timesOfDay) : null;

  return sessions.filter((s) => {
    if (s.end <= now) return false;
    if (filters.sessionId && s.id !== filters.sessionId) return false;
    if (filters.type && s.type !== filters.type) return false;
    if (centres && !centres.has(s.centreId)) return false;
    const day = dayOf(s);
    if (filters.from && day < filters.from) return false;
    if (filters.to && day > filters.to) return false;
    if (times && !times.has(timeOfDay(s.start))) return false;
    if (!matchesTerms(s, terms)) return false;
    // Last: it runs the title's regexes, the costliest test here.
    if (filters.age !== undefined && !fitsAge(s, filters.age)) return false;
    return true;
  });
}

/** A session's date, "YYYY-MM-DD" (Toronto time). */
export const dayOf = (session: Session) => session.start.slice(0, 10);

/** Fewer than this under way stay in the list: a row that hides one card isn't worth the tap. */
const FOLD_FROM = 3;

/**
 * Takes sessions well under way out of the list, so Today opens with what someone can still
 * get to. `onNow` has the most time left first; empty when there are too few to fold, or when
 * nothing else is left today (they stay in `rest`, so Today never looks empty).
 */
export function foldOnNow(
  sessions: readonly Session[],
  now: LocalDateTime,
): { onNow: Session[]; rest: readonly Session[] } {
  const onNow = sessions.filter((s) => wellUnderWay(s.start, s.end, now));
  if (onNow.length < FOLD_FROM) return { onNow: [], rest: sessions };
  const rest = sessions.filter((s) => !wellUnderWay(s.start, s.end, now));
  if (!rest.some((s) => dayOf(s) === now.slice(0, 10))) return { onNow: [], rest: sessions };
  onNow.sort((a, b) => (a.end > b.end ? -1 : a.end < b.end ? 1 : 0));
  return { onNow, rest };
}

/** Consecutive sessions of one part of the day. Input should be sorted. */
export function dayParts(sessions: readonly Session[]): { part: TimeOfDay; sessions: Session[] }[] {
  const parts: { part: TimeOfDay; sessions: Session[] }[] = [];
  for (const session of sessions) {
    const part = timeOfDay(session.start);
    const last = parts.at(-1);
    if (last?.part === part) last.sessions.push(session);
    else parts.push({ part, sessions: [session] });
  }
  return parts;
}

/** A part of a day, and how many cards come before it on the page (collapsed days have none). */
export interface PartStart {
  part: TimeOfDay;
  before: number;
}

/** With fewer cards than this before a day's last part, the whole day is about in view. */
const JUMP_FROM = 4;

/**
 * The parts of each open day to jump between, whether or not they're on the page yet; none for
 * a day that's one part, or too short to need it. Input should be sorted.
 */
export function partJumps(
  sessions: readonly Session[],
  collapsed: readonly string[],
): Map<string, PartStart[]> {
  const hidden = new Set(collapsed);
  const jumps = new Map<string, PartStart[]>();
  let before = 0;
  for (const session of sessions) {
    const date = dayOf(session);
    if (hidden.has(date)) continue;
    const part = timeOfDay(session.start);
    const starts = jumps.get(date) ?? [];
    if (starts.at(-1)?.part !== part) starts.push({ part, before });
    jumps.set(date, starts);
    before++;
  }
  for (const [date, starts] of jumps)
    if (starts.at(-1)!.before - starts[0].before < JUMP_FROM) jumps.delete(date);
  return jumps;
}

export interface PageDay {
  /** "YYYY-MM-DD" */
  date: string;
  sessions: Session[];
  /** Collapsed: shown as a heading only, with no sessions. */
  collapsed: boolean;
}

/** A day whose later sessions didn't fit, with the next day's first ones already under it. */
export interface CutDay {
  /** "YYYY-MM-DD" */
  date: string;
  /** How many of its sessions aren't shown. */
  left: number;
  /** The next open day, "YYYY-MM-DD". */
  next: string;
}

/** Sessions of the next day shown after a page that holds only one open day. */
const NEXT_DAY_PREVIEW = 5;

/**
 * One page of results by day: up to `limit` sessions from days that aren't
 * collapsed, plus a heading for each collapsed day among them. Collapsed days
 * don't use up the page, so collapsing one brings in the next sessions.
 *
 * A page that's all one open day also shows the start of the next open day,
 * so collapsing that day reveals cards at once instead of a blank screen. If the
 * first day didn't fit, `cut` says how many of its sessions are missing and which
 * day follows, so the page can say so where that day's cards stop.
 * Input should be sorted.
 */
export function pageDays(
  sessions: readonly Session[],
  limit: number,
  collapsed: readonly string[],
): { days: PageDay[]; shown: number; more: boolean; cut: CutDay | null } {
  const hidden = new Set(collapsed);
  const days: PageDay[] = [];
  let shown = 0;
  const add = (session: Session) => {
    const date = dayOf(session);
    let day = days.at(-1);
    if (day?.date !== date) days.push((day = { date, sessions: [], collapsed: hidden.has(date) }));
    if (!day.collapsed) {
      day.sessions.push(session);
      shown++;
    }
  };

  let i = 0;
  for (; i < sessions.length && shown < limit; i++) add(sessions[i]);

  let cut: CutDay | null = null;
  const open = days.filter((d) => !d.collapsed);
  if (open.length === 1) {
    const long = open[0].date;
    let next: string | null = null;
    let previewed = 0;
    let left = 0;
    for (; i < sessions.length && previewed < NEXT_DAY_PREVIEW; i++) {
      const date = dayOf(sessions[i]);
      if (date === long) {
        left++; // the rest of the long day stays behind its own "Show more"
        continue;
      }
      if (!hidden.has(date)) {
        if (next !== null && date !== next) break; // only the next open day
        next = date;
        previewed++;
      }
      add(sessions[i]);
    }
    if (left > 0 && next !== null) cut = { date: long, left, next };
  }

  // Usually nothing is collapsed, so skip the count.
  const openTotal = hidden.size
    ? sessions.reduce((n, s) => (hidden.has(dayOf(s)) ? n : n + 1), 0)
    : sessions.length;
  return { days, shown, more: shown < openTotal, cut };
}
