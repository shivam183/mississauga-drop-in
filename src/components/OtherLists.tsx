import Link from "next/link";
import { AREA_PATH } from "@/models/session";
import { LinkPending } from "./LinkPending";
import styles from "./Search.module.css";

const LISTS = [
  { path: AREA_PATH.dropin, label: "Drop-in" },
  { path: "/registered", label: "Registered" },
  { path: AREA_PATH.library, label: "Library" },
];

/**
 * When a search finds nothing: the same words on the other two lists. "Swimming lessons" are
 * registered programs and "storytime" is at the library. Only the words go along, as the lists'
 * filters differ. No counts: they could cost requests to the City.
 */
export function OtherLists({ q, from }: { q: string; from: string }) {
  const words = q.trim();
  if (!words) return null;
  return (
    <nav aria-labelledby="other-lists" className={styles.otherLists}>
      <p id="other-lists">Look for &ldquo;{words}&rdquo; in</p>
      {LISTS.filter((list) => list.path !== from).map(({ path, label }) => (
        <Link
          key={path}
          href={`${path}?${new URLSearchParams({ q: words })}`}
          className={styles.otherList}
        >
          {label}
          <LinkPending />
        </Link>
      ))}
    </nav>
  );
}
