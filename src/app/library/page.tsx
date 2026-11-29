import type { Metadata, ResolvingMetadata } from "next";
import { Suspense } from "react";
import { SearchSkeleton, SearchView } from "@/components/SearchView";
import { CENTRES_BY_TYPE } from "@/lib/centres";

const TITLE = "Library programs in Mississauga";
const DESCRIPTION =
  "Storytimes, LEGO, book clubs, English conversation circles and more at Mississauga Library branches, by day and time.";

export async function generateMetadata(_: unknown, parent: ResolvingMetadata): Promise<Metadata> {
  return {
    title: TITLE,
    description: DESCRIPTION,
    // Filter URLs (?q=, ?centre=…) are the same page to search engines.
    alternates: { canonical: "/library" },
    openGraph: {
      ...(await parent).openGraph,
      title: TITLE,
      description: DESCRIPTION,
      url: "/library",
    },
  };
}

/** The libraries' programs (calendar 2): the drop-in list's cards and filters, for libraries. */
export default function LibraryPage({ searchParams }: PageProps<"/library">) {
  return (
    <>
      <h1 className="page-title">What&rsquo;s on at the library</h1>
      <p className="muted intro">
        Storytimes, LEGO, book clubs and more at {CENTRES_BY_TYPE.library.length} Mississauga
        libraries. Most are first come, first served.
      </p>
      <Suspense fallback={<SearchSkeleton />}>
        <SearchView searchParams={searchParams} path="/library" area="library" />
      </Suspense>
    </>
  );
}
