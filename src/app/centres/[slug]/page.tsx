import type { Metadata, ResolvingMetadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ExternalLink } from "@/components/ExternalLink";
import { SearchSkeleton, SearchView } from "@/components/SearchView";
import { getCentreContact } from "@/lib/activity";
import { ALL_CENTRES, centreBySlug, centreSlug } from "@/lib/centres";
import { telHref } from "@/models/phones";

// One static page per centre; any other slug is a notFound() below, as on /[activity].
export function generateStaticParams() {
  return ALL_CENTRES.map(({ name }) => ({ slug: centreSlug(name) }));
}

export async function generateMetadata(
  { params }: PageProps<"/centres/[slug]">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const centre = centreBySlug((await params).slug);
  if (!centre) notFound();
  const title = `${centre.name} drop-ins and programs`;
  const description = `Upcoming drop-in and enroll-online sessions at ${centre.name}, Mississauga, with times and spots left. Unofficial; not affiliated with the City of Mississauga.`;
  const url = `/centres/${centreSlug(centre.name)}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { ...(await parent).openGraph, title, description, url },
  };
}

/** A landing page for one centre: its name and address, then the list filtered to it. */
export default function CentrePage(props: PageProps<"/centres/[slug]">) {
  return (
    <Suspense fallback={<SearchSkeleton />}>
      <CentreBody {...props} />
    </Suspense>
  );
}

async function CentreBody({ params, searchParams }: PageProps<"/centres/[slug]">) {
  const centre = centreBySlug((await params).slug);
  if (!centre) notFound();
  return (
    <>
      <h1 className="page-title">{centre.name}</h1>
      <p className="muted intro">
        All upcoming drop-in and enroll-online sessions at {centre.name}.
        <Suspense>
          <CentreContact centreId={centre.id} />
        </Suspense>
      </p>
      <Suspense fallback={<SearchSkeleton />}>
        {/* Controls link to "/", so the first filter change moves to the main list. */}
        <SearchView searchParams={searchParams} path="/" defaults={{ centreIds: [centre.id] }} />
      </Suspense>
    </>
  );
}

/**
 * Address and phone from the City's details of one of the centre's activities
 * (getCentreContact, a small entry kept a week). Rendered per request, not in
 * the prerendered shell, so regenerating the shell reads nothing. Left out if
 * there's none or the lookup fails.
 */
async function CentreContact({ centreId }: { centreId: number }) {
  await connection();
  const info = await getCentreContact(centreId).catch((error: unknown) => {
    console.error(
      `[centre] contact failed for ${centreId}:`,
      error instanceof Error ? error.message : error,
    );
    return null;
  });
  if (!info?.address) return null;
  const listing = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${info.name}, ${info.address}`)}`;
  return (
    <>
      <br />
      <ExternalLink href={listing}>{info.address}</ExternalLink>
      {info.phone && (
        <>
          {" · "}
          <a href={telHref(info.phone)}>{info.phone}</a>
        </>
      )}
    </>
  );
}
