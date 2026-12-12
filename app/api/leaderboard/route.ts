import { currentFan, fail } from "@/lib/fan";
import { matchBoard, seasonBoard } from "@/lib/service";

export async function GET(request: Request) {
  const scope = new URL(request.url).searchParams.get("scope") ?? "season";
  const fan = await currentFan();
  if (scope === "season") return Response.json(seasonBoard(fan?.id ?? null));
  const board = matchBoard(scope, fan?.id ?? null);
  if (!board) return fail("That match has not kicked off yet.", 404);
  return Response.json(board);
}
