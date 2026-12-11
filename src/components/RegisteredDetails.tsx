import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { formatMonthDay } from "@/lib/format";
import { getProgram, type ProgramDetails as Details } from "@/lib/registered";
import { iconFor, iconTint } from "@/models/activities";
import { openingsText } from "@/models/availability";
import { formatDateSpan, splitMeeting, type Fee } from "@/models/registered";
import { BackLink, DayLine, Facts, Notes, Paragraphs, Warning, WhereRow } from "./ActivityDetails";
import styles from "./ActivityDetails.module.css";
import { DETAILS_TITLE_ID } from "./detailsIds";
import { PreviewShown } from "./DetailsPreview";
import { EnrollButton } from "./EnrollButton";
import { ButtonIcon, WEB_ICON } from "./ButtonIcon";
import { ExternalLink } from "./ExternalLink";
import { ShareButton } from "./ShareButton";
import { SpotsPill } from "./SpotsLeft";
import { TypeBadge } from "./TypeBadge";

/** Both /registered/{id} routes: the popup and the full page. */
export type RegisteredRouteProps = { params: Promise<{ id: string }> };

/** "170708" -> 170708; anything else -> NaN (getProgram then returns null, the not-found page). */
export const parseRegisteredId = (raw: string) => (/^\d{1,12}$/.test(raw) ? Number(raw) : NaN);

/** Loads the program for a route (or shows not-found) and renders its details. */
export async function RegisteredDetailsRoute({
  params,
  close,
  page = false,
}: RegisteredRouteProps & { close: ReactNode; page?: boolean }) {
  const { id } = await params;
  const program = await getProgram(parseRegisteredId(id));
  if (!program) notFound();
  return <RegisteredDetails program={program} close={close} page={page} />;
}

/** "6 openings", "Full", or nothing when the City doesn't say. */
function spotsText({ spaces }: Details): string {
  if (spaces.level === "full") return "Full";
  if (spaces.level === "unknown") return "";
  return openingsText(spaces.count);
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Fees as a table. "Resident, member" … "Non-resident, non-member" become a
 * grid (residency by membership); anything else is one row per fee.
 */
function FeeTable({ fees }: { fees: Fee[] }) {
  const pairs = fees.map((f) => f.label.split(/\s*,\s*/));
  const grid = pairs.every((p) => p.length === 2);
  const rows = grid ? [...new Set(pairs.map((p) => p[0]))] : [];
  const cols = grid ? [...new Set(pairs.map((p) => p[1]))] : [];
  const price = (row: string, col: string) =>
    fees[pairs.findIndex((p) => p[0] === row && p[1] === col)]?.price ?? "–";
  // A grid only when it has more than one column and every cell is filled.
  if (grid && cols.length > 1 && rows.length * cols.length === fees.length) {
    return (
      <table className={styles.fees}>
        <thead>
          <tr>
            <th scope="col">Fees</th>
            {cols.map((c) => (
              <th key={c} scope="col">
                {capitalize(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <th scope="row">{r}</th>
              {cols.map((c) => (
                <td key={c}>{price(r, c)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return (
    <table className={styles.fees}>
      <thead>
        <tr>
          <th scope="col">Fees</th>
          <th scope="col">Price</th>
        </tr>
      </thead>
      <tbody>
        {fees.map((f) => (
          <tr key={`${f.label}${f.price}`}>
            <th scope="row">{f.label || "Fee"}</th>
            <td>{f.price}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * A program's popup content, also the full /registered/{id} page: when it
 * meets, fees, spots, what it is and where, with Enroll pinned at the bottom.
 */
export function RegisteredDetails({
  program,
  close,
  page = false,
}: {
  program: Details;
  close: ReactNode;
  /** The full page: the name is the page's h1. */
  page?: boolean;
}) {
  const { info, meetings, fees, enroll } = program;
  // Under a real button the City's page is a plain link; otherwise it's the button.
  const cityIsLink =
    enroll.state === "enroll" || enroll.state === "opens" || enroll.state === "waitlist";
  const centreName = info.centre?.name ?? "";
  const Heading = page ? "h1" : "h2";
  // Sections sit one level under the name: h2 on the full page, h3 in the popup.
  const Section = page ? "h2" : "h3";
  const spots = spotsText(program);
  // The program's dates; without them, its one meeting's (they're the same thing then).
  const dates =
    formatDateSpan(info.firstDate, info.lastDate) ||
    (meetings.length === 1 ? meetings[0].dates : "");
  const when = meetings.length > 0 ? meetings : dates ? [{ time: "", dates }] : [];
  const icon = iconFor(info.name);
  const tint = iconTint(icon);
  // The City's exception dates, as their own warning: its notes can miss some.
  // "Mar 26", "Mar 26 and May 7", "Mar 26, Apr 9 and May 7": every one is skipped.
  const days = program.skipped.map(formatMonthDay);
  const skipped =
    days.length > 0
      ? `Doesn't run on ${days.length > 1 ? `${days.slice(0, -1).join(", ")} and ${days.at(-1)}` : days[0]}.`
      : "";
  const classes = info.sessionCount && info.sessionCount > 1 ? `${info.sessionCount} classes` : "";
  const spanLabel = [dates, classes].filter(Boolean).join(" · ");
  const firstWhen = when[0] ? [when[0].time, when[0].dates].filter(Boolean).join(" · ") : "";

  return (
    <>
      <PreviewShown />
      {page && <BackLink href="/registered">All registered programs</BackLink>}
      <div className={styles.head}>
        <TypeBadge type="program" />
        <div className={styles.headActions}>
          <ShareButton
            className={styles.iconLink}
            title={info.name}
            text={[info.name, firstWhen, centreName].filter(Boolean).join("\n")}
            href={`/registered/${program.id}`}
          />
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
          {info.name}
        </Heading>
        <Facts info={info} season />

        <section className={styles.session} data-tint={tint} aria-label="When and where">
          {/* As a session's: the dates and how many classes, spots top right; then
              each meeting's days and time, with its dates only where they differ. */}
          {(spanLabel || spots) && (
            <div className={styles.top}>
              <DayLine text={spanLabel} />
              {spots && (
                <SpotsPill level={program.spaces.level} entrance>
                  {spots}
                </SpotsPill>
              )}
            </div>
          )}
          {when.map((m) => {
            const { days, clock } = splitMeeting(m.time);
            const own = m.dates && m.dates !== dates ? m.dates : "";
            const label = [days, own].filter(Boolean).join(" · ");
            return (
              (label || clock) && (
                <div key={`${m.time}|${m.dates}`} className={styles.meeting}>
                  {label && <p className={styles.meetingDays}>{label}</p>}
                  {clock && <p className={styles.when}>{clock}</p>}
                </div>
              )
            );
          })}
          {centreName && (
            <WhereRow
              centreName={centreName}
              info={info}
              calendarHref={
                program.calendar.length > 0 ? `/registered/${program.id}/calendar` : undefined
              }
            />
          )}
        </section>

        {fees.length > 0 && (
          <section className={styles.feesSection} aria-label="Fees">
            <FeeTable fees={fees} />
            {program.plan && (
              <p className={styles.plan}>
                <strong>Payment plan:</strong> {program.plan}
              </p>
            )}
          </section>
        )}

        {/* After the fees: the days it doesn't run, then the City's notes ("in the Mattamy Dome…"). */}
        {skipped && (
          <section aria-labelledby="details-days-off">
            <Section id="details-days-off" className={styles.heading}>
              Days off
            </Section>
            <Warning text={skipped} />
          </section>
        )}

        {info.notes && (
          <section aria-labelledby="details-notes">
            <Section id="details-notes" className={styles.heading}>
              Good to know
            </Section>
            <Notes text={info.notes} />
          </section>
        )}

        {info.description && (
          <section aria-labelledby="details-about">
            <Section id="details-about" className={styles.heading}>
              About
            </Section>
            <Paragraphs text={info.description} />
          </section>
        )}
      </div>

      <div className={styles.bar}>
        <EnrollButton
          state={enroll}
          cityUrl={program.cityUrl}
          reminderHref={`/registered/${program.id}/reminder`}
        />
        {/* "unknown" already shows "Check on ActiveMississauga"; under a real button this is a plain link. */}
        {enroll.state !== "unknown" && (
          <ExternalLink
            className={cityIsLink ? styles.cityLink : styles.cityButton}
            href={program.cityUrl}
          >
            {/* Only as a button: under a real one it's a quiet link. */}
            {!cityIsLink && <ButtonIcon d={WEB_ICON} />}
            View on ActiveMississauga <span aria-hidden="true">↗</span>
          </ExternalLink>
        )}
      </div>
    </>
  );
}
