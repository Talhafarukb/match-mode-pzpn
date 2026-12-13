import { cookies } from "next/headers";

/*
  Presenter mode: the demo's host tools (reset all matches, jump to Gold or Platinum) show only on a
  device that has switched it on at /host. A cookie, like the fan login: fine for a hackathon demo, not
  for production. Set HOST_CODE in the environment to require a code to switch it on.
*/

const COOKIE = "mm_host";

export async function isHost(): Promise<boolean> {
  return (await cookies()).get(COOKIE)?.value === "1";
}

export async function setHost(on: boolean) {
  const jar = await cookies();
  if (on) jar.set(COOKIE, "1", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  else jar.delete(COOKIE);
}

export function hostCodeOk(code: unknown): boolean {
  const need = process.env.HOST_CODE;
  return !need || code === need;
}
