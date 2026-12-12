import { currentFan, fail } from "@/lib/fan";
import { fanSummary } from "@/lib/service";
import { team } from "@/lib/teams";
import { basisOf, generateWrapped, loadWrapped, type RewriteResponse, type WrappedResponse } from "@/lib/wrapped";
import { defaultStory } from "@/lib/wrapped-default";

// Reading the fan cookie in `currentFan()` keeps both handlers dynamic (request-time) under Cache Components.

export async function GET() {
  const fan = await currentFan();
  if (!fan) return fail("Log in first.", 401);
  const summary = fanSummary(fan, (id) => team(id).name);

  if (!summary.matches.some((m) => m.finished)) {
    return Response.json({ summary, story: null, source: null, createdAt: null, stale: false } satisfies WrappedResponse);
  }

  // Claude's story wins while it still matches the data; otherwise the fan gets the default, built fresh every time.
  const stored = loadWrapped(fan.id);
  const body: WrappedResponse =
    stored && stored.basis === basisOf(summary)
      ? { summary, story: stored.story, source: "ai", createdAt: stored.createdAt, stale: false }
      : { summary, story: defaultStory(summary), source: "default", createdAt: null, stale: stored !== null };
  return Response.json(body);
}

export async function POST() {
  const fan = await currentFan();
  if (!fan) return fail("Log in first.", 401);
  const result = await generateWrapped(fan);
  if (!result.ok) return fail(result.error, result.status);
  return Response.json({ story: result.wrapped.story, source: "ai", createdAt: result.wrapped.createdAt } satisfies RewriteResponse);
}
