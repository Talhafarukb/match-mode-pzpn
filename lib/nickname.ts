// Nicknames: how a fan logs in and how everyone else sees them. Pure functions, shared by server and client.

export const NICK_MIN = 2;
export const NICK_MAX = 24;

/** Trim, join runs of spaces, and use one Unicode form so "Łukasz" typed two ways is one nickname. */
export function cleanNickname(raw: unknown): string {
  return typeof raw === "string" ? raw.normalize("NFC").trim().replace(/\s+/g, " ") : "";
}

/** The comparison key: nicknames are unique regardless of capitals, Polish letters included. */
export function nicknameHandle(raw: unknown): string {
  return cleanNickname(raw).toLocaleLowerCase("pl");
}

export function nicknameLength(raw: unknown): number {
  return [...cleanNickname(raw)].length;
}

/** Why a new nickname cannot be used, or null when it can. Existing nicknames are only length-checked at login. */
export function nicknameProblem(raw: unknown): string | null {
  const nick = cleanNickname(raw);
  const n = [...nick].length;
  if (n < NICK_MIN || n > NICK_MAX) return `Pick a nickname of ${NICK_MIN} to ${NICK_MAX} characters.`;
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._'-]*$/u.test(nick)) return "Use letters, numbers, spaces, dots, dashes or underscores, starting with a letter or number.";
  return null;
}
