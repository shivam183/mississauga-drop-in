import { iconFor, iconTint } from "@/models/activities";
import { openingsText, type EnrollState } from "@/models/availability";
import { cardAgesLabel, type Program } from "@/models/registered";
import { audienceForLabel } from "@/models/session";
import { PIN_ICON, TextIcon } from "./ButtonIcon";
import { DetailsLink } from "./DetailsPreview";
import { EnrollButton } from "./EnrollButton";
import panelStyles from "./EnrollPanel.module.css";
import { ProgramWaitlist } from "./ProgramWaitlist";
import styles from "./RegisteredCard.module.css";
import cardStyles from "./SessionCard.module.css";
import { AgesPill } from "./SessionCard";
import { SpotsPill } from "./SpotsLeft";

/**
 * One registered program, laid out like an enroll-online session card: when it meets
 * and its dates beside the spots and ages, the name, the centre, then a full-width
 * Enroll at the bottom; on a wide card, a row with Enroll at the right. No badge: the tab already says
 * Registered. No fee: it depends on residency and membership (the popup lists them).
 */
export function RegisteredCard({ program }: { program: Program }) {
  const { status } = program;
  const when = [program.days, program.time].filter(Boolean).join(" ") || program.dates;
  const dates = when === program.dates ? "" : program.dates;
  const level = status.state === "full" ? "full" : status.few ? "few" : "open";
  // "12 openings", as on session cards.
  const spots = status.state === "full" ? "Full" : openingsText(status.spots);
  const whenLine = [when, dates].filter(Boolean).join(" · ");
  const icon = iconFor(program.name);
  const ages = cardAgesLabel(program.ages);
  const state: EnrollState =
    status.state === "full"
      ? { state: "full" }
      : !program.enrollUrl
        ? { state: "unknown" }
        : status.state === "opens"
          ? { state: "opens", opensAt: status.at, url: program.enrollUrl }
          : { state: "enroll", url: program.enrollUrl };
  return (
    <article className={`${cardStyles.card} ${cardStyles.session}`} aria-label={program.name}>
      {/* As on a session card: when on the left, who gets in on the right. No Share: the details popup has it. */}
      <div className={cardStyles.grid} data-enroll data-program>
        {/* Days, time and dates in one block, top-aligned beside the spots and ages column. */}
        <div className={cardStyles.when}>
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
          {/* For a program, the dates matter as much as the time: right under it. */}
          {(dates || program.started) && (
            <p className={styles.dates}>
              {dates}
              {program.started && <span className={styles.started}> · Started</span>}
            </p>
          )}
        </div>
        {/* Spots, then ages under it: a right-hand column of who can get in, in the same place on every card. */}
        <div className={cardStyles.facts}>
          {/* data-level gives the card its stripe or faded look (SessionCard.module.css). */}
          <p className={`${panelStyles.spots} ${panelStyles.compact}`} data-level={level}>
            <SpotsPill level={level} entrance>
              {spots}
            </SpotsPill>
          </p>
          {ages && <AgesPill label={ages} tone={audienceForLabel(ages)} />}
        </div>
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
        <p className={`${cardStyles.where} ${cardStyles.place}`}>
          <span aria-hidden="true">
            <TextIcon d={PIN_ICON} />
          </span>
          {program.centre}
        </p>
        {/* Enroll at the bottom, as on an enroll-online session card. */}
        <div className={cardStyles.enroll}>
          <div className={panelStyles.panel}>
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
        </div>
      </div>
    </article>
  );
}
