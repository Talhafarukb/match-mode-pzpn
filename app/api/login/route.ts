import { fail, rememberFan } from "@/lib/fan";
import { NICK_MAX, NICK_MIN, cleanNickname, nicknameLength, nicknameProblem } from "@/lib/nickname";
import { createFan, getFanByNickname } from "@/lib/service";
import { TEAMS, team } from "@/lib/teams";

/**
 * Log in with a nickname. No password and no email: this is a hackathon demo.
 * - Known nickname: returns `{ existing }` (nickname and team only) so the fan can confirm it is them,
 *   then logs in when called again with `confirm: true`.
 * - New nickname on its own: returns `{ needsProfile: true }` so the form can ask for a team.
 * - New nickname with `teamId`: creates the fan and logs in.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { nickname?: unknown; teamId?: unknown; confirm?: unknown } | null;
  const nickname = cleanNickname(body?.nickname);
  const length = nicknameLength(nickname);
  if (length < NICK_MIN || length > NICK_MAX) return fail(`Enter a nickname of ${NICK_MIN} to ${NICK_MAX} characters.`);

  const existing = getFanByNickname(nickname);
  if (existing) {
    if (body?.confirm !== true) {
      return Response.json({ existing: { name: existing.name, teamId: existing.teamId, teamName: team(existing.teamId).name } });
    }
    await rememberFan(existing.id);
    return Response.json({ fan: existing, created: false });
  }

  const problem = nicknameProblem(nickname);
  if (problem) return fail(problem);
  const teamId = typeof body?.teamId === "string" ? body.teamId : "";
  if (!teamId) return Response.json({ needsProfile: true, nickname });
  if (!TEAMS.some((t) => t.id === teamId)) return fail("Pick your team.");

  const fan = createFan(nickname, teamId);
  if (!fan) return fail("Someone just took that nickname. Try another one.", 409);
  await rememberFan(fan.id);
  return Response.json({ fan, created: true });
}
