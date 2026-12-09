import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { SearchSkeleton, SearchView } from "@/components/SearchView";
import { ALL_CENTRES, centreSlug } from "@/lib/centres";
import { toTorontoLocal } from "@/lib/dates";
import { getSchedule } from "@/lib/schedule";
import { type Activity, ACTIVITIES, activityBySlug } from "@/models/activities";
import { listOf, summarizeActivity } from "@/models/activity-summary";

// One static page per activity. `dynamicParams = false` isn't allowed with
// Cache Components, so any other slug is a notFound() below.
export function generateStaticParams() {
  return ACTIVITIES.map(({ slug }) => ({ activity: slug }));
}

export async function generateMetadata(
  { params }: PageProps<"/[activity]">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const activity = activityBySlug((await params).activity);
  if (!activity) notFound();
  const { h1, description, slug } = activity;
  return {
    title: h1,
    description,
    alternates: { canonical: `/${slug}` },
    openGraph: { ...(await parent).openGraph, title: h1, description, url: `/${slug}` },
  };
}

/** A landing page for one activity: its H1, then the list with its search filled in. */
export default function ActivityTypePage(props: PageProps<"/[activity]">) {
  // params inside <Suspense> keeps navigation instant; the listed slugs still
  // prerender their H1 into the static HTML.
  return (
    <Suspense fallback={<SearchSkeleton />}>
      <ActivityTypeBody {...props} />
    </Suspense>
  );
}

async function ActivityTypeBody({ params, searchParams }: PageProps<"/[activity]">) {
  const activity = activityBySlug((await params).activity);
  if (!activity) notFound();
  return (
    <>
      <h1 className="page-title">{activity.h1}</h1>
      <p className="muted intro">{activity.intro}</p>
      <Suspense fallback={<SearchSkeleton />}>
        {/* Controls link to "/", so the first filter change moves to the main list. */}
        <SearchView searchParams={searchParams} path="/" defaults={{ q: activity.q }} />
      </Suspense>
      <section className="about" aria-labelledby="about">
        <h2 id="about">About {activity.h1.charAt(0).toLowerCase() + activity.h1.slice(1)}</h2>
        <p>{activity.about}</p>
        <Suspense>
          <ActivityFacts activity={activity} />
        </Suspense>
      </section>
    </>
  );
}

/** How many sessions, where and when: from the same cached schedule the list uses. */
async function ActivityFacts({ activity }: { activity: Activity }) {
  // Request time first: SearchView waits for searchParams before its read, but nothing
  // here does, so without this the static shell would read the whole schedule from the
  // Runtime Cache at build and on each revalidation.
  await connection();
  const { sessions } = await getSchedule();
  const { count, centres, busiestDays, titles } = summarizeActivity(
    sessions,
    activity.q,
    toTorontoLocal(new Date()),
  );
  if (count === 0) return null;
  const pages = new Map(ALL_CENTRES.map((c) => [c.id, centreSlug(c.name)]));
  const top = centres.slice(0, 4);
  const what = activity.label.toLowerCase();
  return (
    <>
      <p>
        {count.toLocaleString("en-CA")} upcoming {what} sessions are listed at {centres.length}{" "}
        {centres.length === 1 ? "centre" : "centres"} across Mississauga.
        {busiestDays.length > 0 && <> The busiest days are {listOf(busiestDays)}.</>}
        {titles.length > 1 && <> Sessions include {listOf(titles)}.</>}
      </p>
      <p>
        {centres.length === 1 ? "It runs at " : "The most are at "}
        {top.map((c, i) => {
          const slug = pages.get(c.id);
          return (
            <span key={c.id}>
              {i > 0 && (i === top.length - 1 ? " and " : ", ")}
              {slug ? <Link href={`/centres/${slug}`}>{c.name}</Link> : c.name}
            </span>
          );
        })}
        .
      </p>
    </>
  );
}
