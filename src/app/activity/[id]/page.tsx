import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  ActivityDetailsRoute,
  parseActivityId,
  type ActivityRouteProps,
} from "@/components/ActivityDetails";
import styles from "@/components/ActivityDetails.module.css";
import { DetailsLoading, RestoreList } from "@/components/DetailsPreview";
import { getActivity } from "@/lib/activity";
import { displayTitle } from "@/lib/format";
import { plainText } from "@/models/links";

export async function generateMetadata({ params }: ActivityRouteProps): Promise<Metadata> {
  const { id } = await params;
  // Shared with the page body within this request (getActivity is cached per request).
  const activity = await getActivity(parseActivityId(id));
  // The not-found page (with noindex). The status stays 200: the page shell is
  // prerendered and sent before this lookup runs.
  if (!activity) notFound();
  const { info, sessions } = activity;
  const name = info?.name || displayTitle(sessions[0].title);
  const centre = info?.centre?.name ?? sessions[0].centreName;
  return {
    title: `${name} at ${centre}`,
    description:
      (info && plainText(info.description).slice(0, 200)) ||
      `Upcoming times for ${name} at ${centre}, Mississauga.`,
    // Details change every season, so they aren't search pages (see PLAN, Phase 7).
    robots: { index: false, follow: true },
    alternates: { canonical: `/activity/${id}` },
  };
}

/** The details as a full page: a shared link, a refresh, or no JavaScript. */
export default function ActivityPage(props: ActivityRouteProps) {
  // No ✕: nothing was opened here. The details put "← All drop-ins" (or library) on top.
  return (
    <div className={styles.page}>
      <RestoreList />
      <Suspense fallback={<DetailsLoading close={null} />}>
        <ActivityDetailsRoute {...props} close={null} page />
      </Suspense>
    </div>
  );
}
