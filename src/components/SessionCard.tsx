import Link from "next/link";
import type { LocalDateTime } from "@/lib/activenet/types";
import { displayTitle, formatDate, formatTimeRange, sessionWhen, startsLabel } from "@/lib/format";
import { EMPTY_SEARCH, hrefWith } from "@/lib/params";
import { iconFor, iconTint } from "@/models/activities";
import { AREA_PATH, areaOf, audienceLabel, type Session } from "@/models/session";
import { DetailsLink } from "./DetailsPreview";
import { EnrollPanel } from "./EnrollPanel";
import { LinkPending } from "./LinkPending";
import styles from "./SessionCard.module.css";
import { ShareButton } from "./ShareButton";

/** One result. Time first and largest, centre second, then spots and Enroll for "enroll" sessions. */
export function SessionCard({
  session,
  centreHref,
  now,
}: {
  session: Session;
  /** Where the centre name goes: the list filtered to that centre. */
  centreHref: string;
  /** Toronto time when the page was rendered, for "On now" / "Starts in". */
  now: LocalDateTime;
}) {
  const title = displayTitle(session.title);
  const time = formatTimeRange(session.start, session.end);
  const day = session.start.slice(0, 10);
  // shortcut: computed at render time, so it can be a few minutes stale if the page sits open; move to a client tick if users notice.
  const soon = startsLabel(session.start, session.end, now);
  const icon = iconFor(session.title);
  // Who it's for, like a registered program's ages (the popup has the City's exact ages).
  const ages = audienceLabel(session);
  // No type badge on cards: enroll cards have their Enroll button, the rest are drop-ins (or,
  // on /library, library programs); the popup still names the type.
  // Beside Share where the row has room, else at the end of the 📍 line (CSS shows one).
  const agePill = (place: string) =>
    ages && (
      <span className={`${styles.ages} ${place}`} data-tone={session.audience ?? undefined}>
        {ages}
      </span>
    );
  // A long time ("11:30 AM – 1:30 PM", 17+ characters) needs more room beside the
  // age pill; measured on every card, shorter ones ("10 AM – 12 PM") always fit.
  const longTime = time.length >= 17;
  return (
    <article
      className={`${styles.card} ${longTime ? styles.longTime : ""}`}
      aria-label={`${title}, ${time}`}
    >
      <div className={styles.top}>
        <p className={styles.time}>
          <time dateTime={session.start.replace(" ", "T")}>{time}</time>
        </p>
        <div className={styles.actions}>
          {agePill(styles.agesTop)}
          <ShareButton
            title={title}
            text={[title, `${formatDate(day)}, ${time}`, session.centreName].join("\n")}
            // Opens our list showing just this session, with live spots and Enroll.
            href={hrefWith(AREA_PATH[areaOf(session.type)], EMPTY_SEARCH, { session: session.id })}
          />
        </div>
      </div>
      {soon && (
        <p className={styles.soon} data-tone={soon.tone}>
          {soon.text}
        </p>
      )}
      <h3 className={styles.title}>
        {icon && (
          <span aria-hidden="true" className={styles.icon} data-tint={iconTint(icon)}>
            {icon}
          </span>
        )}
        {/* Opens the details popup, which shows this card's name, time and place straight away. */}
        <DetailsLink
          preview={{
            href: `/activity/${session.activityId}?session=${session.id}`,
            type: session.type,
            title,
            when: sessionWhen(session.start, session.end, now.slice(0, 10)),
            where: session.facility
              ? `${session.centreName} · ${session.facility}`
              : session.centreName,
          }}
        >
          {title}
        </DetailsLink>
      </h3>
      {/* No Add to calendar here: it's in the details popup, so the card stays uncluttered. */}
      <p className={styles.where}>
        <span aria-hidden="true">📍</span>
        {/* One column beside the pin, so every line (a wrapped name, the room) lines up. */}
        <span className={styles.whereText}>
          <Link
            className={styles.centre}
            href={centreHref}
            title={`Add ${session.centreName} to the filter`}
          >
            {session.centreName}
            <LinkPending />
          </Link>
          {/* The room on its own line under the centre's name, so it never splits after a "·". */}
          {session.facility && (
            <span className={styles.facility}>
              <span className="visually-hidden">, </span>
              {session.facility}
            </span>
          )}
          {agePill(styles.agesInline)}
        </span>
      </p>
      {session.type === "enroll" && (
        <EnrollPanel activityId={session.activityId} cityUrl={session.url} />
      )}
    </article>
  );
}
