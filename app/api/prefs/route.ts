import { db } from "@/lib/db";
import { currentFan, fail } from "@/lib/fan";
import { PREF_KEYS, parsePrefs } from "@/lib/prefs-shared";

function load(fanId: string) {
  const r = db().prepare("SELECT prefs FROM fans WHERE id = ?").get(fanId) as { prefs: string | null } | undefined;
  return parsePrefs(r?.prefs ?? null);
}

/** The logged-in fan's accessibility settings. Logged out: the defaults. */
export async function GET() {
  const fan = await currentFan();
  return Response.json({ prefs: fan ? load(fan.id) : parsePrefs(null), saved: !!fan });
}

/** POST { audio?, haptics?, visualAlerts?, calm?, largeText? }: changes only the keys sent. */
export async function POST(request: Request) {
  const fan = await currentFan();
  if (!fan) return fail("Log in first.", 401);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const next = load(fan.id);
  for (const k of PREF_KEYS) if (typeof body?.[k] === "boolean") next[k] = body[k] as boolean;
  db().prepare("UPDATE fans SET prefs = ? WHERE id = ?").run(JSON.stringify(next), fan.id);
  return Response.json({ prefs: next, saved: true });
}
