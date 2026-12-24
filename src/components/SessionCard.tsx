import type { LocalDateTime } from "@/lib/activenet/types";
import {
  displayTitle,
  formatTimeRange,
  sessionWhen,
  shortRoom,
  startsWithinADay,
} from "@/lib/format";
import { iconFor, iconTint } from "@/models/activities";
import { type Audience, audienceLabel, type Session } from "@/models/session";
import { BOOK_ICON, PIN_ICON, TextIcon } from "./ButtonIcon";
import { DetailsLink } from "./DetailsPreview";
import { CardSpots, EnrollPanel } from "./EnrollPanel";
import styles from "./SessionCard.module.css";
import { StartsLabel } from "./StartsLabel";

/** "Ages 18+", "Preschool": who it's for, tinted by group. At the right of every card, under any spots. */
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
  const icon = iconFor(session.title, session.type);
  // Who it's for, like a registered program's ages (the popup has the City's exact ages).
  const ages = audienceLabel(session);
  const { book } = session;
  // The City's own short form, as on registered programs.
  const shortName = session.centreName.replace(/ Community Centre$/, " Cmty Centre");
  return (
    <article className={`${styles.card} ${styles.session}`} aria-label={`${title}, ${time}`}>
      {/* No Drop-in or Library pill: every card in a list would say the same (the popup says
          it). Only enroll sessions differ, and their spots and button show it. No Share or
          Add to calendar here either; the popup has them. */}
      <div className={styles.grid} data-enroll={session.type === "enroll" || undefined}>
        <div className={styles.when}>
          <p className={styles.time}>
            <time dateTime={session.start.replace(" ", "T")}>{time}</time>
          </p>
          {startsWithinADay(session.start, now) && (
            <StartsLabel
              start={session.start}
              end={session.end}
              renderedAt={now}
              className={styles.soon}
              dot
            />
          )}
        </div>
        {(session.type === "enroll" || ages) && (
          <div className={styles.facts}>
            {session.type === "enroll" && <CardSpots activityId={session.activityId} />}
            {ages && <AgesPill label={ages} tone={session.audience} />}
          </div>
        )}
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
        <div className={styles.place}>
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
              <span className={styles.centre}>
                <span className={shortName === session.centreName ? undefined : styles.fullName}>
                  {session.centreName}
                </span>
                {/* On a phone, so a long name stays on one line; screen readers get the full one. */}
                {shortName !== session.centreName && (
                  <span className={styles.shortName} aria-hidden="true">
                    {shortName}
                  </span>
                )}
              </span>
              {/* The popup has the City's full list of rooms. */}
              {session.facility && (
                <span className={styles.facility}>
                  <span className="visually-hidden">, </span>
                  {shortRoom(session.facility)}
                </span>
              )}
            </span>
          </p>
        </div>
        {session.type === "enroll" && (
          <div className={styles.enroll}>
            <EnrollPanel activityId={session.activityId} cityUrl={session.url} />
          </div>
        )}
      </div>
    </article>
  );
}
