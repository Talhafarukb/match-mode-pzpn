import { currentFan, fail } from "@/lib/fan";
import { matchState, sessionAction, type SessionActionName } from "@/lib/service";

const ACTIONS: SessionActionName[] = ["ready", "leave", "focus", "pickup", "favourite"];

// ready / leave: wait in the lobby before kick-off (kick-off starts Match Mode for everyone waiting).
// focus: start or resume Match Mode after kick-off. pickup: the phone was touched.
// favourite: the one question at full time.
export async function POST(request: Request, ctx: RouteContext<"/api/match/[id]/session">) {
  const { id } = await ctx.params;
  const fan = await currentFan();
  if (!fan) return fail("Log in first.", 401);
  const body = (await request.json().catch(() => null)) as
    | { action?: string; venue?: "stadium" | "home"; eventId?: string }
    | null;
  const action = ACTIONS.find((a) => a === body?.action);
  if (!action) return fail("Unknown action.");
  const result = sessionAction(id, fan, action, { venue: body?.venue, eventId: body?.eventId });
  if (!result.ok) return fail(result.error, 409);
  return Response.json({ ...result, state: matchState(id, fan) });
}
