import { cookies } from "next/headers";
import { getFan, type Fan } from "./service";

const COOKIE = "mm_fan";

/**
 * The fan behind this request. Logging in is an email address and nothing else, and the cookie
 * simply remembers which fan this browser is: fine for a hackathon demo, not for production.
 */
export async function currentFan(): Promise<Fan | null> {
  const jar = await cookies();
  return getFan(jar.get(COOKIE)?.value ?? null);
}

export async function rememberFan(id: string) {
  const jar = await cookies();
  jar.set(COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
}

export async function forgetFan() {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export function fail(error: string, status = 400): Response {
  return Response.json({ error }, { status });
}
