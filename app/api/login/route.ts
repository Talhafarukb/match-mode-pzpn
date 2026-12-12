import { fail, rememberFan } from "@/lib/fan";
import { createFan, getFanByEmail, normaliseEmail } from "@/lib/service";
import { TEAMS } from "@/lib/teams";

/**
 * Log in with an email address. No password: this is a hackathon demo.
 * - Known email: logs in and returns the fan.
 * - New email with `name` and `teamId`: creates the fan and logs in.
 * - New email on its own: returns `{ needsProfile: true }` so the form can ask for name and team.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { email?: unknown; name?: unknown; teamId?: unknown } | null;
  const email = normaliseEmail(body?.email);
  if (!email) return fail("Enter a valid email address.");

  const existing = getFanByEmail(email);
  if (existing) {
    await rememberFan(existing.id);
    return Response.json({ fan: existing, created: false });
  }

  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 24) : "";
  const teamId = typeof body?.teamId === "string" ? body.teamId : "";
  if (!name && !teamId) return Response.json({ needsProfile: true, email });
  if (name.length < 2) return fail("Enter a name with at least 2 characters.");
  if (!TEAMS.some((t) => t.id === teamId)) return fail("Pick your team.");

  const fan = createFan(email, name, teamId);
  await rememberFan(fan.id);
  return Response.json({ fan, created: true });
}
