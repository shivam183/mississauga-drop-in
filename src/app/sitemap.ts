import type { MetadataRoute } from "next";
import { cacheLife } from "next/cache";
import { ALL_CENTRES, centreSlug } from "@/lib/centres";
import { secondsUntilTorontoHour } from "@/lib/dates";
import { SITE_URL } from "@/lib/site";
import { ACTIVITIES } from "@/models/activities";

const DAY = 86_400;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  // The lists refresh once a day at 7 am Toronto time (see schedule.ts), so every page
  // last changed then. Google ignores changeFrequency but reads lastmod to decide what
  // to crawl again; cached until the next refresh, like the schedule.
  const now = new Date();
  const untilSeven = secondsUntilTorontoHour(7, now);
  cacheLife({ stale: 300, revalidate: untilSeven, expire: untilSeven + DAY });
  const lastModified = new Date(now.getTime() - (DAY - untilSeven) * 1000);
  lastModified.setUTCMilliseconds(0);
  return [
    "/",
    "/registered",
    "/library",
    ...ACTIVITIES.map(({ slug }) => `/${slug}`),
    ...ALL_CENTRES.map(({ name }) => `/centres/${centreSlug(name)}`),
  ].map((path) => ({ url: `${SITE_URL}${path}`, lastModified }));
}
