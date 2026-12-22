import Link from "next/link";
import { connection } from "next/server";
import { KNOWN_CENTRES } from "@/lib/centres";
import { toTorontoLocal } from "@/lib/dates";
import { formatDate, formatDayHeading, listOr } from "@/lib/format";
import {
  hrefWith,
  MAX_COLLAPSED,
  PAGE_SIZE,
  parseSearchParams,
  toFilters,
  withDefaults,
  type RawSearchParams,
  type SearchState,
} from "@/lib/params";
import { getAreaSchedule } from "@/lib/schedule";
import { filterSessions, foldOnNow, pageDays } from "@/models/filters";
import { suggestQuery } from "@/models/search-words";
import { AREA_PATH, type Area } from "@/models/session";
import { CardSkeleton } from "./CardSkeleton";
import { DayGroup } from "./DayGroup";
import { ReopenDetails } from "./DetailsPreview";
import { FilterPills, type FilterPill } from "./FilterPills";
import { LinkPending } from "./LinkPending";
import { OtherLists } from "./OtherLists";
import { ScrollTopButton } from "./ScrollTopButton";
import styles from "./Search.module.css";
import { quickDays, SearchControls, TIMES } from "./SearchControls";
import { TYPE_LABEL } from "./TypeBadge";

/**
 * The search page body: controls plus results grouped by day. Reads the URL,
 * so it renders at request time inside a <Suspense> boundary.
 */
export async function SearchView({
  searchParams,
  path,
  defaults = {},
  area = "dropin",
}: {
  searchParams: Promise<RawSearchParams>;
  path: string;
  /** Fill fields the URL leaves empty; every control still links to `path`. */
  defaults?: Partial<SearchState>;
  /** Which list: drop-ins and enroll online, or library programs. */
  area?: Area;
}) {
  const parsed = withDefaults(parseSearchParams(await searchParams), defaults);
  // The library list has one type, so there's no type filter there. No age filter on either
  // list: most sessions' ages would be a guess from the City's group (Older adults are 55+ or
  // 60+), so an old ?age= link is ignored here. The API still takes it (docs/api.md).
  const state = { ...(area === "library" ? { ...parsed, type: null } : parsed), age: null };

  const { sessions, failedCentres } = await getAreaSchedule(area);
  // "Now" (to hide ended sessions) must come from the request, never a prerender.
  await connection();
  const now = toTorontoLocal(new Date());
  const matches = filterSessions(sessions, toFilters(state), now);
  // A shared link always shows its session.
  const { onNow, rest } = state.session ? { onNow: [], rest: matches } : foldOnNow(matches, now);
  const page = pageDays(rest, state.limit, state.collapsed);
  // Only for an empty result, and only if the other spelling finds something with these filters.
  const spelling = matches.length === 0 && state.q ? suggestQuery(sessions, state.q) : null;
  const spelled = spelling
    ? filterSessions(sessions, toFilters({ ...state, q: spelling }), now).length
    : 0;
  const relevantFailures = failedCentres.filter(
    (c) => state.centreIds.length === 0 || state.centreIds.includes(c.id),
  );

  const today = now.slice(0, 10);
  // Collapsed days stay collapsed, and the on-now row as it is.
  const moreHref = hrefWith(path, state, {
    limit: state.limit + PAGE_SIZE,
    collapsed: state.collapsed,
    onNow: state.onNow,
  });

  return (
    <div className={styles.layout}>
      <SearchControls
        path={path}
        state={state}
        today={now.slice(0, 10)}
        area={area}
        matches={matches.length}
      />

      <div className={styles.results}>
        {/* After a refresh of an open popup: reopens it over this list. */}
        <ReopenDetails />
        {!state.session && (
          <FilterPills pills={dropInPills(path, state, defaults, now.slice(0, 10))} />
        )}
        {state.session ? (
          // A shared link shows just that session (see ShareButton).
          <p className={styles.summary} role="status">
            {matches.length === 0
              ? "This shared session has ended or is no longer listed."
              : "Shared session"}{" "}
            · <Link href={hrefWith(path, state, {})}>Show all sessions</Link>
          </p>
        ) : (
          <p className={styles.summary} role="status">
            {matches.length === 0
              ? "No upcoming sessions match."
              : `${matches.length.toLocaleString("en-CA")} upcoming ${matches.length === 1 ? "session" : "sessions"}`}
            {/* Not "the first" when a day is cut short: the last few are the next day's. */}
            {page.more && ` · showing ${page.cut ? "" : "the first "}${page.shown}`}
          </p>
        )}

        {relevantFailures.length > 0 && (
          <p className={styles.warning} role="alert">
            Couldn&rsquo;t load {relevantFailures.map((c) => c.name).join(", ")} right now. Results
            from {relevantFailures.length === 1 ? "that centre" : "those centres"} may be missing.
          </p>
        )}

        {spelling && spelled > 0 && !state.session && (
          <p>
            Did you mean <Link href={hrefWith(path, state, { q: spelling })}>{spelling}</Link>?{" "}
            {spelled.toLocaleString("en-CA")} {spelled === 1 ? "session" : "sessions"}
          </p>
        )}

        {matches.length === 0 && !state.session && (
          <>
            <NoMatchesHint tries={tries(state, defaults, area)} clearHref={path} />
            <OtherLists q={state.q} from={AREA_PATH[area]} />
          </>
        )}

        {page.days.map((group) => (
          <DayGroup
            key={group.date}
            group={group}
            now={now}
            // Filtered to one part of the day, every day would say the same.
            nameParts={state.times.length !== 1}
            onNow={
              onNow.length > 0 && group.date === now.slice(0, 10)
                ? {
                    count: onNow.length,
                    // Its cards come only once it's open, to keep the page light.
                    sessions: state.onNow ? onNow : null,
                    href: hrefWith(path, state, {
                      limit: state.limit,
                      collapsed: state.collapsed,
                      onNow: !state.onNow,
                    }),
                  }
                : undefined
            }
            more={
              page.cut?.date === group.date && (
                <Link className={styles.more} href={moreHref} scroll={false}>
                  Show {moreSessions(page.cut.left)} {dayName(group.date, today)}
                  <LinkPending />
                </Link>
              )
            }
          />
        ))}

        {page.more && !page.cut && (
          <Link className={styles.more} href={moreHref} scroll={false}>
            Show more
            <LinkPending />
          </Link>
        )}

        {/* More of the cut day would go in above, out of sight. Down here people want the days
            after it: it collapses, and the page fills with those. */}
        {page.cut && state.collapsed.length < MAX_COLLAPSED && (
          <Link
            className={styles.more}
            href={hrefWith(path, state, {
              collapsed: [...state.collapsed, page.cut.date].sort(),
            })}
          >
            Show more from {dayName(page.cut.next, today, "")}
            <LinkPending />
          </Link>
        )}
      </div>
      <ScrollTopButton />
    </div>
  );
}

/** "30 more sessions": what one tap adds, a page at most. */
function moreSessions(left: number): string {
  const count = Math.min(left, PAGE_SIZE);
  return `${count} more ${count === 1 ? "session" : "sessions"}`;
}

/** "today", "tomorrow" or "on Wed Dec 23", to follow "Show 30 more sessions"; `on` is "" after "from". */
function dayName(date: string, today: string, on = "on "): string {
  const [lead, rest] = formatDayHeading(date, today).split(" · ");
  return rest ? lead.toLowerCase() : `${on}${lead}`;
}

/**
 * The filters in use as pills: type, date, times and centres. The search text
 * and chips aren't (the chip row shows them), nor what the page itself sets
 * (a centre page's centre), which can't be removed there.
 */
function dropInPills(
  path: string,
  state: SearchState,
  defaults: Partial<SearchState>,
  today: string,
): FilterPill[] {
  const link = (changes: Partial<SearchState>) => hrefWith(path, state, changes);
  const date =
    state.from && state.from === state.to
      ? formatDayHeading(state.from, today)
      : [state.from, state.to]
          .map((d) => (d ? formatDate(d) : "…"))
          .filter((d, i, all) => i === 0 || d !== all[0])
          .join(" – ");
  return [
    ...(state.type && state.type !== defaults.type
      ? [{ label: TYPE_LABEL[state.type], href: link({ type: null }) }]
      : []),
    // Today, Tomorrow and Weekend show as on in the day row instead.
    ...((state.from || state.to) &&
    !quickDays(today).some((d) => d.from === state.from && d.to === state.to)
      ? [{ label: date, href: link({ from: null, to: null }) }]
      : []),
    ...state.times.map((time) => ({
      label: TIMES.find(([t]) => t === time)?.[1] ?? time,
      href: link({ times: state.times.filter((t) => t !== time) }),
    })),
    ...state.centreIds
      .filter((id) => !defaults.centreIds?.includes(id))
      .map((id) => ({
        label: KNOWN_CENTRES.find((c) => c.id === id)?.name ?? "A centre",
        href: link({ centreIds: state.centreIds.filter((c) => c !== id) }),
      })),
  ];
}

/**
 * What to change when nothing matches, from the filters actually in use (not what the
 * page itself sets, like a centre page's centre): "fewer or different words", "another day"…
 */
function tries(state: SearchState, defaults: Partial<SearchState>, area: Area): string[] {
  return [
    state.q && state.q !== defaults.q && "fewer or different words",
    (state.from || state.to) && "another day",
    state.times.length > 0 && "another time of day",
    state.type && state.type !== defaults.type && "another type",
    state.centreIds.some((id) => !defaults.centreIds?.includes(id)) &&
      (area === "library" ? "another library" : "more centres"),
  ].filter((t): t is string => Boolean(t));
}

/** "Try another day or another time of day, or clear all filters." Nothing to try: the City hasn't listed any. */
export function NoMatchesHint({ tries, clearHref }: { tries: string[]; clearHref: string }) {
  return (
    <p className="muted">
      {tries.length > 0 ? (
        <>
          Try {listOr(tries)}, or <Link href={clearHref}>clear all filters</Link>.
        </>
      ) : (
        "Nothing is listed right now. The City publishes about 6 to 8 weeks ahead."
      )}
    </p>
  );
}

/**
 * Placeholder shown while results load (part of the static shell). The controls' places are
 * kept too, so the cards load where they'll be. `data-loading` also holds back what's under
 * the list until its length is known (globals.css).
 */
export function SearchSkeleton({ days = true }: { days?: boolean }) {
  return (
    <div className={styles.layout} aria-busy="true" data-loading="">
      <div className={`${styles.loadingSide} shimmer`} aria-hidden="true" />
      <div className={`${styles.loadingSearch} shimmer`} aria-hidden="true" />
      <div className={`${styles.loadingFilters} shimmer`} aria-hidden="true" />
      <div className={`${styles.loadingChips} shimmer`} aria-hidden="true" />
      {days && <div className={`${styles.loadingDays} shimmer`} aria-hidden="true" />}
      <div className={styles.results}>
        <p className={styles.summary}>Loading sessions…</p>
        {/* Some with Enroll's bar, as the list mixes drop-ins and enroll sessions. */}
        {Array.from({ length: 4 }, (_, i) => (
          <CardSkeleton key={i} button={i % 2 === 0} />
        ))}
      </div>
    </div>
  );
}
