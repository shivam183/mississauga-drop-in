/**
 * Details for one activity (the details popup and page): its upcoming
 * sessions from the schedule plus the City's description, ages and centre,
 * cached for a day. Only activities with an upcoming session are looked up,
 * so the route can't be used to query the City for arbitrary ids.
 * Server-side only.
 */
import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import { cache } from "react";
import { getActiveNetClient } from "@/lib/activenet";
import { getCachedDetail } from "@/lib/availability";
import { toTorontoLocal } from "@/lib/dates";
import { getAreaSchedule } from "@/lib/schedule";
import { toActivityInfo, type ActivityInfo } from "@/models/activity";
import { parseSessionId, type Session } from "@/models/session";

async function remoteInfo(activityId: number): Promise<ActivityInfo> {
  "use cache: remote"; // shared across Vercel instances; about 1–2 KB
  cacheLife("info");
  cacheTag("info", `info-${activityId}`);
  const { detail } = await getActiveNetClient().getActivityDetail(activityId);
  if (detail.activity_id !== activityId) {
    throw new Error(`detail for ${activityId} returned activity ${detail.activity_id}`);
  }
  return toActivityInfo(detail);
}

/** This instance's memory first (free), the remote cache (billed per read) only on a miss. */
async function getActivityInfo(activityId: number): Promise<ActivityInfo> {
  "use cache";
  // Its own lifetime: without one an outer cache refreshes every 15 minutes (Next's default).
  cacheLife("info");
  cacheTag("info", `info-${activityId}`);
  return remoteInfo(activityId);
}

/**
 * A centre's name, address and phone: the centre on the City's details of one
 * of its activities (a drop-in if any). Shared across instances and kept a
 * week, so a centre page reads this small entry, not the whole schedule (about
 * 1 MB, which every regeneration of the page's shell used to read). Null if
 * the centre has no sessions listed; a failed lookup throws and isn't cached.
 */
async function remoteCentreContact(centreId: number): Promise<ActivityInfo["centre"]> {
  "use cache: remote"; // under 1 KB
  cacheLife("weeks");
  cacheTag("info", `centre-${centreId}`);
  const { sessions } = await getAreaSchedule("dropin");
  const here = sessions.filter((s) => s.centreId === centreId);
  const pick = here.find((s) => s.type === "dropin") ?? here[0];
  return pick ? (await getActivityInfo(pick.activityId)).centre : null;
}

/** This instance's memory first, then the shared entry above. */
export async function getCentreContact(centreId: number): Promise<ActivityInfo["centre"]> {
  "use cache";
  cacheLife("weeks");
  cacheTag("info", `centre-${centreId}`);
  return remoteCentreContact(centreId);
}

/**
 * One activity's sessions (ended ones included), so an open doesn't scan the
 * whole schedule, and whether any centre's batch failed (so a missing session may
 * just not have loaded). Memory only: it's derived from the cached schedule.
 */
async function activitySessions(
  activityId: number,
): Promise<{ sessions: Session[]; incomplete: boolean }> {
  "use cache";
  cacheTag("schedule");
  // Both lists, filtered before joining: an activity is in one calendar, already sorted.
  const lists = await Promise.all([getAreaSchedule("dropin"), getAreaSchedule("library")]);
  return {
    sessions: lists.flatMap(({ sessions }) => sessions.filter((s) => s.activityId === activityId)),
    incomplete: lists.some(({ failedCentres }) => failedCentres.length > 0),
  };
}

/**
 * An enroll-online session is its own activity, and its spots lookup already
 * fetches the same City detail (cached 60 s), so build the info from that.
 */
async function infoFor(session: Session): Promise<ActivityInfo> {
  if (session.type === "enroll") {
    return toActivityInfo((await getCachedDetail(session.activityId)).body.detail);
  }
  return getActivityInfo(session.activityId);
}

export interface Activity {
  /** Upcoming (or under way) sessions, and the shared one if it's over, by start time. Never empty. */
  sessions: Session[];
  /** Null if the City's details couldn't be loaded (the sessions still show), or for a shared session that's gone. */
  info: ActivityInfo | null;
  /** Toronto time now, for "On now". */
  now: string;
}

/**
 * An activity with an upcoming session, or null (unknown, ended, or not a valid
 * id). A shared link's session (`sharedId`) counts while the schedule still holds
 * it, ended or not (ended ones stay until the week's out); if it doesn't, there's no
 * City call, and if the schedule didn't fully load, it throws. Per request, so the
 * page's metadata and body share one lookup.
 */
export const getActivity = cache(
  async (activityId: number, sharedId?: string): Promise<Activity | null> => {
    if (!Number.isSafeInteger(activityId) || activityId <= 0) return null;
    const { sessions, incomplete } = await activitySessions(activityId);
    // "Now" must come from the request, never a prerender.
    await connection();
    const now = toTorontoLocal(new Date());
    const upcoming = sessions.filter((s) => s.end > now || s.id === sharedId);
    // A shared session of this activity that the schedule doesn't hold: over, unless the
    // schedule didn't fully load, and then we can't tell, so it's the error page (retry).
    const gone =
      parseSessionId(sharedId)?.activityId === activityId &&
      !sessions.some((s) => s.id === sharedId);
    if (gone && incomplete) throw new Error(`[activity] schedule incomplete, ${sharedId} unknown`);
    if (upcoming.length === 0) return null;
    // Its finished page needs no City details (its name comes from the session title).
    if (gone) return { sessions: upcoming, info: null, now };
    const info = await infoFor(upcoming[0]).catch((error: unknown) => {
      console.error(
        `[activity] details failed for ${activityId}:`,
        error instanceof Error ? error.message : error,
      );
      return null;
    });
    return { sessions: upcoming, info, now };
  },
);
