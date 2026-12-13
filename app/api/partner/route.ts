import { connection } from "next/server";
import { partnerStats } from "@/lib/partner";

/** The partner dashboard: anonymous, aggregated numbers only, worked out fresh on every request. */
export async function GET() {
  await connection();
  return Response.json(partnerStats());
}
