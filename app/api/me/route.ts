import { currentFan, fail } from "@/lib/fan";
import { isHost } from "@/lib/host";
import { nicknameProblem } from "@/lib/nickname";
import { fanSummary, updateFan } from "@/lib/service";
import { TEAMS, team } from "@/lib/teams";

/** `host`: presenter mode is on for this device (it shows the demo tools). */
export async function GET() {
  const fan = await currentFan();
  const host = await isHost();
  if (!fan) return Response.json({ fan: null, summary: null, host });
  return Response.json({ fan, summary: fanSummary(fan, (id) => team(id).name), host });
}

/** Change the logged-in fan's nickname or team. Logging in itself is POST /api/login. */
export async function POST(request: Request) {
  const fan = await currentFan();
  if (!fan) return fail("Log in first.", 401);
  const body = (await request.json().catch(() => null)) as { name?: unknown; teamId?: unknown } | null;
  const problem = nicknameProblem(body?.name);
  if (problem) return fail(problem);
  const teamId = typeof body?.teamId === "string" ? body.teamId : "";
  if (!TEAMS.some((t) => t.id === teamId)) return fail("Pick your team.");
  const updated = updateFan(fan, String(body?.name), teamId);
  if (!updated) return fail("Another fan already has that nickname.", 409);
  return Response.json({ fan: updated });
}
