import { currentFan, fail } from "@/lib/fan";
import { fanSummary, updateFan } from "@/lib/service";
import { TEAMS, team } from "@/lib/teams";

export async function GET() {
  const fan = await currentFan();
  if (!fan) return Response.json({ fan: null, summary: null });
  return Response.json({ fan, summary: fanSummary(fan, (id) => team(id).name) });
}

/** Change the logged-in fan's name or team. Logging in itself is POST /api/login. */
export async function POST(request: Request) {
  const fan = await currentFan();
  if (!fan) return fail("Log in first.", 401);
  const body = (await request.json().catch(() => null)) as { name?: unknown; teamId?: unknown } | null;
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 24) : "";
  const teamId = typeof body?.teamId === "string" ? body.teamId : "";
  if (name.length < 2) return fail("Enter a name with at least 2 characters.");
  if (!TEAMS.some((t) => t.id === teamId)) return fail("Pick your team.");
  return Response.json({ fan: updateFan(fan, name, teamId) });
}
