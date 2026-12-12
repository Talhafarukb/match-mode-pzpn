import { currentFan } from "@/lib/fan";
import { matchCards } from "@/lib/service";

export async function GET() {
  const fan = await currentFan();
  return Response.json({ matches: matchCards(fan) });
}
