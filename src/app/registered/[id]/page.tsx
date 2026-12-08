import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import styles from "@/components/ActivityDetails.module.css";
import { DetailsLoading, RestoreList } from "@/components/DetailsPreview";
import {
  parseRegisteredId,
  RegisteredDetailsRoute,
  type RegisteredRouteProps,
} from "@/components/RegisteredDetails";
import { getProgram } from "@/lib/registered";
import { plainText } from "@/models/links";

export async function generateMetadata({ params }: RegisteredRouteProps): Promise<Metadata> {
  const { id } = await params;
  // Shared with the page body within this request (getProgram is cached per request).
  const program = await getProgram(parseRegisteredId(id));
  // The not-found page (with noindex); status 200, as for /activity/{id}.
  if (!program) notFound();
  const { info } = program;
  const where = info.centre?.name ? ` at ${info.centre.name}` : "";
  return {
    title: `${info.name}${where}`,
    description: plainText(info.description).slice(0, 200) || `${info.name}${where}, Mississauga.`,
    // Programs change every season, so they aren't search pages.
    robots: { index: false, follow: true },
    alternates: { canonical: `/registered/${id}` },
  };
}

/** A program's details as a full page: a shared link, a refresh, or no JavaScript. */
export default function RegisteredPage(props: RegisteredRouteProps) {
  // No ✕: nothing was opened here. The details put "← All registered programs" on top.
  return (
    <div className={styles.page}>
      <RestoreList />
      <Suspense fallback={<DetailsLoading close={null} />}>
        <RegisteredDetailsRoute {...props} close={null} page />
      </Suspense>
    </div>
  );
}
