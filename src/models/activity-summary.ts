import type { LocalDateTime } from "@/lib/activenet/types";
import { filterSessions } from "./filters";
import type { Session } from "./session";

const WEEKDAYS = [
  "Sundays",
  "Mondays",
  "Tuesdays",
  "Wednesdays",
  "Thursdays",
  "Fridays",
  "Saturdays",
];

export interface ActivitySummary {
  /** Upcoming sessions matching the activity's search. */
  count: number;
  /** Centres with the most sessions first (ties by name). */
  centres: Array<{ id: number; name: string; count: number }>;
  /** Up to 3 weekdays with the most sessions, in week order: "Tuesdays". */
  busiestDays: string[];
  /** Up to 4 of the most common session titles, most common first. */
  titles: string[];
}

/**
 * What an activity page says about its sessions, from the live list: where and
 * when they run and what they're called. Gives each page text of its own, so
 * search engines don't see ten copies of one template.
 */
export function summarizeActivity(
  sessions: readonly Session[],
  q: string,
  now: LocalDateTime,
): ActivitySummary {
  const matches = filterSessions(sessions, { q }, now);
  const centres = new Map<number, { id: number; name: string; count: number }>();
  const days = new Array<number>(7).fill(0);
  const titles = new Map<string, number>();
  for (const s of matches) {
    const centre = centres.get(s.centreId) ?? { id: s.centreId, name: s.centreName, count: 0 };
    centre.count++;
    centres.set(s.centreId, centre);
    days[new Date(`${s.start.slice(0, 10)}T00:00:00Z`).getUTCDay()]++;
    titles.set(s.title, (titles.get(s.title) ?? 0) + 1);
  }
  const busiestDays = days
    .map((count, day) => ({ count, day }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count || a.day - b.day)
    .slice(0, 3)
    .sort((a, b) => a.day - b.day)
    .map(({ day }) => WEEKDAYS[day]);
  return {
    count: matches.length,
    centres: [...centres.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, "en"),
    ),
    busiestDays,
    titles: [...titles.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en"))
      .slice(0, 4)
      .map(([title]) => title),
  };
}

/** "a", "a and b", "a, b and c". */
export function listOf(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
