import { currentFan, fail } from "@/lib/fan";
import { heartbeat, matchState } from "@/lib/service";

/** `?beat=1`: sent only by the fan's own match page, so its polls double as the anti-cheat heartbeat. */
export async function GET(req: Request, ctx: RouteContext<"/api/match/[id]/state">) {
  const { id } = await ctx.params;
  const fan = await currentFan();
  if (fan && new URL(req.url).searchParams.get("beat") === "1") heartbeat(fan.id, id);
  const state = matchState(id, fan);
  if (!state) return fail("Match not found.", 404);
  return Response.json(state);
}
