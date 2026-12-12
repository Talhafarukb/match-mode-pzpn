import { ALLOWED_SPEEDS, DEFAULT_SPEED } from "@/lib/demo";
import { currentFan, fail } from "@/lib/fan";
import { getMatch } from "@/lib/matches";
import { kickoff, matchState, resetMatch } from "@/lib/service";

// Demo control: in production kick-off comes from the fixture list, not from a button.
// Kick-off moves every fan waiting in the lobby into Match Mode. While a match is being
// played, only the fan who kicked it off can restart or reset it.
export async function POST(request: Request, ctx: RouteContext<"/api/match/[id]/run">) {
  const { id } = await ctx.params;
  if (!getMatch(id)) return fail("Match not found.", 404);
  const fan = await currentFan();
  if (!fan) return fail("Log in first.", 401);
  const body = (await request.json().catch(() => null)) as { action?: string; speed?: number } | null;

  if (body?.action === "reset") {
    const r = resetMatch(id, fan);
    return r.ok ? Response.json({ ok: true, state: matchState(id, fan) }) : fail(r.error, 403);
  }
  if (body?.action === "kickoff") {
    const speed = ALLOWED_SPEEDS.includes(Number(body.speed)) ? Number(body.speed) : DEFAULT_SPEED;
    const r = kickoff(id, speed, fan);
    return r.ok ? Response.json({ ok: true, state: matchState(id, fan) }) : fail(r.error, 403);
  }
  return fail("Unknown action.");
}
