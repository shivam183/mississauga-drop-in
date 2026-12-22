import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getActivity, type Activity } from "@/lib/activity";
import type { LocalDateTime } from "@/lib/activenet/types";
import { toTorontoLocal } from "@/lib/dates";
import { centrePath } from "@/lib/centres";
import {
  displayTitle,
  formatDate,
  formatDateTime,
  formatDayHeading,
  formatMonthDay,
  formatTimeRange,
  shareWhen,
  startsWithinADay,
  weekdayName,
} from "@/lib/format";
import { EMPTY_SEARCH, hrefWith } from "@/lib/params";
import { activityFor, iconFor, iconTint } from "@/models/activities";
import type { ActivityInfo } from "@/models/activity";
import { lineParts } from "@/models/links";
import { telHref } from "@/models/phones";
import {
  AREA_PATH,
  areaOf,
  parseSessionId,
  type Session,
  type SessionType,
} from "@/models/session";
import styles from "./ActivityDetails.module.css";
import { DETAILS_TITLE_ID } from "./detailsIds";
import { DetailsEnrollButton, DetailsSpots } from "./DetailsEnroll";
import { PreviewShown } from "./DetailsPreview";
import { BOOK_ICON, ButtonIcon, PERSON_ICON, PIN_ICON, TextIcon, WEB_ICON } from "./ButtonIcon";
import { ExternalLink } from "./ExternalLink";
import { CalendarLink } from "./CalendarLink";
import { MapsMenu, type MapApp } from "./MapsMenu";
import { BookTitle } from "./SessionCard";
import { ShareButton } from "./ShareButton";
import { SpotsPill } from "./SpotsLeft";
import { StartsLabel } from "./StartsLabel";
import { TypeBadge } from "./TypeBadge";

/** "167139" -> 167139; anything else -> NaN (getActivity then returns null, the not-found page). */
export function parseActivityId(raw: string): number {
  return /^\d{1,12}$/.test(raw) ? Number(raw) : NaN;
}

/** Both /activity/{id} routes: the popup and the full page. */
export type ActivityRouteProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Loads the activity for a route (or shows not-found) and renders its details. */
export async function ActivityDetailsRoute({
  params,
  searchParams,
  close,
  page = false,
}: ActivityRouteProps & { close: ReactNode; page?: boolean }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const activityId = parseActivityId(id);
  const session = typeof query.session === "string" ? query.session : undefined;
  const activity = await getActivity(activityId, session);
  const gone = await goneSession(activityId, activity, session);
  if (gone) return <GoneDetails gone={gone} close={close} page={page} />;
  if (!activity) notFound();
  return <ActivityDetails activity={activity} selectedId={session} close={close} page={page} />;
}

/**
 * A shared link's session the schedule no longer holds: what its id says, and the
 * activity's name if it still runs. Null if the link has no session, or the activity
 * has it; not found if the session is another activity's or there's nothing to show.
 */
export async function goneSession(activityId: number, activity: Activity | null, id?: string) {
  const shared = parseSessionId(id);
  if (shared && shared.activityId !== activityId) notFound();
  if (!shared) {
    if (!activity) notFound();
    return null;
  }
  if (activity?.sessions.some((s) => s.id === id)) return null;
  const title = activity?.sessions[0].title;
  return {
    ...shared,
    // getActivity skips the City's details for a gone session: the name is the title's.
    name: title && displayTitle(title),
    title,
    stillRuns: activity !== null,
    // After getActivity, which waited for the request: "now" is never a prerender's.
    now: toTorontoLocal(new Date()),
  };
}

/** "The Sat Dec 5, 7 PM session has finished." for a shared session that isn't upcoming. */
function missedText(start: LocalDateTime, now: string): string {
  return `The ${formatDateTime(start)} session ${start < now ? "has finished" : "is no longer on the schedule"}.`;
}

/**
 * The red note on a shared session that's over, with a link under the text searching
 * for more of the activity on its list. The search is the session's title, so every word matches its sessions.
 */
function FinishedNotice({
  text,
  name,
  title,
  type,
}: {
  text: string;
  name?: string;
  title?: string;
  type: SessionType;
}) {
  const q = title && displayTitle(title);
  return (
    <div className={styles.notice} role="status">
      <Icon d={STOP_ICON} />
      <div className={styles.noticeBody}>
        <p>{text}</p>
        {q && (
          <Link href={hrefWith(AREA_PATH[areaOf(type)], EMPTY_SEARCH, { q })}>
            Find more {name || q} sessions
          </Link>
        )}
      </div>
    </div>
  );
}

/**
 * A shared link whose session is over and gone from the schedule: say so, and point
 * to what's on (more of this activity if it still runs). Not its next session in its
 * place: that reads as the shared one.
 */
function GoneDetails({
  gone: { type, start, name, title, stillRuns, now },
  close,
  page,
}: {
  gone: NonNullable<Awaited<ReturnType<typeof goneSession>>>;
  close: ReactNode;
  page: boolean;
}) {
  const area = areaOf(type);
  const list = AREA_PATH[area];
  const Heading = page ? "h1" : "h2";
  return (
    <>
      <PreviewShown />
      {page && (
        <BackLink href={list}>
          {area === "library" ? "All library programs" : "All drop-ins"}
        </BackLink>
      )}
      <div className={styles.head}>
        <TypeBadge type={type} />
        <div className={styles.headActions}>{close}</div>
      </div>
      <div className={styles.body}>
        <Heading id={DETAILS_TITLE_ID} className={styles.name}>
          {name || "Session finished"}
        </Heading>
        <FinishedNotice text={missedText(start, now)} name={name} title={title} type={type} />
        {!stillRuns && (
          <div className={styles.more}>
            <Link className={styles.pill} href={list}>
              Find upcoming sessions <span aria-hidden="true">→</span>
            </Link>
          </div>
        )}
      </div>
    </>
  );
}

/**
 * The box's day line ("Dec 6 – Feb 4 · 39 classes"): wraps only between parts, never
 * inside a date, and a part that starts a new line drops its "·" (clipped by .day).
 * The "·" is real text, not CSS, so screen readers and copying keep it.
 */
export function DayLine({ text }: { text: string }) {
  return (
    <p className={styles.day}>
      <span className={styles.dayParts}>
        {text.split(" · ").map((part, i) => (
          <span key={part}>
            {/* In the text, so it's read and copied; its spaces collapse in the box. */}
            <span className={styles.dot}>{i > 0 && " · "}</span>
            {part}
          </span>
        ))}
      </span>
    </p>
  );
}

/**
 * The full page's way out, above the head: a labelled link to the list, not ✕.
 * Whoever opens a shared link never opened anything, so there's nothing to close.
 */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={styles.back}>
      <span aria-hidden="true">←</span> {children}
    </Link>
  );
}

const UPCOMING = 4;

/**
 * Under the name: who can come as chips (the ages, and "Male" / "Female" when the
 * City limits it), then the rest as plain text ("Sports"). A program also names
 * its season ("2026/27 Winter Camps"); a drop-in's season is in its Upcoming summary.
 */
export function Facts({ info, season = false }: { info: ActivityInfo | null; season?: boolean }) {
  if (!info) return null;
  // "Ages 16+", but "All ages" as the City says it.
  const ages = /^\d/.test(info.ages) ? `Ages ${info.ages}` : info.ages;
  const rest = [info.category, season ? info.season : ""].filter(Boolean);
  if (!ages && !info.gender && rest.length === 0) return null;
  return (
    <p className={styles.facts}>
      {ages && (
        <span className={styles.age}>
          <span aria-hidden="true">
            <TextIcon d={PERSON_ICON} />{" "}
          </span>
          {ages}
        </span>
      )}
      {info.gender && <span className={styles.age}>{info.gender}</span>}
      {rest.length > 0 && <span className={styles.factText}>{rest.join(" · ")}</span>}
    </p>
  );
}

/** "Fall 2026 · Every Tuesday until Dec 29 · 9 sessions this season", or as much of it as is known. */
function runSummary(sessions: Session[], info: ActivityInfo | null): string {
  const days = new Set(sessions.map((s) => weekdayName(s.start.slice(0, 10))));
  const every =
    sessions.length > 1 && days.size === 1 && info?.lastDate
      ? `Every ${[...days][0]} until ${formatMonthDay(info.lastDate)}`
      : "";
  const count =
    info?.sessionCount && info.sessionCount > 1 ? `${info.sessionCount} sessions this season` : "";
  return [info?.season, every, count].filter(Boolean).join(" · ");
}

/**
 * The centre for a maps app. Name and address find the app's own listing
 * (photos, hours); coordinates only drop a bare pin, so they're the fallback
 * without an address.
 */
function mapPlace(centreName: string, info: ActivityInfo | null): string {
  const centre = info?.centre;
  const name = centre?.name ?? centreName;
  if (centre?.address) return `${name}, ${centre.address}`;
  if (centre?.lat != null && centre.lng != null) return `${centre.lat},${centre.lng}`;
  return `${name}, Mississauga, ON`;
}

/** Directions in each maps app, for the Directions menu. */
function mapApps(centreName: string, info: ActivityInfo | null): MapApp[] {
  const place = encodeURIComponent(mapPlace(centreName, info));
  const { lat, lng } = info?.centre ?? {};
  return [
    {
      id: "google",
      label: "Google Maps",
      href: `https://www.google.com/maps/dir/?api=1&destination=${place}`,
    },
    { id: "apple", label: "Apple Maps", href: `https://maps.apple.com/?daddr=${place}` },
    {
      id: "waze",
      label: "Waze",
      // Waze's search is weaker than its coordinates.
      href:
        lat != null && lng != null
          ? `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`
          : `https://waze.com/ul?q=${place}&navigate=yes`,
    },
  ];
}

/** "Churchill Meadows Community Centre" -> "Churchill Meadows" */
const shortCentre = (name: string) => name.replace(/\s+(Community|Recreation) Centre$/i, "");

/**
 * The details popup's content, also the full /activity/{id} page. `selectedId`
 * is the session that was tapped (Session.id); otherwise the next one.
 */
export function ActivityDetails({
  activity,
  selectedId,
  close,
  page = false,
}: {
  activity: Activity;
  /** The full page: the name is the page's h1. */
  page?: boolean;
  selectedId?: string;
  /** The popup's ✕ (closes it); null on the full page, which has a BackLink instead. */
  close: ReactNode;
}) {
  const { sessions, info, now } = activity;
  const shown = sessions.find((s) => s.id === selectedId) ?? sessions[0];
  // A shared link's session that's over: its details still, marked finished, without its actions.
  const over = shown.end <= now;
  const upcoming = sessions.filter((s) => s.end > now);
  const name = info?.name || displayTitle(shown.title);
  // Drop-in and library activities run many times; an enroll session is its own activity.
  const enroll = shown.type === "enroll";
  const library = shown.type === "library";
  const others = enroll ? [] : upcoming.filter((s) => s !== shown).slice(0, UPCOMING);
  const summary = enroll || upcoming.length === 0 ? "" : runSummary(upcoming, info);
  // The chips' pages (/swim) list community centres only.
  const chip = library ? null : activityFor(shown.title);
  const icon = iconFor(shown.title, shown.type);
  const tint = iconTint(icon);
  const Heading = page ? "h1" : "h2";
  // Sections sit one level under the name: h2 on the full page, h3 in the popup.
  const Section = page ? "h2" : "h3";

  return (
    <>
      <PreviewShown />
      {page &&
        (library ? (
          <BackLink href="/library">All library programs</BackLink>
        ) : (
          <BackLink href="/">All drop-ins</BackLink>
        ))}
      <div className={styles.head}>
        <TypeBadge type={shown.type} />
        <div className={styles.headActions}>
          {!over && (
            <ShareButton
              className={styles.iconLink}
              title={name}
              text={[
                name,
                // The date, not "Today": the message may be read another day.
                shareWhen(shown.start, shown.end),
                shown.centreName,
              ].join("\n")}
              // This page: whoever opens it gets these details (the full page).
              href={`/activity/${shown.activityId}?session=${shown.id}`}
            />
          )}
          {close}
        </div>
      </div>
      <div className={styles.body}>
        <Heading id={DETAILS_TITLE_ID} className={styles.name}>
          {icon && (
            <span aria-hidden="true" className={styles.nameIcon} data-tint={tint}>
              {icon}
            </span>
          )}
          {name}
        </Heading>
        <Facts info={info} />

        {over && (
          <FinishedNotice
            text="This session has finished."
            name={name}
            title={shown.title}
            type={shown.type}
          />
        )}

        <section className={styles.session} data-tint={tint} aria-label="This session">
          {/* The day, with spots top right as on the cards; the time large under it,
              then "On now" or "Starts in…". */}
          <div className={styles.top}>
            <DayLine text={formatDayHeading(shown.start.slice(0, 10), now.slice(0, 10))} />
            {over ? null : enroll ? (
              <DetailsSpots activityId={shown.activityId} className={styles.spots} />
            ) : (
              info?.capacity != null && (
                // Where an enroll session's spots go, but quiet and no ↻: a size, not a live count.
                <SpotsPill level="unknown" quiet>
                  {info.capacity === "unlimited" ? "No limit" : `Capacity ${info.capacity}`}
                </SpotsPill>
              )
            )}
          </div>
          <p className={styles.when}>
            <time dateTime={shown.start.replace(" ", "T")}>
              {formatTimeRange(shown.start, shown.end)}
            </time>
          </p>
          {/* Over: the notice above says so. */}
          {!over && startsWithinADay(shown.start, now) && (
            <StartsLabel
              start={shown.start}
              end={shown.end}
              renderedAt={now}
              className={styles.soon}
            />
          )}
          <WhereRow
            centreName={shown.centreName}
            facility={shown.facility}
            info={info}
            calendarHref={
              over ? undefined : `/activity/${shown.activityId}/calendar?session=${shown.id}`
            }
          />
        </section>

        {/* The City's notes are mostly how you get in ("No registration…"): before the rest.
            A book club's book for this session comes first. */}
        {(shown.book || info?.notes) && (
          <section aria-labelledby="details-notes" className={styles.goodToKnow}>
            <Section id="details-notes" className={styles.heading}>
              Good to know
            </Section>
            {shown.book && (
              <p className={styles.book}>
                <span aria-hidden="true">
                  <TextIcon d={BOOK_ICON} />
                </span>
                <span>
                  <span className={styles.bookLabel}>Book for this session</span>
                  {/* Title and author find the book. Not on cards, where it'd catch taps meant for the card. */}
                  <ExternalLink
                    href={`https://www.google.com/search?q=${encodeURIComponent(shown.book)}`}
                  >
                    <BookTitle book={shown.book} /> <span aria-hidden="true">↗</span>
                  </ExternalLink>
                </span>
              </p>
            )}
            {info?.notes && <Notes text={info.notes} />}
          </section>
        )}

        {others.length > 0 && (
          <section aria-labelledby="details-upcoming">
            <Section id="details-upcoming" className={styles.heading}>
              Upcoming
            </Section>
            <ul className={styles.upcoming}>
              {others.map((s) => (
                <li key={s.id}>
                  <span>{formatDate(s.start.slice(0, 10))}</span>
                  <span>{formatTimeRange(s.start, s.end)}</span>
                </li>
              ))}
            </ul>
            {summary && <p className={styles.summary}>{summary}</p>}
          </section>
        )}

        {info?.description && (
          <section aria-labelledby="details-about">
            <Section id="details-about" className={styles.heading}>
              About
            </Section>
            <Paragraphs text={info.description} />
          </section>
        )}

        <section aria-labelledby="details-more">
          <Section id="details-more" className={styles.heading}>
            See more
          </Section>
          <div className={styles.more}>
            {chip && (
              <Link className={styles.pill} href={`/${chip.slug}`}>
                <span
                  aria-hidden="true"
                  className={styles.pillIcon}
                  data-tint={iconTint(chip.icon)}
                >
                  {chip.icon}
                </span>
                More {chip.label.toLowerCase()} sessions <span aria-hidden="true">→</span>
              </Link>
            )}
            <Link
              className={styles.pill}
              href={
                // Centre pages list community centres' sessions; a library's are on /library.
                (!library && centrePath(shown.centreId)) ||
                hrefWith(AREA_PATH[areaOf(shown.type)], EMPTY_SEARCH, {
                  centreIds: [shown.centreId],
                })
              }
            >
              <span aria-hidden="true" className={styles.pillIcon}>
                📍
              </span>
              More at {shortCentre(shown.centreName)} <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>
      </div>

      <div className={styles.bar}>
        {enroll && !over && (
          <DetailsEnrollButton
            activityId={shown.activityId}
            cityUrl={shown.url}
            whenFull={
              // Not "with openings": only the sessions on screen have their spots looked up.
              <Link
                className={styles.cityButton}
                href={
                  chip
                    ? `/${chip.slug}`
                    : hrefWith(AREA_PATH[areaOf(shown.type)], EMPTY_SEARCH, {
                        q: displayTitle(shown.title),
                      })
                }
              >
                See other {chip ? `${chip.label.toLowerCase()} ` : ""}sessions
              </Link>
            }
          />
        )}
        {shown.url && (
          <ExternalLink className={enroll ? styles.cityLink : styles.cityButton} href={shown.url}>
            {/* Only as a button: under Enroll it's a quiet link. */}
            {!enroll && <ButtonIcon d={WEB_ICON} />}
            View on ActiveMississauga <span aria-hidden="true">↗</span>
          </ExternalLink>
        )}
      </div>
    </>
  );
}

const DIRECTIONS_ICON = "M3 11l18-8-8 18-2-8z";
const PHONE_ICON =
  "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z";

/**
 * A pin, "Centre · Room", then Directions (a maps-app menu), Call and Add to calendar as
 * labelled buttons in a row; the details card of a drop-in and of a registered program.
 */
export function WhereRow({
  centreName,
  facility = "",
  info,
  calendarHref,
}: {
  centreName: string;
  facility?: string;
  info: ActivityInfo | null;
  /** An .ics for this session or program; no button without it. */
  calendarHref?: string;
}) {
  const phone = info?.centre?.phone ?? "";
  return (
    <div className={styles.whereRow}>
      {/* As on the card: the pin, then the centre and its room on their own lines, lined up. */}
      <p className={styles.where}>
        <span aria-hidden="true">
          <TextIcon d={PIN_ICON} />
        </span>
        <span>
          <strong className={styles.centre}>{centreName}</strong>
          {facility && (
            <span className={styles.room}>
              <span className="visually-hidden">, </span>
              {facility}
            </span>
          )}
        </span>
      </p>
      {/* Each visible label is part of the button's name ("Directions to …", "Call 905-…"). */}
      <span className={styles.quick}>
        <MapsMenu apps={mapApps(centreName, info)} label={`Directions to ${centreName}`}>
          <Icon d={DIRECTIONS_ICON} />
          Directions
        </MapsMenu>
        {phone && (
          <a
            href={telHref(phone)}
            className={styles.iconLink}
            aria-label={`Call ${phone}`}
            title={`Call ${phone}`}
          >
            <Icon d={PHONE_ICON} />
            Call
          </a>
        )}
        {calendarHref && (
          <CalendarLink href={calendarHref} className={styles.iconLink}>
            Calendar
          </CalendarLink>
        )}
      </span>
    </div>
  );
}

// The "i": a stem and a dot (a zero-length line, so Icon needs round caps to draw it).
/** A stop sign: the session is over. A bar, not ✕: diagonals blur at 20px on a 1x screen. */
const STOP_ICON = "M7.86 2h8.28L22 7.86v8.28L16.14 22H7.86L2 16.14V7.86zM8 12h8";
const INFO_ICON = "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM12 17v-6M12 7.5h.01";

/** "Good to know": the City's notes as a light blue note with an info icon. */
export function Notes({ text }: { text: string }) {
  return (
    <div className={styles.notes}>
      <Icon d={INFO_ICON} />
      <Paragraphs text={text} />
    </div>
  );
}

/** A line of the City's text, its kept links as links (to other sites, in a new tab). */
function LineText({ line }: { line: string }) {
  return lineParts(line).map((part, i) =>
    part.href ? (
      <ExternalLink key={i} href={part.href}>
        {part.text} <span aria-hidden="true">↗</span>
      </ExternalLink>
    ) : (
      part.text
    ),
  );
}

/** The City's text as written: a paragraph per line, and a run of "• " lines as a list. */
export function Paragraphs({ text }: { text: string }) {
  const blocks: (string | string[])[] = [];
  for (const line of text.split("\n")) {
    const item = line.match(/^(?:•\s*|[-*]\s+)(.+)/)?.[1];
    const last = blocks.at(-1);
    if (item === undefined) blocks.push(line);
    else if (Array.isArray(last)) last.push(item);
    else blocks.push([item]);
  }
  return (
    <div className={styles.text}>
      {blocks.map((block, i) =>
        typeof block === "string" ? (
          <p key={i}>
            <LineText line={block} />
          </p>
        ) : (
          <ul key={i}>
            {block.map((item, j) => (
              <li key={j}>
                <LineText line={item} />
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}

// A warning triangle with a "!" (a stem and a zero-length dot, as in the "i").
const WARNING_ICON =
  "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01";

/** "Days off": the days a program doesn't run, as an amber note with a warning sign. */
export function Warning({ text }: { text: string }) {
  return (
    <p className={styles.warning}>
      <Icon d={WARNING_ICON} />
      <span>{text}</span>
    </p>
  );
}

/** A 20px outline icon in the current text colour. */
function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
