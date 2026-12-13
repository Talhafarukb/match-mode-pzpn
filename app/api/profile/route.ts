import { currentFan, fail } from "@/lib/fan";
import { profileFor } from "@/lib/loyalty";

/** The logged-in fan's loyalty layers: season tier, lifetime badges and matchday rewards. */
export async function GET() {
  const fan = await currentFan();
  if (!fan) return fail("Log in first.", 401);
  return Response.json(profileFor(fan));
}
