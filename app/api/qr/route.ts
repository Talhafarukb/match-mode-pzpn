import os from "node:os";
import QRCode from "qrcode";
import { checkinToken } from "@/lib/activities";
import { getMatch } from "@/lib/matches";

function lanAddress(): string | null {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) if (a.family === "IPv4" && !a.internal) return a.address;
  }
  return null;
}

/**
 * A QR code that opens a path of this app on a phone connected to the same network.
 * `?checkin=<matchId>` makes the stadium check-in code for that match (shown on the big screen at the ground).
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const checkin = url.searchParams.get("checkin");
  if (checkin && !getMatch(checkin)) return Response.json({ error: "Unknown match." }, { status: 404 });
  const path = checkin ? `/match/${checkin}?checkin=${checkinToken(checkin)}` : (url.searchParams.get("path") ?? "/");
  if (!path.startsWith("/") || path.startsWith("//")) return Response.json({ error: "Bad path." }, { status: 400 });
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  const host = local ? lanAddress() : null;
  const origin = host ? `${url.protocol}//${host}:${url.port || "3000"}` : url.origin;
  const target = origin + path;
  const svg = await QRCode.toString(target, { type: "svg", margin: 1, color: { dark: "#06110b", light: "#f2f5ee" } });
  return Response.json({ target, svg });
}
