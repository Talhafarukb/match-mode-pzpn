import { fail } from "@/lib/fan";
import { hostCodeOk, isHost, setHost } from "@/lib/host";

/** Presenter mode on this device: GET says whether it is on; POST { on, code? } switches it. */
export async function GET() {
  return Response.json({ host: await isHost(), needsCode: !!process.env.HOST_CODE });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { on?: unknown; code?: unknown } | null;
  const on = body?.on === true;
  if (on && !hostCodeOk(body?.code)) return fail("That presenter code is not right.", 403);
  await setHost(on);
  return Response.json({ host: on });
}
