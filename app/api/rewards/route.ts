import { currentFan, fail } from "@/lib/fan";
import { claimReward, rewardsFor } from "@/lib/rewards";

export async function GET() {
  const fan = await currentFan();
  if (!fan) return fail("Log in first.", 401);
  return Response.json(rewardsFor(fan));
}

export async function POST(request: Request) {
  const fan = await currentFan();
  if (!fan) return fail("Log in first.", 401);
  const body = (await request.json().catch(() => null)) as { rewardId?: string } | null;
  const result = claimReward(fan, String(body?.rewardId ?? ""));
  if (!result.ok) return fail(result.error, 409);
  return Response.json({ ...result, ...rewardsFor(fan) });
}
