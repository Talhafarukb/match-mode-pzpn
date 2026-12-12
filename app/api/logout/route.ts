import { forgetFan } from "@/lib/fan";

export async function POST() {
  await forgetFan();
  return Response.json({ ok: true });
}
