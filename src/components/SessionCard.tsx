import type { LocalDateTime } from "@/lib/activenet/types";
import { displayTitle, formatTimeRange, sessionWhen, startsLabel } from "@/lib/format";
import { iconFor, iconTint } from "@/models/activities";
import { type Audience, audienceLabel, type Session } from "@/models/session";
import { BOOK_ICON, PIN_ICON, TextIcon } from "./ButtonIcon";
import { DetailsLink } from "./DetailsPreview";
import { CardSpots, EnrollPanel } from "./EnrollPanel";
import styles from "./SessionCard.module.css";
import { TypeBadge } from "./TypeBadge";

/** "Ages 18+", "Preschool": who it's for, tinted by group. Under the type or spots pill on every card. */
export function AgesPill({ label, tone }: { label: string; tone: Audience | null }) {
  return (
    <p className={styles.ages} data-tone={tone ?? undefined}>
      {label}
    </p>
  );
}

/** "Kindred by Octavia E. Butler" with the title as a <cite>; on cards and in the popup. */
export function BookTitle({ book }: { book: string }) {
  const by = book.lastIndexOf(" by ");
  return (
    <>
      <cite>{book.slice(0, by)}</cite>
      {book.slice(by)}
    </>
  );
}

/** One result. Time first and largest, centre second, then spots and Enroll for "enroll" sessions. */
export function SessionCard({
  session,
  now,
  heading: Heading = "h3",
}: {
  session: Session;
  /** Toronto time when the page was rendered, for "On now" / "Starts in". */
  now: LocalDateTime;
  /** One level under the heading it sits below. */
  heading?: "h3" | "h4";
}) {
  const title = displayTitle(session.title);
  const time = formatTimeRange(session.start, session.end);
  // shortcut: computed at render time, so it can be a few minutes stale if the page sits open; move to a client tick if users notice.
  const soon = startsLabel(session.start, session.end, now);
  const icon = iconFor(session.title, session.type);
  // Who it's for, like a registered program's ages (the popup has the City's exact ages).
  const ages = audienceLabel(session);
  const { book } = session;
  return (
    <article className={styles.card} aria-label={`${title}, ${time}`}>
      {/* Two columns. Left: the time and "On now · until…", then the name. Right: how you get in (a
          Drop-in pill, live spots for enroll sessions, or a Library pill: only most library
          programs are first come, first served, so it does not say how), the ages right under
          it. With no ages the name takes the full width. No Share here; the popup has it. */}
      <div className={styles.grid}>
        <div className={styles.whenBlock}>
          <p className={styles.time}>
            <time dateTime={session.start.replace(" ", "T")}>{time}</time>
          </p>
          {soon && (
            <p className={styles.soon} data-tone={soon.tone}>
              {soon.tone === "now" && <span className="live-dot" aria-hidden="true" />}
              {soon.text}
            </p>
          )}
        </div>
        <div className={styles.facts}>
          {session.type === "enroll" ? (
            <CardSpots activityId={session.activityId} />
          ) : (
            <TypeBadge type={session.type} className={styles.typeBadge} />
          )}
          {ages && <AgesPill label={ages} tone={session.audience} />}
        </div>
        <Heading className={styles.title}>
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
        </Heading>
      </div>
      {/* No Add to calendar here: it's in the details popup, so the card stays uncluttered. */}
      {book && (
        <p className={`${styles.where} ${styles.book}`}>
          <span aria-hidden="true">
            <TextIcon d={BOOK_ICON} />
          </span>
          <span className={styles.whereText}>
            <BookTitle book={book} />
          </span>
        </p>
      )}
      <p className={styles.where}>
        <span aria-hidden="true">
          <TextIcon d={PIN_ICON} />
        </span>
        {/* One column beside the pin, so every line (a wrapped name, the room) lines up. */}
        <span className={styles.whereText}>
          {/* Plain text: a tap opens the details like the rest of the card. It used to add
              the centre to the filter, which only a hover tooltip said; the popup's
              "More at …" link goes to the centre's sessions instead. */}
          <span className={styles.centre}>{session.centreName}</span>
          {/* The room on its own line under the centre's name, so it never splits after a "·". */}
          {session.facility && (
            <span className={styles.facility}>
              <span className="visually-hidden">, </span>
              {session.facility}
            </span>
          )}
        </span>
      </p>
      {session.type === "enroll" && (
        <EnrollPanel activityId={session.activityId} cityUrl={session.url} />
      )}
    </article>
  );
}
