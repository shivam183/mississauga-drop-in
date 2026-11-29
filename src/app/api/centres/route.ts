/**
 * GET /api/centres
 *
 * Every community centre and library, with the kinds of sessions it lists.
 * Built from data/ at build time, so it's static. See docs/api.md.
 */
import { CORS_HEADERS } from "@/lib/api";
import { CENTRES_BY_TYPE, KNOWN_CENTRES } from "@/lib/centres";
import type { SessionType } from "@/models/session";

export function GET() {
  const types = (id: number): SessionType[] =>
    (["dropin", "library", "enroll"] as const).filter((type) =>
      CENTRES_BY_TYPE[type].some((c) => c.id === id),
    );

  return Response.json(
    { centres: KNOWN_CENTRES.map(({ id, name }) => ({ id, name, types: types(id) })) },
    {
      headers: {
        ...CORS_HEADERS,
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
      },
    },
  );
}
