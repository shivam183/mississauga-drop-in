import Link from "next/link";
import { ALL_CENTRES, CENTRES_BY_TYPE } from "@/lib/centres";
import { addDays, formatDate, formatDayHeading, weekendOf } from "@/lib/format";
import { activeFilterCount, hrefWith, type SearchState } from "@/lib/params";
import { ACTIVITIES, LIBRARY_CHIPS } from "@/models/activities";
import type { TimeOfDay } from "@/models/filters";
import type { Area, SessionType } from "@/models/session";
import { AgeStepper } from "./AgeStepper";
import { CentrePicker } from "./CentrePicker";
import { FilterForm } from "./FilterForm";
import { FilterSheet } from "./FilterSheet";
import { LinkPending } from "./LinkPending";
import { SearchBox } from "./SearchBox";
import { TYPE_LABEL } from "./TypeBadge";
import styles from "./Search.module.css";

const TYPES: SessionType[] = ["dropin", "enroll"];

/** Labels and start-time ranges, matching TIME_OF_DAY_HOURS in models/filters. */
export const TIMES: Array<[TimeOfDay, string, string]> = [
  ["morning", "Morning", "until 12 PM"],
  ["afternoon", "Afternoon", "12–5 PM"],
  ["evening", "Evening", "from 5 PM"],
];

/** Days offered in the Day picker, starting today. */
const DAYS_AHEAD = 14;

/**
 * The one-tap days above the results ("what's on today?"); null from/to is any day.
 * The full picker, with every day, stays in the filters.
 */
export function quickDays(today: string) {
  const tomorrow = addDays(today, 1);
  const [saturday, sunday] = weekendOf(today);
  return [
    { label: "Today", from: today, to: today },
    { label: "Tomorrow", from: tomorrow, to: tomorrow },
    { label: "Weekend", from: saturday, to: sunday },
    { label: "Any day", from: null, to: null },
  ];
}

/** A hidden form field, left out when empty. */
export function Hidden({ name, value }: { name: string; value: string | null | undefined }) {
  return value ? <input type="hidden" name={name} value={value} /> : null;
}

export interface SearchControlsProps {
  /** Where the forms and links go, e.g. "/". */
  path: string;
  state: SearchState;
  /** Today in Toronto, "YYYY-MM-DD". */
  today: string;
  /** The library list: its chips and libraries, and no Type filter. */
  area?: Area;
}

/**
 * Search box, activity chips and the filter form. Everything is a plain GET form
 * or link, so filters live in the URL and work without JavaScript.
 */
export function SearchControls({ path, state, today, area = "dropin" }: SearchControlsProps) {
  const library = area === "library";
  const centres = library
    ? CENTRES_BY_TYPE.library
    : state.type
      ? CENTRES_BY_TYPE[state.type]
      : ALL_CENTRES;
  const chips = library ? LIBRARY_CHIPS : ACTIVITIES;
  const link = (changes: Partial<SearchState>) => hrefWith(path, state, changes);
  const centreValue = state.centreIds.join(",");

  // Day picker: today plus the next two weeks. A from/to range from a link
  // (or a single day further out) shows as an extra option that keeps it.
  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i));
  const singleDay = state.from && state.from === state.to ? state.from : null;
  const range =
    (state.from || state.to) && !(singleDay && days.includes(singleDay))
      ? [state.from, state.to]
          .map((d) => (d ? formatDate(d) : "…"))
          .filter((d, i, all) => i === 0 || d !== all[0])
          .join(" – ")
      : null;
  const selectedDay = range ? "keep" : (singleDay ?? "any");

  return (
    <>
      <SearchBox
        action={path}
        defaultValue={state.q}
        placeholder={library ? "e.g. storytime, chess" : undefined}
        hiddenFields={
          <>
            <Hidden name="type" value={state.type} />
            <Hidden name="centre" value={centreValue} />
            <Hidden name="from" value={state.from} />
            <Hidden name="to" value={state.to} />
            <Hidden name="time" value={state.times.join(",")} />
            <Hidden name="age" value={state.age === null ? null : String(state.age)} />
          </>
        }
      />

      <nav aria-label="Activity" className={styles.chips}>
        {chips.map(({ q, label, icon }) => {
          const on = state.q.toLowerCase() === q;
          return (
            <Link
              key={q}
              // Filters in place (not the /swim page): another page would swap the whole view.
              href={link({ q: on ? "" : q })}
              className={styles.chip}
              aria-current={on ? "page" : undefined}
            >
              <span aria-hidden="true">{icon}&nbsp;</span>
              {label}
              <LinkPending />
            </Link>
          );
        })}
      </nav>

      {/* When, beside what: one of these is on unless the filters picked another day or range. */}
      <nav aria-label="Day" className={styles.quickDays}>
        {quickDays(today).map(({ label, from, to }) => (
          <Link
            key={label}
            href={link({ from, to })}
            className={styles.quickDay}
            aria-current={state.from === from && state.to === to ? "page" : undefined}
          >
            {label}
            <LinkPending />
          </Link>
        ))}
      </nav>

      <FilterSheet activeCount={activeFilterCount(state)}>
        <FilterForm
          action={path}
          activeCount={activeFilterCount(state)}
          clearHref={link({
            type: null,
            centreIds: [],
            from: null,
            to: null,
            times: [],
            age: null,
          })}
        >
          <Hidden name="q" value={state.q} />

          <div className={styles.field}>
            <label htmlFor="centre">{library ? "Library" : "Community centre"}</label>
            <CentrePicker id="centre" centres={centres} selectedIds={state.centreIds} />
          </div>

          {!library && (
            <div className={styles.field}>
              <label htmlFor="type">Type</label>
              <select id="type" name="type" defaultValue={state.type ?? ""}>
                <option value="">All types</option>
                {TYPES.map((type) => (
                  <option key={type} value={type}>
                    {TYPE_LABEL[type]}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={styles.field}>
            <label htmlFor="day">Day</label>
            {range && (
              <>
                <Hidden name="from" value={state.from} />
                <Hidden name="to" value={state.to} />
              </>
            )}
            <select id="day" name="day" defaultValue={selectedDay}>
              <option value="any">Any day</option>
              {range && <option value="keep">{range}</option>}
              {days.map((day) => (
                <option key={day} value={day}>
                  {formatDayHeading(day, today)}
                </option>
              ))}
            </select>
          </div>

          {/* One age, as on /registered: the sessions that age can go to (see fitsAge). */}
          <div className={styles.field}>
            <label htmlFor="age">Age</label>
            <AgeStepper id="age" defaultValue={state.age} />
          </div>

          <fieldset className={styles.field}>
            <legend>Time of day</legend>
            <div className={styles.toggles}>
              {TIMES.map(([value, label, range]) => (
                <label key={value} className={styles.toggle}>
                  <input
                    type="checkbox"
                    name="time"
                    value={value}
                    defaultChecked={state.times.includes(value)}
                  />
                  <span className={styles.toggleLabel}>{label}</span>
                  <span className={styles.toggleRange}>{range}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </FilterForm>
      </FilterSheet>
    </>
  );
}
