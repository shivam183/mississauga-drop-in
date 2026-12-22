import Link from "next/link";
import { parseSearchParams, toFilters } from "@/lib/params";
import { getAreaSchedule } from "@/lib/schedule";
import type { LocalDateTime } from "@/lib/activenet/types";
import { filterSessions } from "@/models/filters";
import { AREA_PATH, type Area } from "@/models/session";
import { LinkPending } from "./LinkPending";
import styles from "./Search.module.css";

export interface NextStep {
  label: string;
  /** What's there: "148 sessions", or a few words where a count would cost a City request. */
  detail?: string;
  href: string;
}

const sessionCount = (n: number) =>
  `${n.toLocaleString("en-CA")} ${n === 1 ? "session" : "sessions"}`;

/** A row for a list of sessions; null if it's empty. */
export const sessionsStep = (label: string, count: number, href: string): NextStep | null =>
  count > 0 ? { label, detail: sessionCount(count), href } : null;

/** The same words on the other session lists that have them (from the shared daily schedule). */
export async function otherSessionLists(
  q: string,
  areas: Area[],
  now: LocalDateTime,
): Promise<(NextStep | null)[]> {
  const words = q.trim();
  if (!words) return [];
  const filters = toFilters(parseSearchParams({ q: words }));
  return Promise.all(
    areas.map(async (area) => {
      const { sessions } = await getAreaSchedule(area);
      return sessionsStep(
        area === "library" ? "Library programs" : "Drop-in sessions",
        filterSessions(sessions, filters, now).length,
        `${AREA_PATH[area]}?${new URLSearchParams({ q: words })}`,
      );
    }),
  );
}

/** What wasn't found, for the line above the rows: "No upcoming sessions match “book”." */
export function noMatchText(noun: string, q: string): string {
  const words = q.trim();
  return `No ${noun} match${words ? ` “${words}”` : ""}.`;
}

/** Under an empty result: one card of places to go next, the likeliest first. */
export function NoResults({ steps }: { steps: (NextStep | null | false)[] }) {
  const rows = steps.filter((step): step is NextStep => Boolean(step));
  if (rows.length === 0) {
    return (
      <p className="muted">
        Nothing is listed right now. The City publishes about 6 to 8 weeks ahead.
      </p>
    );
  }
  return (
    <nav aria-label="Try instead">
      <ul className={styles.nextSteps}>
        {rows.map(({ label, detail, href }) => (
          <li key={label}>
            <Link href={href}>
              <span className={styles.nextLabel}>{label}</span>
              <LinkPending />
              {detail && <span className={styles.nextDetail}>{detail}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
