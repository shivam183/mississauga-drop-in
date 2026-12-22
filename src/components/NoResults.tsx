import Link from "next/link";
import type { LocalDateTime } from "@/lib/activenet/types";
import { parseSearchParams, toFilters } from "@/lib/params";
import { getAreaSchedule } from "@/lib/schedule";
import { filterSessions } from "@/models/filters";
import { AREA_PATH, type Area } from "@/models/session";
import { LinkPending } from "./LinkPending";
import styles from "./Search.module.css";

/** One way on from an empty result. */
export interface WayOn {
  /** Why it's worth a tap: "The library has 68 sessions that match." */
  why: string;
  /** The button when it's the best one: "See library sessions". */
  button: string;
  /** Its name in the line under the button: "search registered programs". */
  link: string;
  href: string;
}

/** "68 sessions", "1 session". */
export const sessionCount = (n: number) =>
  `${n.toLocaleString("en-CA")} ${n === 1 ? "session" : "sessions"}`;

/** The same words on another session list, if it has them (from the shared daily schedule). */
export async function onOtherList(
  q: string,
  area: Area,
  now: LocalDateTime,
): Promise<WayOn | null> {
  const words = q.trim();
  if (!words) return null;
  const { sessions } = await getAreaSchedule(area);
  const count = filterSessions(sessions, toFilters(parseSearchParams({ q: words })), now).length;
  if (count === 0) return null;
  const href = `${AREA_PATH[area]}?${new URLSearchParams({ q: words })}`;
  return area === "library"
    ? {
        why: `The library has ${sessionCount(count)} that match.`,
        button: "See library sessions",
        link: "see library sessions",
        href,
      }
    : {
        why: `Drop-in has ${sessionCount(count)} that match.`,
        button: "See drop-in sessions",
        link: "see drop-in sessions",
        href,
      };
}

/**
 * Under "No drop-in sessions for “book”": one sentence, one button (the first way on), and the
 * next one as a quiet link. One thing to do, rather than a menu to work out.
 */
export function NoResults({ ways }: { ways: (WayOn | null | false | "")[] }) {
  const [best, next] = ways.filter((way): way is WayOn => Boolean(way));
  if (!best) {
    return (
      <p className="muted">
        Nothing is listed right now. The City publishes about 6 to 8 weeks ahead.
      </p>
    );
  }
  return (
    <>
      <p className={styles.noResultsWhy}>{best.why}</p>
      <Link href={best.href} className={styles.noResultsButton}>
        {best.button}
        <LinkPending />
      </Link>
      {next && (
        <p className={styles.noResultsOr}>
          Or <Link href={next.href}>{next.link}</Link>
        </p>
      )}
    </>
  );
}
