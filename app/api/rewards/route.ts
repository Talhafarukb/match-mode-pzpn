import { currentFan, fail } from "@/lib/fan";
import { isHost } from "@/lib/host";
import { claimReward, rewardsFor } from "@/lib/rewards";
import { normaliseEmail, setFanEmail } from "@/lib/service";

/** `contactEmail` is the fan's own address for rewards, or null until they add one at their first claim. */
export async function GET() {
  const fan = await currentFan();
  if (!fan) return fail("Log in first.", 401);
  return Response.json({ ...rewardsFor(fan), contactEmail: fan.email, host: await isHost() });
}

/** Claim a reward. A fan without an email on file must send one with the claim: it is where the reward goes. */
export async function POST(request: Request) {
  let fan = await currentFan();
  if (!fan) return fail("Log in first.", 401);
  const body = (await request.json().catch(() => null)) as { rewardId?: string; email?: unknown; choice?: unknown } | null;
  if (!fan.email) {
    const email = normaliseEmail(body?.email);
    if (!email) return fail("Add a valid email address so we can send you this reward.");
    fan = setFanEmail(fan, email);
  }
  const result = claimReward(fan, String(body?.rewardId ?? ""), typeof body?.choice === "string" ? body.choice : undefined);
  if (!result.ok) return fail(result.error, 409);
  return Response.json({ ...result, ...rewardsFor(fan), contactEmail: fan.email, host: await isHost() });
}
