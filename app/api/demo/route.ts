import { currentFan, fail } from "@/lib/fan";
import { isHost } from "@/lib/host";
import { demoClear, demoJump, resetAllMatches, wipeDemo } from "@/lib/service";

const TARGETS = [16_000, 28_000];

/**
 * Demo tools, open to anyone. reset-all: every replay back to "Ready to kick off".
 * jump { to: 16000 | 28000 }: set the logged-in fan's season points (and verify one match).
 * clear: back to the logged-in fan's real points, with their season-ladder claims cleared.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { action?: string; to?: number } | null;
  // Anyone can reset a match, so anyone can reset them all (the big screen offers it with a confirm step).
  if (body?.action === "reset-all") return Response.json({ ok: true, reset: resetAllMatches() });
  // Reset demo: deletes every fan and all data. Only from a device in presenter mode (/host).
  if (body?.action === "wipe-all") {
    if (!(await isHost())) return fail("Switch on presenter mode at /host first.", 403);
    return Response.json({ ok: true, ...wipeDemo() });
  }

  const fan = await currentFan();
  if (!fan) return fail("Log in first.", 401);
  if (body?.action === "jump") {
    if (!TARGETS.includes(Number(body.to))) return fail("Jump to 16,000 or 28,000.");
    return Response.json({ ok: true, ...demoJump(fan, Number(body.to)) });
  }
  if (body?.action === "clear") {
    demoClear(fan);
    return Response.json({ ok: true });
  }
  return fail("Unknown action.");
}
