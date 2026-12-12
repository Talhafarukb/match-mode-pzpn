import { currentFan } from "@/lib/fan";
import { allFans } from "@/lib/service";

/** Everyone who has logged in: names and clubs only, never emails. */
export async function GET() {
  const fan = await currentFan();
  return Response.json({ fans: allFans(fan?.id ?? null) });
}
