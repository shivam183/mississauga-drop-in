import { iconFor, iconTint } from "@/models/activities";
import { spotsLeftText, type EnrollState } from "@/models/availability";
import { agesLabel, type Program } from "@/models/registered";
import { audienceForLabel } from "@/models/session";
import { DetailsLink } from "./DetailsPreview";
import { EnrollButton } from "./EnrollButton";
import panelStyles from "./EnrollPanel.module.css";
import { ProgramWaitlist } from "./ProgramWaitlist";
import styles from "./RegisteredCard.module.css";
import cardStyles from "./SessionCard.module.css";
import { ShareButton } from "./ShareButton";
import { SpotsPill } from "./SpotsLeft";

/**
 * One registered program, compact: when it meets and its dates (with spots and
 * Share), the name, the centre and ages, then a full-width Enroll at
 * the bottom like an enroll-online session. No badge: the tab already says
 * Registered. No fee: it depends on residency and membership (the popup lists them).
 */
export function RegisteredCard({ program }: { program: Program }) {
  const { status } = program;
  const when = [program.days, program.time].filter(Boolean).join(" ") || program.dates;
  const dates = when === program.dates ? "" : program.dates;
  const level = status.state === "full" ? "full" : status.few ? "few" : "open";
  const spots = status.state === "full" ? "Full" : spotsLeftText(status.spots);
  const whenLine = [when, dates].filter(Boolean).join(" · ");
  const icon = iconFor(program.name);
  const ages = program.ages ? agesLabel(program.ages) : "";
  const state: EnrollState =
    status.state === "full"
      ? { state: "full" }
      : !program.enrollUrl
        ? { state: "unknown" }
        : status.state === "opens"
          ? { state: "opens", opensAt: status.at, url: program.enrollUrl }
          : { state: "enroll", url: program.enrollUrl };
  return (
    // The spots' data-level gives the card its stripe or faded look (SessionCard.module.css).
    <article className={cardStyles.card} aria-label={program.name}>
      <div className={cardStyles.top}>
        <p className={styles.when}>
          {program.days && program.time ? (
            // Days on one line, time on the next ("Mon, Tue, Wed" / "9 AM – 4 PM"); the space keeps them apart when read aloud.
            <>
              <span className={styles.line}>{program.days}</span>{" "}
              <span className={styles.line}>{program.time}</span>
            </>
          ) : (
            when
          )}
        </p>
        {/* The ages pill beside Share, as on drop-in and library cards. */}
        <div className={cardStyles.actions}>
          {ages && (
            <span className={cardStyles.ages} data-tone={audienceForLabel(ages) ?? undefined}>
              {ages}
            </span>
          )}
          <ShareButton
            title={program.name}
            text={[program.name, whenLine, program.centre].filter(Boolean).join("\n")}
            // Its details page: whoever opens it gets the full page.
            href={`/registered/${program.id}`}
          />
        </div>
      </div>
      {/* For a program, the dates matter as much as the time: right under it. */}
      {(dates || program.started) && (
        <p className={styles.dates}>
          {dates}
          {program.started && <span className={styles.started}> · Started</span>}
        </p>
      )}
      <h3 className={`${cardStyles.title} ${styles.name}`}>
        {icon && (
          <span aria-hidden="true" className={cardStyles.icon} data-tint={iconTint(icon)}>
            {icon}
          </span>
        )}
        {/* Opens the details popup, which shows this card's name and times straight away. */}
        <DetailsLink
          preview={{
            href: `/registered/${program.id}`,
            type: "program",
            title: program.name,
            when: whenLine,
            where: program.centre,
          }}
        >
          {program.name}
        </DetailsLink>
      </h3>
      <p className={cardStyles.where}>
        <span aria-hidden="true">📍</span>
        {program.centre}
      </p>
      {/* Spots and Enroll on one bottom row where there's room: an enroll-online session card's layout. */}
      <div className={panelStyles.panel}>
        {/* data-level gives the card its stripe or faded look (SessionCard.module.css). */}
        <p className={panelStyles.spots} data-level={level}>
          <SpotsPill level={level}>{spots}</SpotsPill>
        </p>
        {state.state === "full" ? (
          <ProgramWaitlist id={program.id} className="" />
        ) : (
          <EnrollButton
            state={state}
            cityUrl={program.cityUrl}
            reminderHref={`/registered/${program.id}/reminder`}
          />
        )}
      </div>
    </article>
  );
}
