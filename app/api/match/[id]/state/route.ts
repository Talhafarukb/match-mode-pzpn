import { currentFan, fail } from "@/lib/fan";
import { matchState } from "@/lib/service";

export async function GET(_req: Request, ctx: RouteContext<"/api/match/[id]/state">) {
  const { id } = await ctx.params;
  const state = matchState(id, await currentFan());
  if (!state) return fail("Match not found.", 404);
  return Response.json(state);
}
